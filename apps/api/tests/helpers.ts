import { PGlite } from '@electric-sql/pglite';
import { drizzle } from 'drizzle-orm/pglite';
import { readFile, readdir } from 'node:fs/promises';
import type { Database } from '../src/db';
import * as schema from '../src/schema';
export async function testDatabase() {
  const pg = new PGlite();
  for (const name of (await readdir(new URL('../drizzle/', import.meta.url)))
    .filter((f) => f.endsWith('.sql'))
    .sort()) {
    await pg.exec(await readFile(new URL(`../drizzle/${name}`, import.meta.url), 'utf8'));
  }
  return { pg, db: drizzle(pg, { schema }) as unknown as Database };
}
