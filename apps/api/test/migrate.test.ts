import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type pg from 'pg';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { migrate } from '../src/db/migrate';
import { pool } from '../src/db/pool';

const SCHEMA = 'migrate_spec';
let client: pg.PoolClient;
let dir: string;

async function tableExists(name: string): Promise<boolean> {
  const { rows } = await client.query<{ found: boolean }>(
    'SELECT to_regclass($1) IS NOT NULL AS found',
    [`${SCHEMA}.${name}`],
  );
  return rows[0]?.found ?? false;
}

async function appliedIds(): Promise<string[]> {
  const { rows } = await client.query<{ id: string }>(
    'SELECT id FROM schema_migrations ORDER BY id',
  );
  return rows.map((row) => row.id);
}

beforeEach(async () => {
  client = await pool.connect();
  await client.query(
    `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE; CREATE SCHEMA ${SCHEMA}; SET search_path TO ${SCHEMA}`,
  );
  dir = await mkdtemp(join(tmpdir(), 'migrations-'));
  await writeFile(join(dir, '001_first.sql'), 'CREATE TABLE first (id int PRIMARY KEY);');
  await writeFile(
    join(dir, '002_second.sql'),
    'CREATE TABLE second (first_id int REFERENCES first (id));',
  );
});

afterEach(async () => {
  await client.query(`RESET search_path; DROP SCHEMA ${SCHEMA} CASCADE`);
  client.release();
  await rm(dir, { recursive: true, force: true });
});

describe('migrate', () => {
  it('applies every file in numeric order on a fresh database', async () => {
    expect(await migrate(client, dir)).toEqual(['001_first.sql', '002_second.sql']);
    expect(await appliedIds()).toEqual(['001_first.sql', '002_second.sql']);
    expect(await tableExists('second')).toBe(true);
  });

  it('applies nothing on a second run', async () => {
    await migrate(client, dir);
    expect(await migrate(client, dir)).toEqual([]);
  });

  it('aborts, naming the file, when an applied migration changed', async () => {
    await migrate(client, dir);
    await writeFile(join(dir, '001_first.sql'), 'CREATE TABLE first (id bigint PRIMARY KEY);');
    await expect(migrate(client, dir)).rejects.toThrow('001_first.sql');
  });

  it('records nothing and leaves no partial schema when a file has invalid SQL', async () => {
    await writeFile(
      join(dir, '003_broken.sql'),
      'CREATE TABLE half (id int); CREATE TABLE broken (;',
    );
    await expect(migrate(client, dir)).rejects.toThrow('003_broken.sql');
    expect(await appliedIds()).toEqual(['001_first.sql', '002_second.sql']);
    expect(await tableExists('half')).toBe(false);
  });

  it('rejects a misnamed migration file', async () => {
    await writeFile(join(dir, '3_bad.sql'), 'SELECT 1;');
    await expect(migrate(client, dir)).rejects.toThrow('3_bad.sql');
  });
});
