import { describe, expect, it } from 'vitest';
import { AppError } from '../appError';
import { inspectUpload } from './inspectUpload';

const bytes = (value: string): Uint8Array => new TextEncoder().encode(value);
const PNG = Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13]);

function codeOf(run: () => unknown): string | null {
  try {
    run();
    return null;
  } catch (error) {
    if (error instanceof AppError) return `${error.status} ${error.code}`;
    throw error;
  }
}

describe('inspectUpload (DO5)', () => {
  it('accepts a PDF that starts with %PDF-', () => {
    expect(inspectUpload(bytes('%PDF-1.7\n...'), 'a.pdf')).toEqual({
      sourceType: 'pdf',
      filename: 'a.pdf',
    });
  });

  it('refuses PNG bytes named .pdf', () => {
    expect(codeOf(() => inspectUpload(PNG, 'a.pdf'))).toBe('415 UNSUPPORTED_FILE_TYPE');
  });

  it('accepts text and markdown by extension, case-insensitively', () => {
    expect(inspectUpload(bytes('hello'), 'a.txt').sourceType).toBe('txt');
    expect(inspectUpload(bytes('# x'), 'notes.MD').sourceType).toBe('md');
    expect(inspectUpload(bytes('# x'), 'x.markdown').sourceType).toBe('md');
  });

  it('refuses an unsupported extension whatever the content', () => {
    expect(codeOf(() => inspectUpload(bytes('hello'), 'a.docx'))).toBe('415 UNSUPPORTED_FILE_TYPE');
  });

  it('refuses text that is not UTF-8 or contains a NUL byte', () => {
    const utf16 = Uint8Array.from([0xff, 0xfe, 0x68, 0x00, 0x69, 0x00]);
    expect(codeOf(() => inspectUpload(utf16, 'a.txt'))).toBe('415 UNSUPPORTED_FILE_TYPE');
    expect(codeOf(() => inspectUpload(bytes('a\u0000b'), 'a.md'))).toBe(
      '415 UNSUPPORTED_FILE_TYPE',
    );
  });

  it('refuses an empty or blank file', () => {
    expect(codeOf(() => inspectUpload(new Uint8Array(), 'a.txt'))).toBe('400 EMPTY_FILE');
    expect(codeOf(() => inspectUpload(new Uint8Array(), 'a.pdf'))).toBe('400 EMPTY_FILE');
    expect(codeOf(() => inspectUpload(bytes('   \n'), 'a.txt'))).toBe('400 EMPTY_FILE');
  });

  it('accepts UTF-8 text with a byte order mark', () => {
    const withBom = Uint8Array.from([0xef, 0xbb, 0xbf, ...bytes('hello')]);
    expect(inspectUpload(withBom, 'a.txt').sourceType).toBe('txt');
  });

  it('returns the cleaned filename', () => {
    expect(inspectUpload(bytes('hello'), '../dir/rÃ©sumÃ©.txt').filename).toBe('résumé.txt');
  });
});
