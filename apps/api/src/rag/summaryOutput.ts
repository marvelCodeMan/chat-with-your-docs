import { z } from 'zod';

const KEPT_QUESTIONS = 5;

function uniqueIgnoringCase(questions: string[]): string[] {
  const seen = new Set<string>();
  return questions.filter((question) => {
    const key = question.toLowerCase();
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

export const SummaryOutput = z
  .object({
    summary: z.string().trim().min(1).max(800),
    suggestedQuestions: z.array(z.string().trim().min(5).max(200)).min(1).max(10),
  })
  .transform(({ summary, suggestedQuestions }) => ({
    summary,
    suggestedQuestions: uniqueIgnoringCase(suggestedQuestions).slice(0, KEPT_QUESTIONS),
  }));

export type SummaryOutput = z.infer<typeof SummaryOutput>;
