import { describe, expect, it } from 'vitest';
import { FAILURE_CODES, failureCodeOf, failureText, IngestionFailure } from './failures';

describe('failures', () => {
  it('has fixed, non-empty text for every code', () => {
    for (const code of FAILURE_CODES) {
      expect(failureText(code, { maxPdfPages: 300 }).length).toBeGreaterThan(20);
    }
  });

  it('puts the page limit into the TOO_MANY_PAGES text', () => {
    expect(failureText('TOO_MANY_PAGES', { maxPdfPages: 300 })).toBe(
      'This PDF has more than 300 pages. Split it and upload the parts.',
    );
  });

  it('keeps the code of an IngestionFailure', () => {
    expect(failureCodeOf(new IngestionFailure('ENCRYPTED'))).toBe('ENCRYPTED');
  });

  it('maps any other error to INTERNAL without its message', () => {
    const error = new Error('relation chunks … password=x');
    const code = failureCodeOf(error);
    const text = failureText(code, { maxPdfPages: 300 });

    expect(code).toBe('INTERNAL');
    expect(text).toBe('Something went wrong while processing this file. Upload it again.');
    expect(text).not.toContain('password=x');
  });
});
