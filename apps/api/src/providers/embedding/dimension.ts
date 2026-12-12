import type { EmbeddingProvider } from './index';

export const EMBEDDING_DIM = 384;

export function assertEmbeddingDim(embedder: Pick<EmbeddingProvider, 'dim'>): void {
  if (embedder.dim !== EMBEDDING_DIM) {
    throw new Error(
      `The embedding model returns ${embedder.dim} dimensions but EMBEDDING_DIM (and chunks.embedding) is ${EMBEDDING_DIM}.`,
    );
  }
}
