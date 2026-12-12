import { ChatTurn, Citation } from '@chat/shared';
import { FOREIGN_KEY_VIOLATION, pgErrorCode } from '../db/pgErrorCode';
import { AppError } from '../lib/appError';
import { logger, type LogFields } from '../lib/logger';
import type { EmbeddingProvider } from '../providers/embedding/index';
import { LlmBusyError, LlmInvalidOutputError, isLlmError } from '../providers/llm/errors';
import type { LlmProvider, LlmUsage } from '../providers/llm/index';
import { abstainMessage, type AbstainReason } from '../rag/abstain';
import { AnswerOutput } from '../rag/answerOutput';
import { checkCitations } from '../rag/citations';
import { buildContext, type ContextSource } from '../rag/context';
import { documentsGate, scoreGate, topScore } from '../rag/gate';
import { answerPrompt, type Prompt } from '../rag/prompts';
import { rewriteQuestion } from '../rag/rewrite';
import { snippetOf } from '../rag/snippet';
import * as chatRepo from '../repositories/chatRepo';
import type { NewCitation, TurnRow } from '../repositories/chatRepo';
import * as retrievalRepo from '../repositories/retrievalRepo';
import type { RetrievedChunk } from '../repositories/retrievalRepo';

export const HISTORY_PAGE = 50;
const ANSWER_OUTPUT_TOKENS = 1500;
const ANSWER_ATTEMPTS = 2;

export type ChatSettings = {
  minScore: number;
  topK: number;
  vectorK: number;
  keywordK: number;
  contextTokens: number;
  historyTurns: number;
  answerModel: string;
  rewriteModel: string;
};

export type ChatDeps = {
  embedder: EmbeddingProvider;
  llm: LlmProvider;
  settings: ChatSettings;
};

type Stats = LogFields & { promptTokens: number; completionTokens: number };

const sourcesChanged = () =>
  new AppError(409, 'SOURCES_CHANGED', 'Your documents changed while answering. Ask again.');

function toChatTurn(row: TurnRow): ChatTurn {
  return ChatTurn.parse({
    ...row,
    createdAt: row.createdAt.toISOString(),
    citations: Citation.array().parse(row.citations),
  });
}

async function timed<T>(stats: Stats, field: keyof Stats, work: () => Promise<T>): Promise<T> {
  const started = performance.now();
  try {
    return await work();
  } finally {
    Object.assign(stats, { [field]: Math.round(performance.now() - started) });
  }
}

function countUsage(stats: Stats): (usage: LlmUsage) => void {
  return (usage) => {
    stats.promptTokens += usage.promptTokens;
    stats.completionTokens += usage.completionTokens;
  };
}

function toServiceError(error: unknown): unknown {
  if (error instanceof LlmBusyError) {
    return new AppError(503, 'LLM_BUSY', 'The AI service is busy, try again in a minute.', {
      retryAfterSec: error.retryAfterSec,
    });
  }
  if (isLlmError(error)) {
    return new AppError(
      503,
      'LLM_UNAVAILABLE',
      'The AI service is unavailable right now. Try again later.',
    );
  }
  return error;
}

// Invalid JSON gets one retry; busy and unavailable do not, because the user is waiting (06 Q13).
async function generateAnswer(
  llm: LlmProvider,
  model: string,
  prompt: Prompt,
  stats: Stats,
): Promise<AnswerOutput> {
  for (let attempt = 1; ; attempt++) {
    try {
      return await llm.chatJson({
        model,
        ...prompt,
        schema: AnswerOutput,
        maxOutputTokens: ANSWER_OUTPUT_TOKENS,
        onUsage: countUsage(stats),
      });
    } catch (error) {
      if (error instanceof LlmInvalidOutputError && attempt < ANSWER_ATTEMPTS) continue;
      throw toServiceError(error);
    }
  }
}

function toCitations(
  labels: readonly string[],
  context: readonly ContextSource<RetrievedChunk>[],
): NewCitation[] {
  const byLabel = new Map(context.map((source) => [source.label, source.chunk]));
  return labels.flatMap((label, i) => {
    const chunk = byLabel.get(label);
    if (!chunk) return [];
    return [
      {
        ordinal: i + 1,
        documentId: chunk.documentId,
        versionId: chunk.versionId,
        page: chunk.page,
        snippet: snippetOf(chunk.content),
      },
    ];
  });
}

type Outcome =
  | { kind: 'abstained'; reason: AbstainReason }
  | { kind: 'answered'; answer: string; citations: NewCitation[] };

