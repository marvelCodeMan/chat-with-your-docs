import { afterAll } from 'vitest';
import { pool } from '../src/db/pool';
import { setLogSink } from '../src/lib/logger';

setLogSink(() => undefined);

afterAll(async () => {
  await pool.end();
});
