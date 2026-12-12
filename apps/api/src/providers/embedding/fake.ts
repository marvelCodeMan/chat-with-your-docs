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

type Hold = { reached: Promise<void>; release: () => void };

export class FakeEmbedder implements EmbeddingProvider {
  readonly dim: number;
  readonly documentInputs: string[][] = [];
  readonly queryInputs: string[] = [];
  readonly vectors = new Map<string, number[]>();
  maxConcurrentDocuments = 0;
  private concurrentDocuments = 0;
  private pendingHold: { reach: () => void; released: Promise<void> } | null = null;

  constructor({ dim = EMBEDDING_DIM }: { dim?: number } = {}) {
    this.dim = dim;
  }

  holdNextDocuments(): Hold {
    let reach = (): void => undefined;
    let release = (): void => undefined;
    const reached = new Promise<void>((resolve) => {
      reach = resolve;
    });
    const released = new Promise<void>((resolve) => {
      release = resolve;
    });
    this.pendingHold = { reach, released };
    return { reached, release };
  }

  countTokens(text: string): number {
    return text.split(/\s+/).filter(Boolean).length;
  }

  async embedDocuments(texts: string[]): Promise<number[][]> {
    this.documentInputs.push([...texts]);
    this.concurrentDocuments++;
    this.maxConcurrentDocuments = Math.max(this.maxConcurrentDocuments, this.concurrentDocuments);
    try {
      const hold = this.pendingHold;
      if (hold) {
        this.pendingHold = null;
        hold.reach();
        await hold.released;
      }
      return texts.map((text) => this.vectorFor(text));
    } finally {
      this.concurrentDocuments--;
    }
  }

  embedQuery(text: string): Promise<number[]> {
    this.queryInputs.push(text);
    return Promise.resolve(this.vectorFor(text));
  }

  private vectorFor(text: string): number[] {
    return this.vectors.get(text) ?? hashVector(text, this.dim);
  }
}