async function store(
  userId: string,
  question: string,
  searchQuery: string | null,
  outcome: Outcome,
  stats: Stats,
): Promise<ChatTurn> {
  const answered = outcome.kind === 'answered';
  let turnId: string;
  try {
    turnId = await chatRepo.insertTurn(
      userId,
      {
        question,
        searchQuery,
        answer: answered ? outcome.answer : abstainMessage(outcome.reason),
        outcome: answered ? 'answered' : 'abstained',
      },
      answered ? outcome.citations : [],
    );
  } catch (error) {
    if (pgErrorCode(error) === FOREIGN_KEY_VIOLATION) throw sourcesChanged();
    throw error;
  }
  stats.turnId = turnId;
  // A cited document deleted right after the insert takes this turn with it (R6).
  const row = await chatRepo.findTurn(userId, turnId);
  if (!row) throw sourcesChanged();
  return toChatTurn(row);
}

async function answerQuestion(
  userId: string,
  question: string,
  { embedder, llm, settings }: ChatDeps,
  stats: Stats,
): Promise<ChatTurn> {
  const [ready, history] = await Promise.all([
    retrievalRepo.hasReadyDocument(userId),
    settings.historyTurns > 0
      ? chatRepo.recentForRewrite(userId, settings.historyTurns)
      : Promise.resolve([]),
  ]);
  const noDocuments = documentsGate(ready);
  if (noDocuments) {
    stats.abstainReason = noDocuments;
    return store(userId, question, null, { kind: 'abstained', reason: noDocuments }, stats);
  }

  const rewrite = await timed(stats, 'rewriteMs', () =>
    rewriteQuestion({
      llm,
      model: settings.rewriteModel,
      question,
      history,
      onUsage: countUsage(stats),
    }),
  );
  stats.rewrite = rewrite.state;
  const queryVector = await timed(stats, 'embedMs', () => embedder.embedQuery(rewrite.query));
  const candidates = await timed(stats, 'retrieveMs', () =>
    retrievalRepo.searchActiveChunks(userId, queryVector, rewrite.query, settings),
  );
  const score = topScore(candidates);
  stats.candidates = candidates.length;
  if (score !== null) stats.topScore = Math.round(score * 1000) / 1000;

  const abstain = (reason: AbstainReason): Promise<ChatTurn> => {
    stats.abstainReason = reason;
    return store(userId, question, rewrite.searchedFor, { kind: 'abstained', reason }, stats);
  };
  const lowScore = scoreGate(score, settings.minScore);
  if (lowScore) return abstain(lowScore);

  const context = buildContext(candidates, {
    topK: settings.topK,
    tokenBudget: settings.contextTokens,
  });
  stats.contextChunks = context.length;
  if (context.length === 0) return abstain('no_valid_citation');

  const prompt = answerPrompt({
    sources: context.map(({ label, chunk }) => ({
      label,
      title: chunk.title,
      page: chunk.page,
      content: chunk.content,
    })),
    question,
    searchQuery: rewrite.searchedFor,
  });
  const output = await timed(stats, 'answerMs', () =>
    generateAnswer(llm, settings.answerModel, prompt, stats),
  );
  const checked = checkCitations(
    output,
    context.map((source) => source.label),
  );
  if (checked.outcome === 'abstained') return abstain(checked.reason);

  return store(
    userId,
    question,
    rewrite.searchedFor,
    {
      kind: 'answered',
      answer: checked.text,
      citations: toCitations(checked.citedLabels, context),
    },
    stats,
  );
}

export async function ask(userId: string, question: string, deps: ChatDeps): Promise<ChatTurn> {
  const started = performance.now();
  const stats: Stats = { userId, rewrite: 'none', promptTokens: 0, completionTokens: 0 };
  try {
    const turn = await answerQuestion(userId, question, deps, stats);
    stats.outcome = turn.outcome;
    return turn;
  } catch (error) {
    stats.outcome = error instanceof AppError ? error.code : 'ERROR';
    throw error;
  } finally {
    logger.info('chat question', { ...stats, durationMs: Math.round(performance.now() - started) });
  }
}

export async function listHistory(userId: string): Promise<ChatTurn[]> {
  return (await chatRepo.listTurns(userId, HISTORY_PAGE)).map(toChatTurn);
}

export async function clearHistory(userId: string): Promise<void> {
  await chatRepo.deleteAll(userId);
}
