import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import pg from 'pg';

const { Pool } = pg;
export type Db = pg.Pool;
export type DbClient = pg.PoolClient;

export async function createDb(databaseUrl: string): Promise<Db> {
  const pool = new Pool({ connectionString: databaseUrl, max: 10 });
  await pool.query('SELECT 1');
  const schemaPath = path.join(path.dirname(fileURLToPath(import.meta.url)), 'schema.sql');
  const schema = await readFile(schemaPath, 'utf8');
  await pool.query(schema);
  return pool;
}
