import { getDocumentProxy } from 'unpdf';
import { IngestionFailure } from '../../ingestion/failures';
import { yieldToEventLoop } from '../../lib/yieldToEventLoop';
import type { PositionedItem } from './buildLines';

const MIN_TEXT_CHARS = 50;
const ERRORS_ONLY = 0;

export type PdfPage = { page: number; items: PositionedItem[] };

type PdfDocument = Awaited<ReturnType<typeof getDocumentProxy>>;
export type TextContentItem = Awaited<
  ReturnType<Awaited<ReturnType<PdfDocument['getPage']>>['getTextContent']>
>['items'][number];

export function toPositioned(item: TextContentItem): PositionedItem | null {
  if (!('str' in item)) return null;
  const transform: number[] = item.transform;
  const [, b = 0, c = 0, d = 0, x = 0, y = 0] = transform;
  return {
    // Fonts with broken glyph maps can yield NUL, which Postgres text cannot store.
    str: item.str.replaceAll('\u0000', ''),
    x,
    y,
    width: item.width,
    fontSize: Math.hypot(c, d),
    rotated: b !== 0 || c !== 0,
  };
}

async function open(bytes: Uint8Array): Promise<PdfDocument> {
  try {
    // pdf.js may detach the buffer it is given, so it gets a copy.
    return await getDocumentProxy(new Uint8Array(bytes), { verbosity: ERRORS_ONLY });
  } catch (error) {
    const encrypted = error instanceof Error && error.name === 'PasswordException';
    throw new IngestionFailure(encrypted ? 'ENCRYPTED' : 'UNREADABLE');
  }
}

async function readPages(pdf: PdfDocument): Promise<PdfPage[]> {
  const pages: PdfPage[] = [];
  for (let page = 1; page <= pdf.numPages; page++) {
    try {
      const content = await (await pdf.getPage(page)).getTextContent();
      const items = content.items
        .map(toPositioned)
        .filter((item): item is PositionedItem => item !== null);
      pages.push({ page, items });
    } catch {
      throw new IngestionFailure('UNREADABLE');
    }
    await yieldToEventLoop();
  }
  return pages;
}

function textChars(pages: PdfPage[]): number {
  return pages.reduce(
    (sum, page) =>
      sum + page.items.reduce((chars, item) => chars + item.str.replace(/\s/g, '').length, 0),
    0,
  );
}

export async function extractPages(
  bytes: Uint8Array,
  limits: { maxPdfPages: number },
): Promise<PdfPage[]> {
  const pdf = await open(bytes);
  try {
    if (pdf.numPages === 0) throw new IngestionFailure('UNREADABLE');
    if (pdf.numPages > limits.maxPdfPages) throw new IngestionFailure('TOO_MANY_PAGES');
    const pages = await readPages(pdf);
    if (textChars(pages) < MIN_TEXT_CHARS) throw new IngestionFailure('NO_TEXT_LAYER');
    return pages;
  } finally {
    await pdf.loadingTask.destroy();
  }
}
