import type { ChatTurn } from '@chat/shared';
import { z } from 'zod';

const Evidence = z.object({
  doc: z.string().min(1),
  text: z.string().min(1),
  page: z.number().int().min(1).optional(),
  versionNo: z.number().int().min(1).optional(),
});

export const EvalQuestion = z
  .object({
    id: z.string().min(1),
    question: z.string().min(1),
    answerable: z.boolean(),
    evidence: Evidence.optional(),
    mustContain: z.array(z.string().min(1)).optional(),
    followUpOf: z.string().optional(),
    goldRewrite: z.string().optional(),
  })
  .refine((q) => !q.answerable || (q.evidence && q.mustContain && q.mustContain.length > 0), {
    message: 'an answerable question needs evidence and mustContain',
  })
  .refine((q) => !q.followUpOf || q.goldRewrite, {
    message: 'a follow-up needs a gold rewrite',
  });
export type EvalQuestion = z.infer<typeof EvalQuestion>;

// A follow-up must come right after the question it follows, so the runs can replay the history.
export const EvalQuestions = z.array(EvalQuestion).superRefine((questions, ctx) => {
  const ids = new Set<string>();
  questions.forEach((q, i) => {
    if (ids.has(q.id)) ctx.addIssue({ code: 'custom', message: `duplicate id ${q.id}` });
    ids.add(q.id);
    if (q.followUpOf && questions[i - 1]?.id !== q.followUpOf) {
      ctx.addIssue({ code: 'custom', message: `${q.id} must follow ${q.followUpOf}` });
    }
  });
});

function normalize(text: string): string {
  let out = text.toLowerCase().replace(/\s+/g, ' ');
  let previous = '';
  while (previous !== out) {
    previous = out;
    out = out.replace(/(\d)[, ](?=\d)/g, '$1');
  }
  return out;
}

function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

// Case-insensitive; "," and spaces inside numbers are ignored; a number never matches inside a longer one.
export function containsAnswer(answer: string, needle: string): boolean {
  return new RegExp(`(?<!\\d)${escapeRegExp(normalize(needle))}(?!\\d)`).test(normalize(answer));
}

export function containsEvidence(content: string, evidenceText: string): boolean {
  return normalize(content).includes(normalize(evidenceText));
}

export type Verdict = 'correct' | 'wrong' | 'false_answer' | 'abstained';

export function score(
  question: EvalQuestion,
  turn: Pick<ChatTurn, 'outcome' | 'answer' | 'citations'>,
): Verdict {
  if (turn.outcome === 'abstained') return 'abstained';
  if (!question.answerable || !question.evidence) return 'false_answer';
  const { doc, page, versionNo } = question.evidence;
  const textOk = (question.mustContain ?? []).every((needle) =>
    containsAnswer(turn.answer, needle),
  );
  const citedOk = turn.citations.some(
    (citation) =>
      citation.documentTitle === doc &&
      (page === undefined || citation.page === page) &&
      (versionNo === undefined || citation.versionNo === versionNo),
  );
  return textOk && citedOk ? 'correct' : 'wrong';
}

export type AnswerMetrics = {
  answerPrecision: number | null;
  unanswerableAbstainRate: number | null;
  answerRecall: number | null;
  counts: Record<Verdict, number> & { answerable: number; unanswerable: number };
};

function ratio(part: number, whole: number): number | null {
  return whole === 0 ? null : part / whole;
}

export function answerMetrics(
  results: readonly { answerable: boolean; verdict: Verdict }[],
): AnswerMetrics {
  const count = (verdict: Verdict, answerable?: boolean) =>
    results.filter(
      (r) => r.verdict === verdict && (answerable === undefined || r.answerable === answerable),
    ).length;
  const answerable = results.filter((r) => r.answerable).length;
  const unanswerable = results.length - answerable;
  const correct = count('correct');
  const answered = correct + count('wrong') + count('false_answer');
  return {
    answerPrecision: ratio(correct, answered),
    unanswerableAbstainRate: ratio(count('abstained', false), unanswerable),
    answerRecall: ratio(correct, answerable),
    counts: {
      correct,
      wrong: count('wrong'),
      false_answer: count('false_answer'),
      abstained: count('abstained'),
      answerable,
      unanswerable,
    },
  };
}

export type GatePoint = { threshold: number; passRate: number | null; blockRate: number | null };

export const SWEEP_FROM = 30;
export const SWEEP_TO = 85;

export function gateSweep(
  scores: readonly { answerable: boolean; topScore: number | null }[],
): GatePoint[] {
  const answerable = scores.filter((s) => s.answerable);
  const unanswerable = scores.filter((s) => !s.answerable);
  const passes = (s: { topScore: number | null }, t: number) =>
    s.topScore !== null && s.topScore >= t;
  return Array.from({ length: SWEEP_TO - SWEEP_FROM + 1 }, (_, i) => {
    const threshold = (SWEEP_FROM + i) / 100;
    return {
      threshold,
      passRate: ratio(answerable.filter((s) => passes(s, threshold)).length, answerable.length),
      blockRate: ratio(
        unanswerable.filter((s) => !passes(s, threshold)).length,
        unanswerable.length,
      ),
    };
  });
}

// Step 1 of choosing RETRIEVAL_MIN_SCORE: the highest threshold the gate alone cannot push
// answer recall under target with (06 §Evaluation).
export function pickThreshold(sweep: readonly GatePoint[], minPassRate = 0.9): number | null {
  const passing = sweep.filter((point) => point.passRate !== null && point.passRate >= minPassRate);
  return passing.length === 0 ? null : Math.max(...passing.map((point) => point.threshold));
}
