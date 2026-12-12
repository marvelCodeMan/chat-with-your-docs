import { createApp } from './app';
import { config } from './config';
import { pool } from './db/pool';
import { createIngestionQueue } from './ingestion/queue';
import { recoverInterrupted } from './ingestion/recoverInterrupted';
import { logger } from './lib/logger';
import { assertEmbeddingDim } from './providers/embedding/dimension';
import type { EmbeddingProvider } from './providers/embedding/index';
import { loadTransformersEmbedder } from './providers/embedding/transformers';
import { createOpenAiCompatibleLlm } from './providers/llm/openaiCompatible';

async function loadEmbedder(): Promise<EmbeddingProvider> {
  try {
    const embedder = await loadTransformersEmbedder({ cacheDir: config.embedding.cacheDir });
    assertEmbeddingDim(embedder);
    return embedder;
  } catch (error) {
    console.error(error instanceof Error ? error.message : 'The embedding model failed to load.');
    process.exit(1);
  }
}

const embedder = await loadEmbedder();
if (config.llm.apiKey === null) {
  console.error('LLM_API_KEY is required to run the API.');
  process.exit(1);
}
const llm = createOpenAiCompatibleLlm({
  apiKey: config.llm.apiKey,
  baseUrl: config.llm.baseUrl,
  timeoutMs: config.llm.timeoutMs,
  reasoningEffort: config.llm.reasoningEffort,
});

const ingestion = createIngestionQueue({
  deps: {
    embedder,
    llm,
    settings: { ...config.ingestion, summaryModel: config.llm.summaryModel },
  },
  maxPending: config.ingestion.queueMax,
});

// Before listening, so no new upload can be swept up as interrupted (05 I2).
await recoverInterrupted(config.ingestion);

const server = createApp({ config, providers: { embedder, llm }, ingestion }).listen(
  config.port,
  (error) => {
    if (error) throw error;
    logger.info('api listening', { port: config.port });
  },
);

function shutdown(): void {
  server.close(() => {
    void pool.end().then(() => process.exit(0));
  });
}

process.on('SIGTERM', shutdown);
process.on('SIGINT', shutdown);
