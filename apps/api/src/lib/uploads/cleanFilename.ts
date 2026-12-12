const MAX_CHARS = 255;
const UNTITLED = 'untitled';
const EXTENSION = /^[\p{L}\p{N}]{1,10}$/u;

// Multer decodes the multipart filename as latin1; browsers send UTF-8.
function redecodeUtf8(name: string): string {
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(Buffer.from(name, 'latin1'));
  } catch {
    return name;
  }
}

function splitExtension(name: string): { stem: string; extension: string } {
  const dot = name.lastIndexOf('.');
  const extension = dot < 0 ? '' : name.slice(dot + 1);
  if (!EXTENSION.test(extension)) return { stem: name, extension: '' };
  return { stem: name.slice(0, dot), extension };
}

export function cleanFilename(raw: string): string {
  const base = redecodeUtf8(raw).split(/[/\\]/).pop() ?? '';
  const name = base
    .replace(/\p{Cc}/gu, (char) => (/\s/.test(char) ? ' ' : ''))
    .replace(/\s+/g, ' ')
    .trim();
  const { stem, extension } = splitExtension(name);
  const suffix = extension ? `.${extension}` : '';
  const kept = Array.from(stem)
    .slice(0, MAX_CHARS - Array.from(suffix).length)
    .join('');
  return `${kept || UNTITLED}${suffix}`;
}
