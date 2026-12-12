import { createApp } from './app';
import { config } from './config';
import { pool } from './db/pool';
import { recoverInterrupted } from './ingestion/recoverInterrupted';
import { logger } from './lib/logger';
import { assertEmbeddingDim } from './providers/embedding/dimension';
import { loadTransformersEmbedder } from './providers/embedding/transformers';

try {
  const embedder = await loadTransformersEmbedder({ cacheDir: config.embedding.cacheDir });
  assertEmbeddingDim(embedder);
} catch (error) {
  console.error(error instanceof Error ? error.message : 'The embedding model failed to load.');
  process.exit(1);
}

// Before listening, so no new upload can be swept up as interrupted (05 I2).
await recoverInterrupted(config.ingestion);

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
