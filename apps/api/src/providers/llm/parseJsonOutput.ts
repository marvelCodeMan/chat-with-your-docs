import type { z } from 'zod';
import { LlmInvalidOutputError } from './errors';

export function parseJsonOutput<T>(raw: string, schema: z.ZodType<T>): T {
  let value: unknown;
  try {
    value = JSON.parse(raw);
  } catch {
    throw new LlmInvalidOutputError();
  }
  const result = schema.safeParse(value);
  if (!result.success) throw new LlmInvalidOutputError();
  return result.data;
}
