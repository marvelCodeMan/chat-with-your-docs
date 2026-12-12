import { resolve } from 'node:path';
import { DEFAULT_EMBEDDING_CACHE_DIR } from '../config/env';
import { assertEmbeddingDim } from '../providers/embedding/dimension';
import { loadTransformersEmbedder } from '../providers/embedding/transformers';

function dot(a: number[], b: number[]): number {
  return a.reduce((sum, value, i) => sum + value * (b[i] ?? 0), 0);
}

const embedder = await loadTransformersEmbedder({
  cacheDir: resolve(process.argv[2] ?? DEFAULT_EMBEDDING_CACHE_DIR),
});
assertEmbeddingDim(embedder);

const [revenue, unrelated] = await embedder.embedDocuments([
  'Revenue grew 12% in the third quarter of 2024.',
  'The cat slept on the warm windowsill all afternoon.',
]);
const query = await embedder.embedQuery('How much did revenue grow in Q3?');
const related = dot(query, revenue ?? []);
const other = dot(query, unrelated ?? []);

console.log(`dim=${embedder.dim} related=${related.toFixed(3)} unrelated=${other.toFixed(3)}`);
if (related <= other) {
  console.error('smoke:embed failed: the related sentence did not score higher');
  process.exitCode = 1;
}
