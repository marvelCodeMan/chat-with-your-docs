import { IngestionFailure } from '../ingestion/failures';
import { buildLines } from './pdf/buildLines';
import { extractPages } from './pdf/extractPages';
import { extractUnits } from './text/extractUnits';
import type { Unit } from './units';

export type SourceType = 'pdf' | 'txt' | 'md';

export type ParsedDocument = { units: Unit[]; pageCount: number | null };

function decodeUtf8(bytes: Uint8Array): string {
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    throw new IngestionFailure('UNREADABLE');
  }
}

export async function parseDocument(
  sourceType: SourceType,
  bytes: Uint8Array,
  limits: { maxPdfPages: number },
): Promise<ParsedDocument> {
  if (sourceType !== 'pdf') return { units: extractUnits(decodeUtf8(bytes)), pageCount: null };
  const pages = await extractPages(bytes, limits);
  return {
    units: pages.flatMap((page) => buildLines(page.items, page.page)),
    pageCount: pages.length,
  };
}
