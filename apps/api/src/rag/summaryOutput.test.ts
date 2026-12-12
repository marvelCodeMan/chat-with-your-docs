import { describe, expect, it } from 'vitest';
import { SummaryOutput } from './summaryOutput';

function questions(n: number): string[] {
  return Array.from({ length: n }, (_, i) => `Question number ${i}?`);
}

describe('SummaryOutput', () => {
  it('keeps the first 5 of 7 questions', () => {
    const parsed = SummaryOutput.parse({ summary: 'A report.', suggestedQuestions: questions(7) });

    expect(parsed.suggestedQuestions).toEqual(questions(5));
  });

  it('removes case-insensitive duplicates', () => {
    const parsed = SummaryOutput.parse({
      summary: 'A report.',
      suggestedQuestions: ['What is X?', 'what is x?'],
    });

    expect(parsed.suggestedQuestions).toEqual(['What is X?']);
  });

  it('trims the summary and the questions', () => {
    const parsed = SummaryOutput.parse({
      summary: '  A report.  ',
      suggestedQuestions: ['  What is X?  '],
    });

    expect(parsed).toEqual({ summary: 'A report.', suggestedQuestions: ['What is X?'] });
  });

  it('rejects an empty or blank summary', () => {
    expect(SummaryOutput.safeParse({ summary: '', suggestedQuestions: questions(3) }).success).toBe(
      false,
    );
    expect(
      SummaryOutput.safeParse({ summary: '   ', suggestedQuestions: questions(3) }).success,
    ).toBe(false);
  });

  it('rejects a summary over 800 characters', () => {
    const result = SummaryOutput.safeParse({
      summary: 'x'.repeat(801),
      suggestedQuestions: questions(3),
    });

    expect(result.success).toBe(false);
  });

  it('rejects no questions, more than 10, or a question under 5 characters', () => {
    const parse = (suggestedQuestions: string[]): boolean =>
      SummaryOutput.safeParse({ summary: 'A report.', suggestedQuestions }).success;

    expect(parse([])).toBe(false);
    expect(parse(questions(11))).toBe(false);
    expect(parse(['Why?'])).toBe(false);
  });
});
