import type pg from 'pg';
import { pool } from './pool';

export type Queryer = pg.Pool | pg.PoolClient;

export function queryerFor(client?: pg.PoolClient): Queryer {
  return client ?? pool;
}
