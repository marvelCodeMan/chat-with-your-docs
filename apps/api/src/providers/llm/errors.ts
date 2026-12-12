export class LlmBusyError extends Error {
  constructor(readonly retryAfterSec: number) {
    super('LLM provider is rate limiting or overloaded');
    this.name = 'LlmBusyError';
  }
}

export class LlmUnavailableError extends Error {
  constructor() {
    super('LLM provider is unreachable or failed');
    this.name = 'LlmUnavailableError';
  }
}

export class LlmInvalidOutputError extends Error {
  constructor() {
    super('LLM output is not valid JSON for the expected schema');
    this.name = 'LlmInvalidOutputError';
  }
}

export function isLlmError(
  error: unknown,
): error is LlmBusyError | LlmUnavailableError | LlmInvalidOutputError {
  return (
    error instanceof LlmBusyError ||
    error instanceof LlmUnavailableError ||
    error instanceof LlmInvalidOutputError
  );
}
