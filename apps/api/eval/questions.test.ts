import { describe, expect, it } from 'vitest';
import { loadQuestions } from './questions';

describe('questions.json', () => {
  const questions = loadQuestions();

  it('parses, with about 25 answerable and 15 unanswerable questions', () => {
    expect(questions.filter((q) => q.answerable).length).toBeGreaterThanOrEqual(25);
    expect(questions.filter((q) => !q.answerable).length).toBeGreaterThanOrEqual(15);
  });

  it('has three follow-up pairs and the R3 notice-period check on v2', () => {
    expect(questions.filter((q) => q.followUpOf)).toHaveLength(3);
    expect(questions.find((q) => q.id === 'contract-notice')).toMatchObject({
      mustContain: ['60'],
      evidence: { doc: 'contract.pdf', versionNo: 2 },
    });
  });
});
