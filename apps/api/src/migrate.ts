import { connectDatabase } from './db.js';
import { sql } from 'drizzle-orm';
import { readFile, readdir } from 'node:fs/promises';
const { db, close } = await connectDatabase();
try {
  await db.execute(
    sql`CREATE TABLE IF NOT EXISTS livesrun_migrations (name text PRIMARY KEY, applied_at timestamptz NOT NULL DEFAULT now())`,
  );
  const result = await db.execute<{ name: string }>(sql`SELECT name FROM livesrun_migrations`);
  const applied = new Set(result.rows.map((r) => r.name));
  for (const name of (await readdir(new URL('../drizzle/', import.meta.url)))
    .filter((f) => f.endsWith('.sql'))
    .sort()) {
    if (applied.has(name)) continue;
    const source = await readFile(new URL(`../drizzle/${name}`, import.meta.url), 'utf8');
    await db.transaction(async (tx) => {
      for (const statement of source.split('--> statement-breakpoint').filter((s) => s.trim()))
        await tx.execute(sql.raw(statement));
      await tx.execute(sql`INSERT INTO livesrun_migrations(name) VALUES(${name})`);
    });
    console.log(`Migração aplicada: ${name}`);
  }
} finally {
  await close();
}
