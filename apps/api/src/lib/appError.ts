import type { ErrorCode } from '@chat/shared';

export class AppError extends Error {
  readonly retryAfterSec: number | null;

  constructor(
    readonly status: number,
    readonly code: ErrorCode,
    message: string,
    options: { retryAfterSec?: number } = {},
  ) {
    super(message);
    this.name = 'AppError';
    this.retryAfterSec = options.retryAfterSec ?? null;
  }
}
