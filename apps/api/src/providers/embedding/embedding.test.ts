import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { assertEmbeddingDim, EMBEDDING_DIM } from './dimension';
import { FakeEmbedder } from './fake';
import { loadTransformersEmbedder } from './transformers';

function norm(vector: number[]): number {
  return Math.sqrt(vector.reduce((sum, value) => sum + value * value, 0));
}

describe('assertEmbeddingDim', () => {
  it('accepts a 384-dimension embedder', () => {
    expect(() => assertEmbeddingDim(new FakeEmbedder())).not.toThrow();
  });

  it('fails startup naming EMBEDDING_DIM when the model output differs', () => {
    expect(() => assertEmbeddingDim(new FakeEmbedder({ dim: 256 }))).toThrow(/EMBEDDING_DIM/);
  });
});

describe('loadTransformersEmbedder', () => {
  const emptyCache = mkdtempSync(join(tmpdir(), 'no-model-'));

  afterAll(() => {
    rmSync(emptyCache, { recursive: true, force: true });
  });

  it('fails with the fetch-model command when the model is not on disk', async () => {
    await expect(loadTransformersEmbedder({ cacheDir: emptyCache })).rejects.toThrow(/fetch-model/);
  });
});

describe('FakeEmbedder', () => {
  it('returns the same unit-length 384-dimension vector for the same text', async () => {
    const embedder = new FakeEmbedder();
    const [first, second, other] = await embedder.embedDocuments(['alpha', 'alpha', 'bravo']);

    expect(first).toHaveLength(EMBEDDING_DIM);
    expect(first).toEqual(second);
    expect(first).not.toEqual(other);
    expect(norm(first ?? [])).toBeCloseTo(1, 6);
  });

  it('returns a fixture vector for a mapped text, and a hash vector otherwise', async () => {
    const embedder = new FakeEmbedder();
    const fixture = Array.from({ length: EMBEDDING_DIM }, (_, i) => (i === 0 ? 1 : 0));
    embedder.vectors.set('mapped', fixture);

    expect(await embedder.embedQuery('mapped')).toEqual(fixture);
    expect(await embedder.embedDocuments(['mapped', 'other'])).toEqual([
      fixture,
      (await new FakeEmbedder().embedDocuments(['other']))[0],
    ]);
  });

  it('counts whitespace-separated words as tokens', () => {
    expect(new FakeEmbedder().countTokens('one two  three\nfour')).toBe(4);
  });

  it('records what it embedded', async () => {
    const embedder = new FakeEmbedder();
    await embedder.embedDocuments(['a', 'b']);
    await embedder.embedQuery('q');

    expect(embedder.documentInputs).toEqual([['a', 'b']]);
    expect(embedder.queryInputs).toEqual(['q']);
  });

  it('holds embedDocuments until released, and reports when it was reached', async () => {
    const embedder = new FakeEmbedder();
    const hold = embedder.holdNextDocuments();
    let done = false;
    const pending = embedder.embedDocuments(['a']).then(() => {
      done = true;
    });

    await hold.reached;
    await Promise.resolve();
    expect(done).toBe(false);

    hold.release();
    await pending;
    expect(done).toBe(true);
  });

  it('records the highest number of concurrent embedDocuments calls', async () => {
    const embedder = new FakeEmbedder();
    const hold = embedder.holdNextDocuments();
    const first = embedder.embedDocuments(['a']);
    await hold.reached;
    const second = embedder.embedDocuments(['b']);
    hold.release();
    await Promise.all([first, second]);

    expect(embedder.maxConcurrentDocuments).toBe(2);
  });
});
