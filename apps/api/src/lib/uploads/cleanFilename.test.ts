import { describe, expect, it } from 'vitest';
import { cleanFilename } from './cleanFilename';

const asMulterSees = (name: string): string => Buffer.from(name, 'utf8').toString('latin1');

describe('cleanFilename (DO6)', () => {
  it('re-decodes a latin1-mangled UTF-8 name', () => {
    expect(cleanFilename('rÃ©sumÃ©.pdf')).toBe('résumé.pdf');
    expect(cleanFilename(asMulterSees('報告書.pdf'))).toBe('報告書.pdf');
  });

  it('keeps a name that is not valid UTF-8 once re-encoded', () => {
    expect(cleanFilename('caf\u00e9.txt')).toBe('café.txt');
  });

  it('keeps only the base name', () => {
    expect(cleanFilename('../../etc/passwd.txt')).toBe('passwd.txt');
    expect(cleanFilename('C:\\Users\\x\\a.pdf')).toBe('a.pdf');
  });

  it('strips control characters and collapses whitespace', () => {
    expect(cleanFilename('a\u0000b.pdf')).toBe('ab.pdf');
    expect(cleanFilename('  my \t\n  report .pdf  ')).toBe('my report .pdf');
  });

  it('cuts a long name to 255 characters keeping the extension', () => {
    const cleaned = cleanFilename(`${'a'.repeat(300)}.pdf`);
    expect(cleaned).toHaveLength(255);
    expect(cleaned.endsWith('.pdf')).toBe(true);
  });

  it('counts characters, not UTF-16 units, and never splits one', () => {
    const cleaned = cleanFilename(asMulterSees(`${'😀'.repeat(300)}.md`));
    expect(Array.from(cleaned)).toHaveLength(255);
    expect(cleaned.endsWith('😀.md')).toBe(true);
  });

  it('falls back to untitled when nothing is left', () => {
    expect(cleanFilename('   .pdf')).toBe('untitled.pdf');
    expect(cleanFilename('dir/')).toBe('untitled');
    expect(cleanFilename('')).toBe('untitled');
  });
});
