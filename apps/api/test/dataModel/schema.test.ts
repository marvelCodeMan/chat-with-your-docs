import { describe, expect, it } from 'vitest';
import { pool } from '../../src/db/pool';
import { EMBEDDING_DIM } from '../../src/providers/embedding/dimension';
import { APP_TABLES } from '../helpers/tables';

describe('schema shape', () => {
  it('has the vector extension', async () => {
    const { rows } = await pool.query("SELECT 1 FROM pg_extension WHERE extname = 'vector'");
    expect(rows).toHaveLength(1);
  });

  it('types chunks.embedding as vector(EMBEDDING_DIM)', async () => {
    const { rows } = await pool.query<{ type: string }>(
      `SELECT format_type(atttypid, atttypmod) AS type FROM pg_attribute
        WHERE attrelid = 'chunks'::regclass AND attname = 'embedding'`,
    );
    expect(EMBEDDING_DIM).toBe(384);
    expect(rows[0]?.type).toBe(`vector(${EMBEDDING_DIM})`);
  });

  it('has no bytea column anywhere (no stored files, M15)', async () => {
    const { rows } = await pool.query(
      `SELECT table_name, column_name FROM information_schema.columns
        WHERE table_schema = 'public' AND data_type = 'bytea'`,
    );
    expect(rows).toEqual([]);
  });

  it('indexes tsv with GIN and has no ANN index on chunks (M11)', async () => {
    const { rows } = await pool.query<{ name: string; method: string }>(
      `SELECT i.relname AS name, am.amname AS method
         FROM pg_index x
         JOIN pg_class i ON i.oid = x.indexrelid
         JOIN pg_am am ON am.oid = i.relam
        WHERE x.indrelid = 'chunks'::regclass`,
    );
    expect(rows).toContainEqual({ name: 'chunks_tsv_idx', method: 'gin' });
    expect(rows.filter((row) => ['hnsw', 'ivfflat'].includes(row.method))).toEqual([]);
  });

  it('truncates exactly the tables that exist (no table can be missed)', async () => {
    const { rows } = await pool.query<{ name: string }>(
      `SELECT tablename AS name FROM pg_tables
        WHERE schemaname = 'public' AND tablename <> 'schema_migrations'`,
    );
    expect(rows.map((row) => row.name).sort()).toEqual([...APP_TABLES].sort());
  });
});
