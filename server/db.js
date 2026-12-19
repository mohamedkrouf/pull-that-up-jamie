import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import pg from 'pg';

const here = path.dirname(fileURLToPath(import.meta.url));

if (process.env.NODE_ENV === 'production' && !process.env.DATABASE_URL) {
  throw new Error('DATABASE_URL is not set');
}

// The default matches docker-compose.yml, so `docker compose up -d db` + `npm run dev:server` just works.
const connectionString =
  process.env.DATABASE_URL ?? 'postgres://jamie:jamie@localhost:5432/jamie';

export const pool = new pg.Pool({
  connectionString,
  max: Number(process.env.DB_POOL_MAX ?? 10),
  // Needed for Render's *external* connection string. Internal URLs don't need it.
  ssl: process.env.DATABASE_SSL === 'true' ? { rejectUnauthorized: false } : undefined,
});

pool.on('error', (err) => console.error('Unexpected Postgres pool error:', err.message));

/** Creates the extension, table and indexes if they don't exist yet. */
export async function migrate() {
  const sql = await readFile(path.join(here, 'schema.sql'), 'utf8');
  await pool.query(sql);
}
