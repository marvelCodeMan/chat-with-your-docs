import { describe, expect, it } from 'vitest';
import { fixturePdfs, TABLE_HEADER, TABLE_ROWS } from '../../../test/fixtures/makePdf';
import { IngestionFailure, type FailureCode } from '../../ingestion/failures';
import { buildLines } from './buildLines';
import { extractPages, toPositioned, type TextContentItem } from './extractPages';

const pdfs = fixturePdfs();
const limits = { maxPdfPages: 300 };

async function failureOf(bytes: Uint8Array, maxPdfPages = 300): Promise<FailureCode | null> {
  try {
    await extractPages(bytes, { maxPdfPages });
    return null;
  } catch (error) {
    if (error instanceof IngestionFailure) return error.code;
    throw error;
  }
}

describe('extractPages', () => {
  it('returns positioned items page by page', async () => {
    const pages = await extractPages(pdfs.text2Pages, limits);
    const textOf = (page: number): string =>
      pages[page - 1]?.items.map((item) => item.str).join(' ') ?? '';

    expect(pages.map((page) => page.page)).toEqual([1, 2]);
    expect(textOf(1)).toContain('ALPHA-ONE');
    expect(textOf(1)).not.toContain('BRAVO-TWO');
    expect(textOf(2)).toContain('BRAVO-TWO');
  });

  it('gives items a font size and an upright orientation', async () => {
    const [first] = await extractPages(pdfs.text2Pages, limits);
    const item = first?.items.find((candidate) => candidate.str.includes('ALPHA-ONE'));

    expect(item?.fontSize).toBeCloseTo(10, 1);
    expect(item?.rotated).toBe(false);
    expect(item?.x).toBeCloseTo(72, 1);
  });

  it('positions table cells so buildLines rebuilds the rows', async () => {
    const [page] = await extractPages(pdfs.table, limits);
    const rows = buildLines(page?.items ?? [], 1)
      .filter((unit) => unit.kind === 'row')
      .map((unit) => unit.text);

    expect(rows).toEqual([TABLE_HEADER, ...TABLE_ROWS].map((cells) => cells.join(' | ')));
  });

  it('fails a PDF with no text layer as NO_TEXT_LAYER', async () => {
    expect(await failureOf(pdfs.scanned)).toBe('NO_TEXT_LAYER');
  });

  it('fails a password-protected PDF as ENCRYPTED', async () => {
    expect(await failureOf(pdfs.encrypted)).toBe('ENCRYPTED');
  });

  it('fails a damaged PDF as UNREADABLE', async () => {
    expect(await failureOf(pdfs.corrupt)).toBe('UNREADABLE');
  });

  it('fails a PDF over the page limit as TOO_MANY_PAGES', async () => {
    expect(await failureOf(pdfs.text2Pages, 1)).toBe('TOO_MANY_PAGES');
  });

  it('leaves the caller’s buffer usable', async () => {
    const bytes = new Uint8Array(pdfs.text2Pages);
    await extractPages(bytes, limits);

    expect(bytes.byteLength).toBe(pdfs.text2Pages.byteLength);
  });
});

describe('toPositioned', () => {
  const item = (str: string): TextContentItem => ({
    str,
    dir: 'ltr',
    transform: [10, 0, 0, 10, 72, 700],
    width: 40,
    height: 10,
    fontName: 'F1',
    hasEOL: false,
  });

  it('removes NUL characters, which Postgres text cannot store', () => {
    expect(toPositioned(item('Q3\u0000 revenue\u0000'))?.str).toBe('Q3 revenue');
  });

  it('keeps position and font size', () => {
    expect(toPositioned(item('x'))).toEqual({
      str: 'x',
      x: 72,
      y: 700,
      width: 40,
      fontSize: 10,
      rotated: false,
    });
  });
});
