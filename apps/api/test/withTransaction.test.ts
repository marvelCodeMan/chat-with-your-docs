import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { pool } from '../src/db/pool';
import { withTransaction } from '../src/db/withTransaction';

async function rowCount(): Promise<number> {
  const { rows } = await pool.query<{ n: number }>('SELECT count(*)::int AS n FROM tx_spec.items');
  return rows[0]?.n ?? -1;
}

beforeAll(async () => {
  await pool.query(
    'CREATE SCHEMA IF NOT EXISTS tx_spec; CREATE TABLE IF NOT EXISTS tx_spec.items (v int)',
  );
});

beforeEach(async () => {
  await pool.query('TRUNCATE tx_spec.items');
});

afterAll(async () => {
  await pool.query('DROP SCHEMA tx_spec CASCADE');
});

describe('withTransaction', () => {
  it('persists nothing when the callback throws', async () => {
    await expect(
      withTransaction(async (client) => {
        await client.query('INSERT INTO tx_spec.items (v) VALUES (1)');
        throw new Error('boom');
      }),
    ).rejects.toThrow('boom');
    expect(await rowCount()).toBe(0);
  });

  it('commits and returns the callback result on success', async () => {
    const result = await withTransaction(async (client) => {
      await client.query('INSERT INTO tx_spec.items (v) VALUES (1), (2)');
      return 'done';
    });
    expect(result).toBe('done');
    expect(await rowCount()).toBe(2);
  });
});
