export type AnswerPart = string | { marker: number };

const MARKER = /\[(\d+)\]/g;

export function splitMarkers(text: string, citationNumbers: Iterable<number>): AnswerPart[] {
  const known = new Set(citationNumbers);
  const parts: AnswerPart[] = [];
  let literal = '';
  let last = 0;
  for (const match of text.matchAll(MARKER)) {
    const n = Number(match[1]);
    literal += text.slice(last, match.index);
    last = match.index + match[0].length;
    if (known.has(n)) {
      if (literal) parts.push(literal);
      literal = '';
      parts.push({ marker: n });
    } else {
      literal += match[0];
    }
  }
  literal += text.slice(last);
  if (literal) parts.push(literal);
  return parts;
}
