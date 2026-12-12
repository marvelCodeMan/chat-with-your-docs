export const FAILURE_CODES = [
  'NO_TEXT_LAYER',
  'ENCRYPTED',
  'UNREADABLE',
  'TOO_MANY_PAGES',
  'QUEUE_FULL',
  'INTERRUPTED',
  'INTERNAL',
] as const;

export type FailureCode = (typeof FAILURE_CODES)[number];

export class IngestionFailure extends Error {
  constructor(readonly code: FailureCode) {
    super(`ingestion failed: ${code}`);
    this.name = 'IngestionFailure';
  }
}

export function failureText(code: FailureCode, limits: { maxPdfPages: number }): string {
  switch (code) {
    case 'NO_TEXT_LAYER':
      return "This PDF has no selectable text (it looks scanned). OCR isn't supported. Upload a PDF with a text layer.";
    case 'ENCRYPTED':
      return 'This PDF is password-protected. Remove the password and upload it again.';
    case 'UNREADABLE':
      return "This file couldn't be read. It may be damaged.";
    case 'TOO_MANY_PAGES':
      return `This PDF has more than ${limits.maxPdfPages} pages. Split it and upload the parts.`;
    case 'QUEUE_FULL':
      return 'The server is busy processing other files. Upload this again in a few minutes.';
    case 'INTERRUPTED':
      return 'Processing was interrupted by a server restart. Upload the file again.';
    case 'INTERNAL':
      return 'Something went wrong while processing this file. Upload it again.';
  }
}

export function failureCodeOf(error: unknown): FailureCode {
  return error instanceof IngestionFailure ? error.code : 'INTERNAL';
}
