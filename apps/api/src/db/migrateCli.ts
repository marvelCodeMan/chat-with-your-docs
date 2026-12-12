import { resolve } from 'node:path';
import { logger } from '../lib/logger';
import { migrate } from './migrate';
import { pool } from './pool';

const client = await pool.connect();
try {
  const applied = await migrate(client, resolve('migrations'));
  logger.info('migrations applied', { count: applied.length });
} catch (error) {
  const cause =
    error instanceof Error && error.cause instanceof Error ? `: ${error.cause.message}` : '';
  console.error(`${error instanceof Error ? error.message : 'Migration failed'}${cause}`);
  process.exitCode = 1;
} finally {
  client.release();
  await pool.end();
}
