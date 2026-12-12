import { yieldToEventLoop } from '../lib/yieldToEventLoop';
import type { EmbeddingProvider } from '../providers/embedding/index';

const BATCH_SIZE = 32;

export async function embedInBatches(
  embedder: EmbeddingProvider,
  texts: string[],
): Promise<number[][]> {
  const vectors: number[][] = [];
  for (let start = 0; start < texts.length; start += BATCH_SIZE) {
    vectors.push(...(await embedder.embedDocuments(texts.slice(start, start + BATCH_SIZE))));
    await yieldToEventLoop();
  }
  return vectors;
}
