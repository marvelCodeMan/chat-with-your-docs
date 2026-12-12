import { createApp } from './app';
import { config } from './config';
import { pool } from './db/pool';
import { logger } from './lib/logger';

const server = createApp({ config }).listen(config.port, (error) => {
  if (error) throw error;
  logger.info('api listening', { port: config.port });
});

function shutdown(): void {
  server.close(() => {
    void pool.end().then(() => process.exit(0));
  });
}

process.on('SIGTERM', shutdown);
process.on('SIGINT', shutdown);
