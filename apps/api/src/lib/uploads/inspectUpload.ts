import { sourceTypeForFilename, type SourceType } from '@chat/shared';
import { AppError } from '../appError';
import { cleanFilename } from './cleanFilename';

export type InspectedUpload = { sourceType: SourceType; filename: string };

const PDF_MAGIC = new TextEncoder().encode('%PDF-');

const unsupported = () =>
  new AppError(415, 'UNSUPPORTED_FILE_TYPE', 'Only PDF, TXT and Markdown (UTF-8) are supported');
const empty = () => new AppError(400, 'EMPTY_FILE', 'The file is empty');

function startsWithPdfMagic(bytes: Uint8Array): boolean {
  return PDF_MAGIC.every((byte, i) => bytes[i] === byte);
}

function checkText(bytes: Uint8Array): void {
  let text: string;
  try {
    text = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    throw unsupported();
  }
  if (text.includes('\u0000')) throw unsupported();
  if (text.trim() === '') throw empty();
}

export function inspectUpload(bytes: Uint8Array, rawFilename: string): InspectedUpload {
  const filename = cleanFilename(rawFilename);
  const sourceType = sourceTypeForFilename(filename);
  if (!sourceType) throw unsupported();
  if (bytes.byteLength === 0) throw empty();
  if (sourceType === 'pdf') {
    if (!startsWithPdfMagic(bytes)) throw unsupported();
  } else {
    checkText(bytes);
  }
  return { sourceType, filename };
}
