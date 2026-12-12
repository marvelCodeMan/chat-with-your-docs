import type { RequestHandler } from 'express';
import { AppError } from '../lib/appError';

export const notFound: RequestHandler = (_req, _res, next) => {
  next(new AppError(404, 'NOT_FOUND', 'Not found'));
};
