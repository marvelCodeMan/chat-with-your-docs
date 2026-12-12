import { z } from 'zod';

export const MAX_QUESTION_CHARS = 1000;
export const CHAT_HISTORY_LIMIT = 50;

// Postgres text cannot hold NUL, so it is refused here instead of failing as a 500 later.
export const AskBody = z.object({
  question: z
    .string()
    .trim()
    .min(1)
    .max(MAX_QUESTION_CHARS)
    .refine((question) => !question.includes('\u0000'), {
      message: 'Question contains a NUL byte',
    }),
});
export type AskBody = z.infer<typeof AskBody>;

export const Citation = z.object({
  n: z.number().int().min(1),
  documentId: z.uuid(),
  documentTitle: z.string(),
  versionNo: z.number().int().min(1),
  page: z.number().int().min(1).nullable(),
  snippet: z.string(),
  isOutdated: z.boolean(),
});
export type Citation = z.infer<typeof Citation>;

export const TurnOutcome = z.enum(['answered', 'abstained']);
export type TurnOutcome = z.infer<typeof TurnOutcome>;

export const ChatTurn = z.object({
  id: z.uuid(),
  question: z.string(),
  searchedFor: z.string().nullable(),
  answer: z.string(),
  outcome: TurnOutcome,
  createdAt: z.iso.datetime({ offset: true }),
  citations: z.array(Citation),
});
export type ChatTurn = z.infer<typeof ChatTurn>;

export const TurnResponse = z.object({ turn: ChatTurn });
export type TurnResponse = z.infer<typeof TurnResponse>;

export const ChatHistoryResponse = z.object({ turns: z.array(ChatTurn) });
export type ChatHistoryResponse = z.infer<typeof ChatHistoryResponse>;
