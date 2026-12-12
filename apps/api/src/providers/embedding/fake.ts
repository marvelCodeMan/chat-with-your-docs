import { EMBEDDING_DIM } from './dimension';
import type { EmbeddingProvider } from './index';

function seedOf(text: string): number {
  let hash = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 0;
}

function hashVector(text: string, dim: number): number[] {
  let state = seedOf(text) || 1;
  const values = Array.from({ length: dim }, () => {
    state ^= state << 13;
    state ^= state >>> 17;
    state ^= state << 5;
    return ((state >>> 0) / 0xffffffff) * 2 - 1;
  });
  const norm = Math.sqrt(values.reduce((sum, value) => sum + value * value, 0));
  return values.map((value) => value / norm);
}

export class FakeEmbedder implements EmbeddingProvider {
  readonly dim: number;
  readonly documentInputs: string[][] = [];
  readonly queryInputs: string[] = [];

  constructor({ dim = EMBEDDING_DIM }: { dim?: number } = {}) {
    this.dim = dim;
  }

  countTokens(text: string): number {
    return text.split(/\s+/).filter(Boolean).length;
  }

  embedDocuments(texts: string[]): Promise<number[][]> {
    this.documentInputs.push([...texts]);
    return Promise.resolve(texts.map((text) => hashVector(text, this.dim)));
  }

  embedQuery(text: string): Promise<number[]> {
    this.queryInputs.push(text);
    return Promise.resolve(hashVector(text, this.dim));
  }
}
