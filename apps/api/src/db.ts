import { mkdir } from 'node:fs/promises';
import { dirname } from 'node:path';
import { Pool } from 'pg';
import { drizzle } from 'drizzle-orm/node-postgres';
import type { NodePgDatabase } from 'drizzle-orm/node-postgres';
import * as schema from './schema.js';
export type Database = NodePgDatabase<typeof schema>;
export async function connectDatabase(): Promise<{ db: Database; close: () => Promise<void> }> {
  if (process.env.DATABASE_URL) {
    const pool = new Pool({ connectionString: process.env.DATABASE_URL, max: 5 });
    if (process.env.NEON_FUNCTION_ID) {
      const { attachDatabasePool } = await import('@neon/functions');
      attachDatabasePool(pool);
    }
    return { db: drizzle(pool, { schema }), close: () => pool.end() };
  }
  if (process.env.NODE_ENV === 'production')
    throw new Error('DATABASE_URL é obrigatória em produção');
  const { PGlite } = await import('@electric-sql/pglite');
  const { drizzle: embeddedDrizzle } = await import('drizzle-orm/pglite');
  const path = process.env.LOCAL_DB_PATH ?? './.data/livesrun';
  await mkdir(dirname(path), { recursive: true });
  const pg = new PGlite(path);
  return { db: embeddedDrizzle(pg, { schema }) as unknown as Database, close: () => pg.close() };
}
