import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { LlmBusyError, LlmInvalidOutputError, LlmUnavailableError } from '../providers/llm/errors';
import { FakeLlm, type FakeReply } from '../providers/llm/fake';
import { selectSummaryInput, summarize } from './summarize';

const VALID = JSON.stringify({
  summary: 'A quarterly report.',
  suggestedQuestions: ['What was Q3 revenue?', 'How fast did revenue grow?'],
});

function chunks(tokenCounts: number[]): { content: string; tokenCount: number }[] {
  return tokenCounts.map((tokenCount, i) => ({ content: `chunk-${i}`, tokenCount }));
}

describe('selectSummaryInput', () => {
  it('keeps every chunk in order when they fit the budget', () => {
    const input = chunks([100, 100, 100]);

    expect(selectSummaryInput(input, 4000)).toEqual(input);
  });

  it('spreads a long document across the budget, starting with chunk 0', () => {
    const input = chunks(Array.from({ length: 100 }, () => 300));
    const picked = selectSummaryInput(input, 4000);
    const ordinals = picked.map((chunk) => Number(chunk.content.split('-')[1]));

    expect(ordinals[0]).toBe(0);
    expect(ordinals).toEqual([...ordinals].sort((a, b) => a - b));
    expect(new Set(ordinals).size).toBe(ordinals.length);
    expect(ordinals.at(-1)).toBeGreaterThan(80);
    expect(picked.reduce((sum, chunk) => sum + chunk.tokenCount, 0)).toBeLessThanOrEqual(4000);
    expect(picked.length).toBe(13);
  });

  it('returns nothing when even the first chunk exceeds the budget', () => {
    expect(selectSummaryInput(chunks([600, 10]), 500)).toEqual([]);
  });
});

describe('summarize', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  async function run(script: FakeReply[]): Promise<{
    result: Awaited<ReturnType<typeof summarize>>;
    llm: FakeLlm;
    waitedMs: number;
  }> {
    const llm = new FakeLlm(script);
    const start = Date.now();
    const pending = summarize({
      llm,
      model: 'summary-model',
      title: 'report.pdf',
      chunks: chunks([100, 100]),
      inputTokens: 4000,
    });
    await vi.runAllTimersAsync();
    const result = await pending;
    return { result, llm, waitedMs: Date.now() - start };
  }

  it('returns the parsed summary on the first success', async () => {
    const { result, llm, waitedMs } = await run([VALID]);

    expect(result?.summary).toBe('A quarterly report.');
    expect(llm.calls).toHaveLength(1);
    expect(llm.calls[0]?.model).toBe('summary-model');
    expect(llm.calls[0]?.maxOutputTokens).toBe(1500);
    expect(waitedMs).toBe(0);
  });

  it('waits retry-after once when busy, then succeeds', async () => {
    const { result, llm, waitedMs } = await run([new LlmBusyError(5), VALID]);

    expect(result).not.toBeNull();
    expect(llm.calls).toHaveLength(2);
    expect(waitedMs).toBe(5000);
  });

  it('caps a long retry-after at 20 seconds', async () => {
    const { result, waitedMs } = await run([new LlmBusyError(120), VALID]);

    expect(result).not.toBeNull();
    expect(waitedMs).toBe(20_000);
  });

  it('gives up after 3 busy attempts, waiting at most 45 seconds', async () => {
    const busy = new LlmBusyError(120);
    const { result, llm, waitedMs } = await run([busy, busy, busy, VALID]);

    expect(result).toBeNull();
    expect(llm.calls).toHaveLength(3);
    expect(waitedMs).toBeLessThanOrEqual(45_000);
  });

  it('retries invalid output once, then gives up', async () => {
    const { result, llm } = await run(['not json', '{"summary":""}', VALID]);

    expect(result).toBeNull();
    expect(llm.calls).toHaveLength(2);
  });

  it('retries an unavailable LLM as busy, with a 5 second wait', async () => {
    const { result, llm, waitedMs } = await run([new LlmUnavailableError(), VALID]);

    expect(result).not.toBeNull();
    expect(llm.calls).toHaveLength(2);
    expect(waitedMs).toBe(5000);
  });

  it('lets an unexpected error propagate', async () => {
    const llm = new FakeLlm([new TypeError('bug')]);
    const pending = summarize({
      llm,
      model: 'm',
      title: 't',
      chunks: chunks([10]),
      inputTokens: 4000,
    });

    await expect(pending).rejects.toThrow(TypeError);
  });

  it('skips the LLM when no chunk fits the budget', async () => {
    const llm = new FakeLlm([VALID]);
    const result = await summarize({
      llm,
      model: 'm',
      title: 't',
      chunks: chunks([900]),
      inputTokens: 500,
    });

    expect(result).toBeNull();
    expect(llm.calls).toHaveLength(0);
  });

  it('sends the selected chunks inside the document block', async () => {
    const { llm } = await run([VALID]);
    const user = llm.calls[0]?.user ?? '';

    expect(user).toContain('chunk-0');
    expect(user.indexOf('chunk-0')).toBeGreaterThan(user.indexOf('<document>'));
    expect(user.indexOf('chunk-1')).toBeLessThan(user.indexOf('</document>'));
  });

  it('treats LlmInvalidOutputError from the provider like invalid JSON', async () => {
    const { result, llm } = await run([new LlmInvalidOutputError(), new LlmInvalidOutputError()]);

    expect(result).toBeNull();
    expect(llm.calls).toHaveLength(2);
  });
});
