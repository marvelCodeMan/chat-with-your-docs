import type { Unit } from './units';

export type Chunk = { ordinal: number; page: number | null; content: string; tokenCount: number };

export type ChunkOptions = {
  countTokens: (text: string) => number;
  chunkTokens: number;
  overlapTokens: number;
};

type Sized = { unit: Unit; tokens: number };

const SENTENCE_END = /(?<=[.!?])\s+/;

function total(units: Sized[]): number {
  return units.reduce((sum, sized) => sum + sized.tokens, 0);
}

function splitAtWhitespace(text: string, page: number | null, options: ChunkOptions): Sized[] {
  const pieces: Sized[] = [];
  let words: string[] = [];
  let tokens = 0;
  const flush = (): void => {
    if (words.length > 0)
      pieces.push({ unit: { kind: 'text', page, text: words.join(' ') }, tokens });
    words = [];
    tokens = 0;
  };
  for (const word of text.split(/\s+/).filter(Boolean)) {
    const wordTokens = options.countTokens(word);
    if (tokens + wordTokens > options.chunkTokens) flush();
    words.push(word);
    tokens += wordTokens;
  }
  flush();
  return pieces;
}

function splitOversized(sized: Sized, options: ChunkOptions): Sized[] {
  const { unit } = sized;
  if (unit.kind === 'row' || sized.tokens <= options.chunkTokens) return [sized];
  return unit.text.split(SENTENCE_END).flatMap((sentence) => {
    const tokens = options.countTokens(sentence);
    return tokens <= options.chunkTokens
      ? [{ unit: { kind: 'text' as const, page: unit.page, text: sentence }, tokens }]
      : splitAtWhitespace(sentence, unit.page, options);
  });
}

function groupByPage(units: Sized[]): Sized[][] {
  const groups: Sized[][] = [];
  for (const sized of units) {
    const current = groups.at(-1);
    if (current && current[0]?.unit.page === sized.unit.page) current.push(sized);
    else groups.push([sized]);
  }
  return groups;
}

function trailingOverlap(previous: Sized[], budget: number): Sized[] {
  const overlap: Sized[] = [];
  let tokens = 0;
  for (let i = previous.length - 1; i >= 0; i--) {
    const sized = previous[i];
    if (!sized || tokens + sized.tokens > budget) break;
    overlap.unshift(sized);
    tokens += sized.tokens;
  }
  return overlap;
}

function withHeader(lead: Sized[], next: Sized, options: ChunkOptions): Sized[] {
  const first = lead[0]?.unit ?? next.unit;
  if (first.kind !== 'row' || first.text === first.header) return lead;
  const header: Sized = {
    unit: { kind: 'row', page: first.page, text: first.header, header: first.header },
    tokens: options.countTokens(first.header),
  };
  return [header, ...lead];
}

function chunkPage(units: Sized[], options: ChunkOptions): Sized[][] {
  const chunks: Sized[][] = [];
  let previous: Sized[] = [];
  let i = 0;
  while (i < units.length) {
    const next = units[i];
    if (!next) break;
    const overlap = trailingOverlap(previous, options.overlapTokens);
    const leads = [withHeader(overlap, next, options), withHeader([], next, options), []];
    const lead = leads.find((candidate) => total(candidate) + next.tokens <= options.chunkTokens);
    const current = [...(lead ?? []), next];
    i++;
    while (lead) {
      const unit = units[i];
      if (!unit || total(current) + unit.tokens > options.chunkTokens) break;
      current.push(unit);
      i++;
    }
    chunks.push(current);
    previous = current;
  }
  return chunks;
}

export function chunkUnits(units: Unit[], options: ChunkOptions): Chunk[] {
  const sized = units
    .map((unit) => ({ unit, tokens: options.countTokens(unit.text) }))
    .filter((item) => item.tokens > 0)
    .flatMap((item) => splitOversized(item, options));
  return groupByPage(sized)
    .flatMap((page) => chunkPage(page, options))
    .map((chunk, ordinal) => ({
      ordinal,
      page: chunk[0]?.unit.page ?? null,
      content: chunk.map((sized) => sized.unit.text).join('\n'),
      tokenCount: total(chunk),
    }));
}
