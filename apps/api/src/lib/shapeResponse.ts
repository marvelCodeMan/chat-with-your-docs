import type { z } from 'zod';

export function shapeResponse<S extends z.ZodType>(
  schema: S,
  value: unknown,
  name: string,
): z.output<S> {
  const result = schema.safeParse(value);
  // Not a ZodError: a row that breaks the API contract is a server bug (500), not a bad request (400).
  if (!result.success) throw new Error(`${name} row does not match its response schema`);
  return result.data;
}
