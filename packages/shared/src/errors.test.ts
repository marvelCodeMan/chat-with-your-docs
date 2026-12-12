import { describe, expect, it } from 'vitest';
import { ErrorResponse } from './errors';

describe('ErrorResponse', () => {
  it('accepts a known code with a message', () => {
    const body = { error: { code: 'NOT_FOUND', message: 'Not found' } };
    expect(ErrorResponse.parse(body)).toEqual(body);
  });

  it('rejects a code outside ERROR_CODES', () => {
    expect(ErrorResponse.safeParse({ error: { code: 'TEAPOT', message: 'x' } }).success).toBe(
      false,
    );
  });
});
