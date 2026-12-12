import { describe, expect, it } from 'vitest';
import { chunkUnits, type Chunk } from './chunk';
import { rowsWithHeader, type Unit } from './units';

const countTokens = (text: string): number => text.split(/\s+/).filter(Boolean).length;
const options = { countTokens, chunkTokens: 20, overlapTokens: 5 };

function words(n: number, prefix = 'w'): string {
  return Array.from({ length: n }, (_, i) => `${prefix}${i}`).join(' ');
}

function text(n: number, page: number | null = 1, prefix = 'w'): Unit {
  return { kind: 'text', page, text: words(n, prefix) };
}

function table(rows: number, cellsPerRow: number, page: number | null = 1): Unit[] {
  const header = Array.from({ length: cellsPerRow }, (_, c) => `H${c}`);
  const body = Array.from({ length: rows }, (_, r) =>
    Array.from({ length: cellsPerRow }, (_, c) => `r${r}c${c}`),
  );
  return rowsWithHeader([header, ...body], page);
}

function rowsIn(chunk: Chunk): string[] {
  return chunk.content.split('\n');
}

describe('chunkUnits', () => {
  it('keeps every chunk within the token budget', () => {
    const chunks = chunkUnits([text(8), text(8), text(8), text(8), text(8)], options);

    expect(chunks.length).toBeGreaterThan(1);
    for (const chunk of chunks) expect(chunk.tokenCount).toBeLessThanOrEqual(20);
  });

  it('never puts units from two pages in one chunk', () => {
    const chunks = chunkUnits([text(3, 1, 'a'), text(3, 2, 'b')], options);

    expect(chunks.map((chunk) => chunk.page)).toEqual([1, 2]);
    expect(chunks[1]?.content).not.toContain('a0');
  });

  it('keeps every row of a long table whole', () => {
    const units = table(12, 3);
    const chunks = chunkUnits(units, options);
    const rowTexts = units.map((unit) => unit.text);

    for (const row of rowTexts) {
      expect(chunks.some((chunk) => rowsIn(chunk).includes(row))).toBe(true);
    }
    for (const chunk of chunks) {
      for (const line of rowsIn(chunk)) expect(rowTexts).toContain(line);
    }
  });

  it('starts every chunk that begins mid-table with the header row', () => {
    const units = table(12, 3);
    const header = units[0]?.text;
    const chunks = chunkUnits(units, options);

    expect(chunks.length).toBeGreaterThan(2);
    for (const chunk of chunks) expect(rowsIn(chunk)[0]).toBe(header);
  });

  it('carries the trailing whole units that fit the overlap budget', () => {
    const chunks = chunkUnits(
      [text(10, 1, 'a'), text(6, 1, 'b'), text(4, 1, 'c'), text(10, 1, 'd')],
      options,
    );

    expect(chunks.map((chunk) => chunk.content)).toEqual([
      [words(10, 'a'), words(6, 'b'), words(4, 'c')].join('\n'),
      [words(4, 'c'), words(10, 'd')].join('\n'),
    ]);
  });

  it('carries no overlap when the last unit is larger than the overlap budget', () => {
    const chunks = chunkUnits([text(14, 1, 'a'), text(6, 1, 'b'), text(10, 1, 'c')], options);

    expect(chunks[1]?.content).toBe(words(10, 'c'));
  });

  it('splits an oversized paragraph at sentence ends', () => {
    const sentence = (s: number): string => `${words(9, `s${s}x`)} end${s}.`;
    const paragraph = Array.from({ length: 6 }, (_, s) => sentence(s)).join(' ');
    const chunks = chunkUnits([{ kind: 'text', page: 1, text: paragraph }], options);

    expect(chunks.length).toBeGreaterThan(1);
    for (const chunk of chunks) {
      expect(chunk.tokenCount).toBeLessThanOrEqual(20);
      expect(chunk.content).toMatch(/end\d\.$/);
    }
  });

  it('splits an oversized sentence at whitespace as a last resort', () => {
    const chunks = chunkUnits([text(50)], options);

    expect(chunks.map((chunk) => chunk.tokenCount)).toEqual([20, 20, 10]);
    expect(chunks.map((chunk) => chunk.content).join(' ')).toBe(words(50));
  });

  it('keeps a row larger than the budget intact as its own chunk', () => {
    const units = rowsWithHeader([Array.from({ length: 30 }, (_, c) => `big${c}`)], 1);
    const chunks = chunkUnits([text(5, 1, 'a'), ...units, text(5, 1, 'b')], options);
    const big = chunks.find((chunk) => chunk.content.includes('big0'));

    const row = units[0]?.text ?? '';

    expect(big?.content).toBe(row);
    expect(big?.tokenCount).toBe(countTokens(row));
    expect(big?.tokenCount).toBeGreaterThan(20);
  });

  it('numbers chunks 0..n-1 with no gaps, across pages', () => {
    const chunks = chunkUnits([text(15, 1), text(15, 1), text(15, 2), text(15, 3)], options);

    expect(chunks.map((chunk) => chunk.ordinal)).toEqual(chunks.map((_, i) => i));
  });

  it('keeps a null page for text documents', () => {
    const chunks = chunkUnits([text(3, null), text(3, null)], options);

    expect(chunks).toEqual([
      { ordinal: 0, page: null, content: `${words(3)}\n${words(3)}`, tokenCount: 6 },
    ]);
  });

  it('returns no chunks for no units', () => {
    expect(chunkUnits([], options)).toEqual([]);
  });
});
