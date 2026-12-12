import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { LlmInvalidOutputError } from './errors';
import { parseJsonOutput } from './parseJsonOutput';

const Schema = z.object({ answer: z.string() });

describe('parseJsonOutput', () => {
  it('returns the schema-validated value', () => {
    expect(parseJsonOutput('{"answer":"yes"}', Schema)).toEqual({ answer: 'yes' });
  });

  it('throws LlmInvalidOutputError for non-JSON', () => {
    expect(() => parseJsonOutput('Sure! Here is the JSON', Schema)).toThrow(LlmInvalidOutputError);
  });

  it('throws LlmInvalidOutputError when the schema does not match', () => {
    expect(() => parseJsonOutput('{"answer":42}', Schema)).toThrow(LlmInvalidOutputError);
  });

  it('never puts the model output in the error message', () => {
    try {
      parseJsonOutput('{"answer":"TOPSECRET", "x": }', Schema);
      expect.unreachable();
    } catch (error) {
      expect(String(error)).not.toContain('TOPSECRET');
    }
  });
});
