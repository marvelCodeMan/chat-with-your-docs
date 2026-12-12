import type { AppErrorCode } from './errors';

const GENERIC = 'Something went wrong. Please try again.';

const MESSAGES: Partial<Record<AppErrorCode, string>> = {
  NETWORK_ERROR: "Can't reach the server. Check your connection and try again.",
  BAD_RESPONSE: GENERIC,
  INTERNAL: GENERIC,
  NOT_FOUND: 'This item no longer exists.',
  VALIDATION_ERROR: 'Please check the highlighted fields.',
  RATE_LIMITED: 'Too many requests. Try again in a minute.',
  UNAUTHENTICATED: 'Your session has ended. Please log in again.',
  INVALID_CREDENTIALS: 'Invalid email or password',
  EMAIL_TAKEN: 'An account with this email already exists',
  FILE_REQUIRED: 'Choose a file to upload.',
  EMPTY_FILE: 'This file is empty.',
  FILE_TOO_LARGE: 'This file is larger than the upload limit.',
  UNSUPPORTED_FILE_TYPE:
    'Only PDF, TXT and Markdown files are supported. Text files must be UTF-8.',
  DOCUMENT_LIMIT_REACHED: "You've reached the document limit. Delete one to upload another.",
  VERSION_IN_PROGRESS: 'A new version of this document is still processing.',
  LLM_BUSY: 'The AI service is busy right now. Try again in a minute.',
  LLM_UNAVAILABLE: "The AI service isn't responding. Try again shortly.",
  SOURCES_CHANGED: 'Your documents changed while answering. Ask again.',
};

export function messageFor(code: AppErrorCode): string {
  return MESSAGES[code] ?? GENERIC;
}
