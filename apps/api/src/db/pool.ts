import pg from 'pg';
import { config } from '../config';
import { describeError } from '../lib/describeError';
import { logger } from '../lib/logger';

export const pool = new pg.Pool({
  connectionString: config.databaseUrl,
  max: 10,
  connectionTimeoutMillis: 5_000,
});

pool.on('error', (error) => {
  logger.error('idle database client error', describeError(error));
});
