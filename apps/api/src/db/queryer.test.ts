import pg from 'pg';
import { describe, expect, it } from 'vitest';
import { pool } from './pool';
import { queryerFor } from './queryer';

describe('queryerFor', () => {
  it('returns the given client', () => {
    const client = Object.assign(new pg.Client(), { release: () => undefined });
    expect(queryerFor(client)).toBe(client);
  });

  it('returns the pool when no client is given', () => {
    expect(queryerFor()).toBe(pool);
  });
});
