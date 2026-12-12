import { describe, expect, it } from 'vitest';
import { buildContext } from './context';

const chunks = (...tokens: number[]) =>
  tokens.map((tokenCount, i) => ({ id: `c${i}`, tokenCount }));

describe('buildContext', () => {
  it('stops adding chunks at the token budget', () => {
    const context = buildContext(chunks(1200, 1200, 1200), { topK: 8, tokenBudget: 3000 });

    expect(context.map((source) => source.chunk.id)).toEqual(['c0', 'c1']);
  });

  it('takes at most TOP_K chunks', () => {
    const context = buildContext(chunks(...Array<number>(10).fill(10)), {
      topK: 8,
      tokenBudget: 3000,
    });

    expect(context).toHaveLength(8);
  });

  it('labels sources S1…Sn in fused order', () => {
    const context = buildContext(chunks(5, 5, 5), { topK: 8, tokenBudget: 3000 });

    expect(context.map(({ label, chunk }) => [label, chunk.id])).toEqual([
      ['S1', 'c0'],
      ['S2', 'c1'],
      ['S3', 'c2'],
    ]);
  });

  it('skips one oversized chunk and keeps the smaller ones after it, labels without gaps', () => {
    const context = buildContext(chunks(100, 5000, 100), { topK: 8, tokenBudget: 3000 });

    expect(context.map(({ label, chunk }) => [label, chunk.id])).toEqual([
      ['S1', 'c0'],
      ['S2', 'c2'],
    ]);
  });

  it('accepts a chunk that fills the budget exactly', () => {
    expect(buildContext(chunks(3000), { topK: 8, tokenBudget: 3000 })).toHaveLength(1);
  });

  it('returns nothing for no candidates', () => {
    expect(buildContext([], { topK: 8, tokenBudget: 3000 })).toEqual([]);
  });
});
