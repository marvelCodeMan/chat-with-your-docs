import { describe, expect, it } from 'vitest';
import { z, ZodError } from 'zod';
import { shapeResponse } from './shapeResponse';

const Item = z.object({ id: z.string(), count: z.number() });

describe('shapeResponse', () => {
  it('returns the parsed value when it matches the schema', () => {
    expect(shapeResponse(Item, { id: 'a', count: 1, extra: true }, 'item')).toEqual({
      id: 'a',
      count: 1,
    });
  });

  it('throws a plain Error, not a ZodError, when it does not match', () => {
    let thrown: unknown;
    try {
      shapeResponse(Item, { id: 'a', count: 'one' }, 'item');
    } catch (error) {
      thrown = error;
    }
    expect(thrown).toBeInstanceOf(Error);
    expect(thrown).not.toBeInstanceOf(ZodError);
    expect((thrown as Error).message).toBe('item row does not match its response schema');
  });
});
