import type { RequestHandler } from 'express';
import { logger } from '../lib/logger';

export const requestLog: RequestHandler = (req, res, next) => {
  const started = performance.now();
  res.on('finish', () => {
    logger.info('request', {
      requestId: res.locals.requestId,
      ...(req.user ? { userId: req.user.id } : {}),
      method: req.method,
      path: req.path,
      status: res.statusCode,
      durationMs: Math.round(performance.now() - started),
    });
  });
  next();
};
