import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import { rateLimit } from 'express-rate-limit';
import { migrate, pool } from './db.js';
import { ingestAll, ingestState } from './ingest.js';
import { search } from './search.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const dist = path.resolve(here, '../dist');
const port = Number(process.env.PORT ?? 3000);
const MODES = new Set(['boolean', 'tfidf', 'cosine']);
const clamp = (n, min, max) => Math.min(Math.max(n, min), max);

const app = express();
app.disable('x-powered-by');
app.set('trust proxy', 1); // Render / most PaaS put one proxy in front of the app

app.get('/api/health', async (_req, res) => {
  try {
    const { rows } = await pool.query('SELECT count(*)::int AS chunks FROM chunks');
    res.json({ ok: true, chunks: rows[0].chunks, ingest: ingestState });
  } catch {
    res.status(503).json({ ok: false });
  }
});

// Query embedding is CPU-heavy, so keep a public deployment from being hammered.
const limiter = rateLimit({ windowMs: 60_000, limit: 90, standardHeaders: true, legacyHeaders: false });

app.get('/api/search', limiter, async (req, res) => {
  const q = String(req.query.q ?? '').trim().slice(0, 200);
  const mode = String(req.query.mode ?? '');
  if (!MODES.has(mode)) return res.status(400).json({ error: 'mode must be boolean, tfidf or cosine' });
  if (!q) return res.json({ total: 0, results: [] });

  const limit = clamp(parseInt(req.query.limit, 10) || 50, 1, 100);
  const offset = clamp(parseInt(req.query.offset, 10) || 0, 0, 10_000);
  res.json(await search({ q, mode, limit, offset })); // Express 5 forwards rejected promises to the error handler
});

// Built React app (hashed asset files are safe to cache for a long time)
app.use('/assets', express.static(path.join(dist, 'assets'), { immutable: true, maxAge: '1y' }));
app.use(express.static(dist));
app.use((req, res, next) => {
  if (req.method !== 'GET' || req.path.startsWith('/api')) return next();
  res.sendFile(path.join(dist, 'index.html'), (err) => err && next());
});

app.use((err, _req, res, _next) => {
  console.error(err);
  res.status(500).json({ error: 'Search failed' });
});

await migrate();
const server = app.listen(port, () => console.log(`Listening on :${port}`));

// Fills an empty database on first boot (e.g. on Render, which has no shell on small plans).
// Already-loaded episodes are skipped, so leaving this on is harmless.
if (process.env.INGEST_ON_START === 'true') {
  ingestAll().catch((err) => console.error('Background ingest failed:', err));
}

const shutdown = () => {
  server.close(() => pool.end().finally(() => process.exit(0)));
  setTimeout(() => process.exit(1), 10_000).unref();
};
process.on('SIGTERM', shutdown);
process.on('SIGINT', shutdown);
