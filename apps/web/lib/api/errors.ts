import type { ErrorCode } from '@chat/shared';

export const CLIENT_ERROR_CODES = ['NETWORK_ERROR', 'BAD_RESPONSE'] as const;
export type ClientErrorCode = (typeof CLIENT_ERROR_CODES)[number];
export type AppErrorCode = ErrorCode | ClientErrorCode;

export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: AppErrorCode,
    message: string,
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

export function toApiError(error: unknown): ApiError {
  return error instanceof ApiError ? error : new ApiError(0, 'BAD_RESPONSE', 'Unexpected error');
}

type Handler = () => void;
let unauthenticatedHandler: Handler | null = null;

export function setUnauthenticatedHandler(handler: Handler | null): void {
  unauthenticatedHandler = handler;
}

export function notifyUnauthenticated(): void {
  unauthenticatedHandler?.();
}
