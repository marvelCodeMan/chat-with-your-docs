import { describe, expect, it } from 'vitest';
import { LIMITS, readyDocument } from '@/test/documentFixtures';
import { titleMatches, uploadProblem } from './checkUpload';

const MB = 1024 * 1024;

describe('uploadProblem', () => {
  it('accepts a supported file within the limit', () => {
    expect(uploadProblem({ name: 'a.PDF', size: 25 * MB }, LIMITS)).toBeNull();
  });

  it('refuses an unsupported extension', () => {
    expect(uploadProblem({ name: 'a.docx', size: 10 }, LIMITS)).toBe(
      'Only PDF, TXT and Markdown files are supported',
    );
  });

  it('refuses a file over the server limit', () => {
    expect(uploadProblem({ name: 'a.pdf', size: 25 * MB + 1 }, LIMITS)).toBe(
      'This file is larger than 25 MB',
    );
  });
});

describe('titleMatches', () => {
  it('matches titles case-insensitively', () => {
    const report = readyDocument({ title: 'Report.pdf' });
    const other = readyDocument({ title: 'other.pdf' });
    expect(titleMatches([report, other], 'report.pdf')).toEqual([report]);
    expect(titleMatches([report, other], 'report.txt')).toEqual([]);
  });
});
