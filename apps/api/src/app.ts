import cookieParser from 'cookie-parser';
import express, { Router, type Express } from 'express';
import helmet from 'helmet';
import type { Config } from './config';
import type { IngestionQueue } from './ingestion/queue';
import { errorHandler } from './middleware/errorHandler';
import { notFound } from './middleware/notFound';
import { requestId } from './middleware/requestId';
import { requestLog } from './middleware/requestLog';
import type { EmbeddingProvider } from './providers/embedding/index';
import type { LlmProvider } from './providers/llm/index';
import { authRouter } from './routes/auth';
import { chatRouter } from './routes/chat';
import { documentsRouter } from './routes/documents';
import { healthRouter } from './routes/health';

export type AppDeps = {
  config: Config;
  providers: { embedder: EmbeddingProvider; llm: LlmProvider };
  ingestion: IngestionQueue;
  mountExtra?: (api: Router) => void;
};

export function createApp({ config, providers, ingestion, mountExtra }: AppDeps): Express {
  const app = express();
  // Next.js rewrites are the single proxy hop, so req.ip is the browser's address.
  app.set('trust proxy', 1);

  app.use(requestId);
  app.use(requestLog);
  app.use(helmet());
  app.use(express.json({ limit: '100kb' }));
  app.use(cookieParser());

  const api = Router();
  api.use('/health', healthRouter());
  api.use('/auth', authRouter(config));
  api.use('/documents', documentsRouter(config, ingestion));
  api.use('/chat', chatRouter(config, providers));
  mountExtra?.(api);
  app.use('/api', api);

  app.use(notFound);
  app.use(errorHandler);
  return app;
}
