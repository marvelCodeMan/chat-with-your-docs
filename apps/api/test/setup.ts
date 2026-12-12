import { afterAll, beforeEach } from 'vitest';
import { pool } from '../src/db/pool';
import { setLogSink } from '../src/lib/logger';
import { APP_TABLES } from './helpers/tables';

setLogSink(() => undefined);

// DELETE rather than TRUNCATE: TRUNCATE fsyncs new relation files, which is slow and flaky on Docker
// Desktop volumes, and these tables hold a handful of rows per test.
beforeEach(async () => {
  await pool.query(APP_TABLES.map((table) => `DELETE FROM ${table};`).join('\n'));
});

afterAll(async () => {
  await pool.end();
});
