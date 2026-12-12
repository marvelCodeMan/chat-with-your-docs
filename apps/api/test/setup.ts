import { afterAll, beforeEach } from 'vitest';
import { pool } from '../src/db/pool';
import { setLogSink } from '../src/lib/logger';
import { APP_TABLES } from './helpers/tables';

setLogSink(() => undefined);

beforeEach(async () => {
  if (APP_TABLES.length > 0) {
    await pool.query(`TRUNCATE ${APP_TABLES.join(', ')} CASCADE`);
  }
});

afterAll(async () => {
  await pool.end();
});
