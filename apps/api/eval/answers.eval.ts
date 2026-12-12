import type { ChatTurn } from '@chat/shared';
import { it } from 'vitest';
import { config } from '../src/config';
import { AppError } from '../src/lib/appError';
import { loadTransformersEmbedder } from '../src/providers/embedding/transformers';
import { createOpenAiCompatibleLlm } from '../src/providers/llm/openaiCompatible';
import { ask, clearHistory, type ChatDeps } from '../src/services/chatService';
import { ingestEvalSet } from './ingestEvalSet';
import { pacedLlm } from './pacedLlm';
import { loadQuestions, writeResult } from './questions';
import { answerMetrics, score } from './scoring';

const TOKENS_PER_MINUTE = 6_000;
const MAX_ATTEMPTS = 5;
const MAX_WAIT_SEC = 90;

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function askPatiently(userId: string, question: string, deps: ChatDeps): Promise<ChatTurn> {
  for (let attempt = 1; ; attempt++) {
    try {
      return await ask(userId, question, deps);
    } catch (error) {
      const retryable = error instanceof AppError && error.status === 503;
      if (!retryable || attempt === MAX_ATTEMPTS) throw error;
      await sleep(Math.min(error.retryAfterSec ?? 10, MAX_WAIT_SEC) * 1000);
    }
  }
}

it('answer evaluation: real LLM', async () => {
  if (!config.llm.apiKey) throw new Error('Set LLM_API_KEY in .env to run eval:answers.');
  const embedder = await loadTransformersEmbedder({ cacheDir: config.embedding.cacheDir });
  const { userId } = await ingestEvalSet(embedder);
  const llm = pacedLlm(
    createOpenAiCompatibleLlm({
      apiKey: config.llm.apiKey,
      baseUrl: config.llm.baseUrl,
      timeoutMs: config.llm.timeoutMs,
      reasoningEffort: config.llm.reasoningEffort,
    }),
    TOKENS_PER_MINUTE,
  );
  const deps: ChatDeps = {
    embedder,
    llm,
    settings: {
      ...config.rag,
      answerModel: config.llm.answerModel,
      rewriteModel: config.llm.summaryModel,
    },
  };

  const rows = [];
  for (const question of loadQuestions()) {
    if (!question.followUpOf) await clearHistory(userId);
    const turn = await askPatiently(userId, question.question, deps);
    const verdict = score(question, turn);
    rows.push({
      id: question.id,
      answerable: question.answerable,
      verdict,
      searchedFor: turn.searchedFor,
      answer: turn.answer,
      citations: turn.citations.map((c) => ({
        doc: c.documentTitle,
        page: c.page,
        versionNo: c.versionNo,
      })),
    });
    console.log(`${question.id}: ${verdict}`);
  }

  const metrics = answerMetrics(rows);
  const file = writeResult('answers', {
    settings: config.rag,
    answerModel: config.llm.answerModel,
    rewriteModel: config.llm.summaryModel,
    metrics,
    questions: rows,
  });
  console.log(
    `answer precision ${metrics.answerPrecision} (≥ 0.95) · unanswerable abstain rate ${metrics.unanswerableAbstainRate} (≥ 0.90) · answer recall ${metrics.answerRecall} (≥ 0.75)`,
  );
  console.log(`written to ${file}`);
});
