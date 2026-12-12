import type { LogFields } from './logger';

export function describeError(
  error: unknown,
): Pick<LogFields, 'errorClass' | 'sqlState' | 'stack'> {
  if (!(error instanceof Error)) return { errorClass: typeof error };
  const code = (error as { code?: unknown }).code;
  return {
    errorClass: error.name,
    ...(typeof code === 'string' ? { sqlState: code } : {}),
    ...(error.stack ? { stack: stackFrames(error.stack) } : {}),
  };
}

// The first stack line repeats the message, which can carry row values; keep only the frames.
function stackFrames(stack: string): string {
  return stack
    .split('\n')
    .filter((line) => line.trimStart().startsWith('at '))
    .join('\n');
}
