import { z } from 'zod';

export const AnswerOutput = z.object({
  answerable: z.boolean(),
  answer: z.string(),
});

export type AnswerOutput = z.infer<typeof AnswerOutput>;
