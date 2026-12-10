import pg from 'pg';
import { readFile } from 'node:fs/promises';
export function connect(connectionString, extra = {}) {
  if (!connectionString) throw new Error('Set DATABASE_URL in .env');
  return new pg.Pool({ connectionString, ...extra });
}
export async function migrate(pool) {
  await pool.query(await readFile(new URL('./schema.sql', import.meta.url), 'utf8'));
}

