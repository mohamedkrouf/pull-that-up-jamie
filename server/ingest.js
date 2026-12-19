import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { migrate, pool } from './db.js';
import { embed } from './embed.js';
import { cleanText } from './text.js';

const RAW_DIR = process.env.RAW_DATA_DIR ?? path.resolve('raw_data');
const CHUNK_SIZE = 3; // transcript lines per searchable chunk (same as preprocess.py)
const BATCH_SIZE = Number(process.env.INGEST_BATCH_SIZE ?? 32); // lower this if memory is tight
const LOCK_KEY = 727274; // postgres advisory lock so two ingests never run at once

/** Live status, exposed by /api/health. */
export const ingestState = { running: false, file: null, filesDone: 0, filesTotal: 0 };

export function extractVideoId(rawUrl) {
  if (!rawUrl) return '';
  let url;
  try {
    url = new URL(rawUrl);
  } catch {
    return '';
  }
  const v = url.searchParams.get('v');
  if (v) return v;
  const { pathname } = url;
  // Your transcripts use the malformed form https://www.youtube.com/watch/VIDEOID
  if (pathname.startsWith('/watch/')) return pathname.slice('/watch/'.length);
  if (pathname.startsWith('/embed/')) return pathname.slice('/embed/'.length);
  if (url.hostname === 'youtu.be') return pathname.slice(1);
  return '';
}

/**
 * Line 2 = "# title", line 3 = "# url", then "HH:MM:SS.mmm text" lines.
 * Every CHUNK_SIZE timestamped lines become one chunk.
 */
export function parseTranscript(content) {
  const lines = content.split(/\r?\n/);
  const title = lines[1] ? lines[1].slice(1).trim() : 'Joe Rogan Experience';
  const videoId = extractVideoId(lines[2] ? lines[2].slice(1).trim() : '');

  const chunks = [];
  let buffer = [];
  let startTime = 0;
  const flush = () => {
    if (buffer.length === 0) return;
    chunks.push({ startTime, text: buffer.join(' ') });
    buffer = [];
  };

  for (const line of lines) {
    const m = line.match(/^(\d{2}):(\d{2}):(\d{2})\.\d+\s+(.*)$/);
    if (!m) continue;
    if (buffer.length === 0) startTime = Number(m[1]) * 3600 + Number(m[2]) * 60 + Number(m[3]);
    buffer.push(m[4]);
    if (buffer.length === CHUNK_SIZE) flush();
  }
  flush(); // keep the last partial chunk too

  return { title, videoId, chunks };
}

async function insertBatch(client, file, title, videoId, startIdx, batch, vectors) {
  // One statement per batch: arrays are unnest()-ed, so there is no 65k-parameter limit.
  await client.query(
    `INSERT INTO chunks (source, chunk_idx, video_title, video_id, start_time, text, text_clean, embedding)
     SELECT $1, t.idx, $2, $3, t.start_time, t.text, t.text_clean, t.embedding::vector
     FROM unnest($4::int[], $5::int[], $6::text[], $7::text[], $8::text[])
          AS t(idx, start_time, text, text_clean, embedding)`,
    [
      file,
      title,
      videoId,
      batch.map((_, i) => startIdx + i),
      batch.map((c) => c.startTime),
      batch.map((c) => c.text),
      batch.map((c) => cleanText(c.text)),
      vectors.map((v) => `[${v.join(',')}]`),
    ],
  );
}

async function ingestFile(file, { force }) {
  const { rows } = await pool.query('SELECT count(*)::int AS n FROM chunks WHERE source = $1', [file]);
  if (rows[0].n > 0 && !force) {
    console.log(`  skip   ${file} (${rows[0].n} chunks already loaded)`);
    return 0;
  }

  const { title, videoId, chunks } = parseTranscript(await readFile(path.join(RAW_DIR, file), 'utf8'));
  const started = Date.now();
  const client = await pool.connect();
  try {
    // One transaction per episode: an interrupted run never leaves half an episode behind.
    await client.query('BEGIN');
    await client.query('DELETE FROM chunks WHERE source = $1', [file]);
    for (let i = 0; i < chunks.length; i += BATCH_SIZE) {
      const batch = chunks.slice(i, i + BATCH_SIZE);
      const vectors = await embed(batch.map((c) => c.text));
      await insertBatch(client, file, title, videoId, i, batch, vectors);
    }
    await client.query('COMMIT');
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
  console.log(`  loaded ${file}: ${chunks.length} chunks in ${((Date.now() - started) / 1000).toFixed(1)}s  [${title}]`);
  return chunks.length;
}

/**
 * Loads every raw_data/*.txt into Postgres.
 * Episodes already loaded are skipped unless { force: true }, so re-running is cheap and safe.
 */
export async function ingestAll({ force = false } = {}) {
  const lock = await pool.connect();
  try {
    const { rows } = await lock.query('SELECT pg_try_advisory_lock($1) AS ok', [LOCK_KEY]);
    if (!rows[0].ok) {
      console.log('Another ingest is already running - nothing to do.');
      return 0;
    }

    const files = (await readdir(RAW_DIR)).filter((f) => f.endsWith('.txt')).sort();
    Object.assign(ingestState, { running: true, file: null, filesDone: 0, filesTotal: files.length });
    console.log(`Ingesting ${files.length} transcript file(s) from ${RAW_DIR}${force ? ' (force)' : ''}`);

    let total = 0;
    for (const file of files) {
      ingestState.file = file;
      total += await ingestFile(file, { force });
      ingestState.filesDone += 1;
    }
    console.log(`Ingest finished: ${total} new chunk(s).`);
    return total;
  } finally {
    Object.assign(ingestState, { running: false, file: null });
    await lock.query('SELECT pg_advisory_unlock($1)', [LOCK_KEY]).catch(() => {});
    lock.release();
  }
}

// CLI: `node server/ingest.js [--force]`
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    await migrate();
    await ingestAll({ force: process.argv.includes('--force') });
  } catch (err) {
    console.error('Ingest failed:', err);
    process.exitCode = 1;
  } finally {
    await pool.end();
  }
}
