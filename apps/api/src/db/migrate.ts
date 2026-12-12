import { createHash } from 'node:crypto';
import { readdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import type pg from 'pg';

const FILE_PATTERN = /^\d{3}_[a-z0-9_]+\.sql$/;

export class MigrationError extends Error {
  constructor(message: string, options?: { cause: unknown }) {
    super(message, options);
    this.name = 'MigrationError';
  }
}

type Migration = { id: string; sql: string; checksum: string };

async function readMigrations(dir: string): Promise<Migration[]> {
  const files = (await readdir(dir)).filter((file) => file.endsWith('.sql')).sort();
  const misnamed = files.filter((file) => !FILE_PATTERN.test(file));
  if (misnamed.length > 0) {
    throw new MigrationError(`Migration files must be named NNN_name.sql: ${misnamed.join(', ')}`);
  }
  return Promise.all(
    files.map(async (id) => {
      const sql = await readFile(join(dir, id), 'utf8');
      return { id, sql, checksum: createHash('sha256').update(sql).digest('hex') };
    }),
  );
}

export async function migrate(client: pg.ClientBase, dir: string): Promise<string[]> {
  await client.query(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      id         text PRIMARY KEY,
      checksum   text NOT NULL,
      applied_at timestamptz NOT NULL DEFAULT now()
    )`);
  const [migrations, { rows }] = await Promise.all([
    readMigrations(dir),
    client.query<{ id: string; checksum: string }>('SELECT id, checksum FROM schema_migrations'),
  ]);
  const applied = new Map(rows.map((row) => [row.id, row.checksum]));

  const changed = migrations.filter((m) => applied.has(m.id) && applied.get(m.id) !== m.checksum);
  if (changed.length > 0) {
    throw new MigrationError(
      `Applied migrations were changed: ${changed.map((m) => m.id).join(', ')}`,
    );
  }

  const pending = migrations.filter((m) => !applied.has(m.id));
  for (const migration of pending) {
    await applyOne(client, migration);
  }
  return pending.map((m) => m.id);
}

async function applyOne(client: pg.ClientBase, migration: Migration): Promise<void> {
  await client.query('BEGIN');
  try {
    await client.query(migration.sql);
    await client.query('INSERT INTO schema_migrations (id, checksum) VALUES ($1, $2)', [
      migration.id,
      migration.checksum,
    ]);
    await client.query('COMMIT');
  } catch (error) {
    await client.query('ROLLBACK');
    throw new MigrationError(`Migration ${migration.id} failed`, { cause: error });
  }
}
