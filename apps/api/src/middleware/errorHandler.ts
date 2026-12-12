import type { ErrorResponse } from '@chat/shared';
import type { ErrorRequestHandler } from 'express';
import { ZodError } from 'zod';
import { AppError } from '../lib/appError';
import { describeError } from '../lib/describeError';
import { logger } from '../lib/logger';

type Mapped = { status: number; body: ErrorResponse };

function bodyParserErrorType(error: unknown): string | null {
  const type = (error as { type?: unknown } | null)?.type;
  return typeof type === 'string' ? type : null;
}

function toResponse(error: unknown): Mapped {
  if (error instanceof AppError) {
    return { status: error.status, body: { error: { code: error.code, message: error.message } } };
  }
  if (error instanceof ZodError) {
    const fields = [...new Set(error.issues.map((issue) => issue.path.join('.') || '(body)'))];
    return {
      status: 400,
      body: {
        error: { code: 'VALIDATION_ERROR', message: `Invalid fields: ${fields.join(', ')}` },
      },
    };
  }
  const parserError = bodyParserErrorType(error);
  if (parserError === 'entity.parse.failed') {
    return {
      status: 400,
      body: { error: { code: 'INVALID_JSON', message: 'Malformed JSON body' } },
    };
  }
  if (parserError === 'entity.too.large') {
    return {
      status: 413,
      body: { error: { code: 'PAYLOAD_TOO_LARGE', message: 'Request body is too large' } },
    };
  }
  return { status: 500, body: { error: { code: 'INTERNAL', message: 'Something went wrong' } } };
}

export const errorHandler: ErrorRequestHandler = (error, _req, res, next) => {
  if (res.headersSent) {
    next(error);
    return;
  }
  const { status, body } = toResponse(error);
  if (error instanceof AppError && error.retryAfterSec !== null) {
    res.setHeader('Retry-After', String(error.retryAfterSec));
  }
  if (status >= 500) {
    logger.error('unhandled error', { requestId: res.locals.requestId, ...describeError(error) });
  }
  res.status(status).json(body);
};
