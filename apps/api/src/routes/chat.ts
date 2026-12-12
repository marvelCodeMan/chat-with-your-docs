import { AskBody, type ChatHistoryResponse, type TurnResponse } from '@chat/shared';
import { Router } from 'express';
import type { Config } from '../config';
import { chatRateLimit } from '../middleware/rateLimits';
import { currentUser, requireAuth } from '../middleware/requireAuth';
import type { EmbeddingProvider } from '../providers/embedding/index';
import type { LlmProvider } from '../providers/llm/index';
import { ask, clearHistory, listHistory, type ChatDeps } from '../services/chatService';

export function chatRouter(
  config: Config,
  providers: { embedder: EmbeddingProvider; llm: LlmProvider },
): Router {
  const router = Router();
  const authenticated = requireAuth(config);
  const limit = chatRateLimit(config);
  const deps: ChatDeps = {
    ...providers,
    settings: {
      ...config.rag,
      answerModel: config.llm.answerModel,
      rewriteModel: config.llm.summaryModel,
    },
  };

  router.post('/', authenticated, limit, async (req, res) => {
    const { question } = AskBody.parse(req.body);
    const turn = await ask(currentUser(req).id, question, deps);
    res.json({ turn } satisfies TurnResponse);
  });

  router.get('/', authenticated, async (req, res) => {
    const turns = await listHistory(currentUser(req).id);
    res.json({ turns } satisfies ChatHistoryResponse);
  });

  router.delete('/', authenticated, async (req, res) => {
    await clearHistory(currentUser(req).id);
    res.status(204).end();
  });

  return router;
}
