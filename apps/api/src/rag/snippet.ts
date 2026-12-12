const SNIPPET_MAX_CHARS = 1500;
const ELLIPSIS = '…';

function isHighSurrogate(code: number): boolean {
  return code >= 0xd800 && code <= 0xdbff;
}

export function snippetOf(content: string): string {
  const text = content.trim();
  if (text.length <= SNIPPET_MAX_CHARS) return text;
  let cut = text.slice(0, SNIPPET_MAX_CHARS - ELLIPSIS.length);
  const lastSpace = cut.search(/\s\S*$/);
  if (lastSpace > 0) cut = cut.slice(0, lastSpace);
  if (isHighSurrogate(cut.charCodeAt(cut.length - 1))) cut = cut.slice(0, -1);
  return `${cut.trimEnd()}${ELLIPSIS}`;
}
