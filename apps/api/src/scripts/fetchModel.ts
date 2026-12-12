import { resolve } from 'node:path';
import { DEFAULT_EMBEDDING_CACHE_DIR } from '../config/env';
import { downloadEmbeddingModel, EMBEDDING_MODEL } from '../providers/embedding/transformers';

const cacheDir = resolve(process.argv[2] ?? DEFAULT_EMBEDDING_CACHE_DIR);

try {
  await downloadEmbeddingModel(cacheDir);
  console.log(`${EMBEDDING_MODEL} is ready in ${cacheDir}`);
} catch (error) {
  console.error(
    `Could not download ${EMBEDDING_MODEL}: ${error instanceof Error ? error.message : 'unknown error'}`,
  );
  process.exitCode = 1;
}
