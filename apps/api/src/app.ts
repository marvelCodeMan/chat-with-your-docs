import cookieParser from 'cookie-parser';
import express, { Router, type Express } from 'express';
import helmet from 'helmet';
import type { Config } from './config';
import { errorHandler } from './middleware/errorHandler';
import { notFound } from './middleware/notFound';
import { requestId } from './middleware/requestId';
import { requestLog } from './middleware/requestLog';
import { healthRouter } from './routes/health';

export type AppDeps = {
  config: Config;
  mountExtra?: (api: Router) => void;
};

export function createApp({ mountExtra }: AppDeps): Express {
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
  mountExtra?.(api);
  app.use('/api', api);

  app.use(notFound);
  app.use(errorHandler);
  return app;
}
