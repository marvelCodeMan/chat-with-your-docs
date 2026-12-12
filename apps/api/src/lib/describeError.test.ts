import { describe, expect, it } from 'vitest';
import { describeError } from './describeError';

describe('describeError', () => {
  it('keeps the class and stack frames but drops the message', () => {
    const described = describeError(new Error('row value alice@example.com'));
    expect(described.errorClass).toBe('Error');
    expect(described.stack).toContain('at ');
    expect(JSON.stringify(described)).not.toContain('alice@example.com');
  });

  it('reports a string error code as the SQL state', () => {
    const error = Object.assign(new Error('duplicate key'), { code: '23505' });
    expect(describeError(error).sqlState).toBe('23505');
  });

  it('handles a thrown non-error value', () => {
    expect(describeError('oops')).toEqual({ errorClass: 'string' });
  });
});
