import type { Citation } from '@chat/shared';
import { describe, expect, it } from 'vitest';
import {
  answerMetrics,
  containsAnswer,
  containsEvidence,
  EvalQuestions,
  gateSweep,
  pickThreshold,
  score,
  type EvalQuestion,
} from './scoring';

const NOTICE: EvalQuestion = {
  id: 'notice',
  question: 'What is the notice period?',
  answerable: true,
  evidence: { doc: 'contract.pdf', page: 2, versionNo: 2, text: '60 days' },
  mustContain: ['60'],
};

function citation(overrides: Partial<Citation> = {}): Citation {
  return {
    n: 1,
    documentId: '0a1b2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d',
    documentTitle: 'contract.pdf',
    versionNo: 2,
    page: 2,
    snippet: 's',
    isOutdated: false,
    ...overrides,
  };
}

function answered(answer: string, citations: Citation[] = [citation()]) {
  return { outcome: 'answered' as const, answer, citations };
}

describe('score', () => {
  it('is correct when the text matches and a citation has the evidence document and page', () => {
    expect(score(NOTICE, answered('The notice period is 60 days [1].'))).toBe('correct');
  });

  it('is wrong with the right text but the wrong page', () => {
    expect(score(NOTICE, answered('60 days [1].', [citation({ page: 1 })]))).toBe('wrong');
  });

  it('is wrong when it cites the superseded version (R3)', () => {
    expect(score(NOTICE, answered('60 days [1].', [citation({ versionNo: 1 })]))).toBe('wrong');
  });

  it('is wrong when a required string is missing', () => {
    expect(score(NOTICE, answered('The notice period is 30 days [1].'))).toBe('wrong');
  });

  it('is abstained whenever the turn abstained', () => {
    expect(score(NOTICE, { outcome: 'abstained', answer: 'x', citations: [] })).toBe('abstained');
  });

  it('is a false answer when an unanswerable question gets answered', () => {
    const unanswerable: EvalQuestion = { id: 'u', question: 'q', answerable: false };
    expect(score(unanswerable, answered('Paris [1].'))).toBe('false_answer');
  });

  it('ignores the page for documents without pages', () => {
    const md: EvalQuestion = {
      ...NOTICE,
      evidence: { doc: 'policy.md', text: 't' },
      mustContain: ['25'],
    };
    expect(
      score(md, answered('25 days [1].', [citation({ documentTitle: 'policy.md', page: null })])),
    ).toBe('correct');
  });
});

describe('containsAnswer', () => {
  it('ignores commas and spaces inside numbers, and case', () => {
    expect(containsAnswer('Revenue was 1,200 thousand', '1200')).toBe(true);
    expect(containsAnswer('Revenue was 1200', '1,200')).toBe(true);
    expect(containsAnswer('about 1 200 EUR', '1,200')).toBe(true);
    expect(containsAnswer('NORTH AMERICA led', 'North America')).toBe(true);
  });

  it('never matches a number inside a longer number', () => {
    expect(containsAnswer('a fee of 250 EUR', '25')).toBe(false);
    expect(containsAnswer('25 days', '25')).toBe(true);
    expect(containsAnswer('rate of 16.2%', '16.2%')).toBe(true);
  });
});

describe('containsEvidence', () => {
  it('matches across whitespace differences, case-insensitively', () => {
    expect(
      containsEvidence('Western Europe | 980 |\n1,020 | 1,115', 'western europe | 980 | 1,020'),
    ).toBe(true);
  });
});

describe('answerMetrics', () => {
  it('computes precision over answered turns, recall over answerable, abstain rate over unanswerable', () => {
    const metrics = answerMetrics([
      { answerable: true, verdict: 'correct' },
      { answerable: true, verdict: 'correct' },
      { answerable: true, verdict: 'wrong' },
      { answerable: true, verdict: 'abstained' },
      { answerable: false, verdict: 'abstained' },
      { answerable: false, verdict: 'false_answer' },
    ]);

    expect(metrics.answerPrecision).toBeCloseTo(2 / 4);
    expect(metrics.answerRecall).toBeCloseTo(2 / 4);
    expect(metrics.unanswerableAbstainRate).toBeCloseTo(1 / 2);
  });

  it('reports null, not 0, when nothing was answered', () => {
    expect(answerMetrics([{ answerable: true, verdict: 'abstained' }]).answerPrecision).toBeNull();
  });
});

describe('gateSweep and pickThreshold', () => {
  const scores = [
    ...[0.9, 0.85, 0.8, 0.75, 0.7, 0.68, 0.66, 0.64, 0.62, 0.5].map((topScore) => ({
      answerable: true,
      topScore,
    })),
    { answerable: false, topScore: 0.55 },
    { answerable: false, topScore: 0.4 },
    { answerable: false, topScore: null },
  ];

  it('sweeps 0.30 to 0.85 in steps of 0.01', () => {
    const sweep = gateSweep(scores);
    expect(sweep).toHaveLength(56);
    expect(sweep[0]?.threshold).toBe(0.3);
    expect(sweep.at(-1)?.threshold).toBe(0.85);
  });

  it('counts pass and block rates at a threshold, a missing score never passing', () => {
    const at60 = gateSweep(scores).find((point) => point.threshold === 0.6);
    expect(at60).toEqual({ threshold: 0.6, passRate: 0.9, blockRate: 1 });
  });

  it('returns the highest threshold whose pass rate on answerable questions is at least 0.90', () => {
    expect(pickThreshold(gateSweep(scores))).toBe(0.62);
  });

  it('returns null when no threshold passes enough answerable questions', () => {
    expect(pickThreshold(gateSweep([{ answerable: true, topScore: 0.1 }]))).toBeNull();
  });
});

describe('EvalQuestions', () => {
  it('requires a follow-up to come right after its parent', () => {
    const follow = { ...NOTICE, id: 'f', followUpOf: 'notice', goldRewrite: 'g' };
    expect(EvalQuestions.safeParse([NOTICE, follow]).success).toBe(true);
    expect(EvalQuestions.safeParse([follow, NOTICE]).success).toBe(false);
  });

  it('requires evidence and mustContain on answerable questions', () => {
    expect(EvalQuestions.safeParse([{ id: 'x', question: 'q', answerable: true }]).success).toBe(
      false,
    );
  });
});
