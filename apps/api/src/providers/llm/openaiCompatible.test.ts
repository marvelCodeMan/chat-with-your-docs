import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { LlmBusyError, LlmInvalidOutputError, LlmUnavailableError } from './errors';
import { createOpenAiCompatibleLlm } from './openaiCompatible';

type Captured = { url: string; body: Record<string, unknown> };

function completion(
  content: string | null,
  usage?: { prompt_tokens: number; completion_tokens: number; total_tokens: number },
): Response {
  return Response.json({
    id: 'c1',
    object: 'chat.completion',
    created: 0,
    model: 'm',
    choices: [{ index: 0, finish_reason: 'stop', message: { role: 'assistant', content } }],
    ...(usage ? { usage } : {}),
  });
}

function providerWith(
  respond: (signal: AbortSignal | null | undefined) => Response | Promise<Response>,
  options: { reasoningEffort?: 'low' | 'medium' | 'high' | null; timeoutMs?: number } = {},
) {
  const captured: Captured[] = [];
  const fetch = async (input: string | URL | Request, init?: RequestInit): Promise<Response> => {
    captured.push({
      url: String(input),
      body: JSON.parse(String(init?.body)) as Record<string, unknown>,
    });
    return respond(init?.signal);
  };
  const llm = createOpenAiCompatibleLlm({
    apiKey: 'test-key',
    baseUrl: 'https://llm.example/v1',
    timeoutMs: options.timeoutMs ?? 5_000,
    reasoningEffort: options.reasoningEffort ?? null,
    fetch,
  });
  return { llm, captured };
}

const request = { model: 'm', system: 'sys', user: 'usr', maxOutputTokens: 100 };
const Schema = z.object({ ok: z.boolean() });

function errorResponse(
  status: number,
  body: unknown,
  headers: Record<string, string> = {},
): Response {
  return Response.json(body, { status, headers });
}

describe('createOpenAiCompatibleLlm', () => {
  it('sends a JSON-mode chat completion and returns the validated value', async () => {
    const { llm, captured } = providerWith(() => completion('{"ok":true}'));

    await expect(llm.chatJson({ ...request, schema: Schema })).resolves.toEqual({ ok: true });
    expect(captured).toHaveLength(1);
    expect(captured[0]?.url).toBe('https://llm.example/v1/chat/completions');
    expect(captured[0]?.body).toMatchObject({
      model: 'm',
      max_completion_tokens: 100,
      response_format: { type: 'json_object' },
      messages: [
        { role: 'system', content: 'sys' },
        { role: 'user', content: 'usr' },
      ],
    });
    expect(captured[0]?.body).not.toHaveProperty('reasoning_effort');
  });

  it('sends reasoning_effort only when it is configured', async () => {
    const { llm, captured } = providerWith(() => completion('text'), { reasoningEffort: 'low' });

    await llm.chatText(request);

    expect(captured[0]?.body).toMatchObject({ reasoning_effort: 'low' });
    expect(captured[0]?.body).not.toHaveProperty('response_format');
  });

  it('reports token usage to onUsage when the provider returns it', async () => {
    const { llm } = providerWith(() =>
      completion('{"ok":true}', { prompt_tokens: 120, completion_tokens: 30, total_tokens: 150 }),
    );
    const usages: unknown[] = [];

    await llm.chatJson({ ...request, schema: Schema, onUsage: (usage) => usages.push(usage) });

    expect(usages).toEqual([{ promptTokens: 120, completionTokens: 30 }]);
  });

  it('does not call onUsage when the provider omits usage, and never sends it', async () => {
    const { llm, captured } = providerWith(() => completion('text'));
    const usages: unknown[] = [];

    await llm.chatText({ ...request, onUsage: (usage) => usages.push(usage) });

    expect(usages).toEqual([]);
    expect(Object.keys(captured[0]?.body ?? {})).not.toContain('onUsage');
  });

  it('returns plain text from chatText', async () => {
    const { llm } = providerWith(() => completion('a rewritten query'));

    await expect(llm.chatText(request)).resolves.toBe('a rewritten query');
  });

  it('maps 429 to LlmBusyError with retry-after, without retrying', async () => {
    const { llm, captured } = providerWith(() =>
      errorResponse(429, { error: { message: 'rate limited' } }, { 'retry-after': '7' }),
    );

    const error = await llm.chatText(request).catch((caught: unknown) => caught);

    expect(error).toBeInstanceOf(LlmBusyError);
    expect((error as LlmBusyError).retryAfterSec).toBe(7);
    expect(captured).toHaveLength(1);
  });

  it('maps 503 without retry-after to LlmBusyError with a 20 second default', async () => {
    const { llm } = providerWith(() => errorResponse(503, { error: { message: 'overloaded' } }));

    const error = await llm.chatText(request).catch((caught: unknown) => caught);

    expect(error).toBeInstanceOf(LlmBusyError);
    expect((error as LlmBusyError).retryAfterSec).toBe(20);
  });

  it('maps 500, 401 and network failures to LlmUnavailableError', async () => {
    const server = providerWith(() => errorResponse(500, { error: { message: 'boom' } }));
    const auth = providerWith(() => errorResponse(401, { error: { message: 'bad key' } }));
    const network = providerWith(() => Promise.reject(new TypeError('fetch failed')));

    await expect(server.llm.chatText(request)).rejects.toBeInstanceOf(LlmUnavailableError);
    await expect(auth.llm.chatText(request)).rejects.toBeInstanceOf(LlmUnavailableError);
    await expect(network.llm.chatText(request)).rejects.toBeInstanceOf(LlmUnavailableError);
  });

  it('maps a timeout to LlmUnavailableError', async () => {
    const { llm } = providerWith(
      (signal) =>
        new Promise<Response>((_, reject) => {
          signal?.addEventListener('abort', () =>
            reject(new DOMException('aborted', 'AbortError')),
          );
        }),
      { timeoutMs: 20 },
    );

    await expect(llm.chatText(request)).rejects.toBeInstanceOf(LlmUnavailableError);
  });

  it("maps the provider's failed JSON generation (400 json_validate_failed) to LlmInvalidOutputError", async () => {
    const { llm } = providerWith(() =>
      errorResponse(400, {
        error: { message: 'Failed to generate JSON', code: 'json_validate_failed' },
      }),
    );

    await expect(llm.chatJson({ ...request, schema: Schema })).rejects.toBeInstanceOf(
      LlmInvalidOutputError,
    );
  });

  it('maps non-JSON content and empty content to LlmInvalidOutputError', async () => {
    const prose = providerWith(() => completion('Sure, here you go'));
    const empty = providerWith(() => completion(null));

    await expect(prose.llm.chatJson({ ...request, schema: Schema })).rejects.toBeInstanceOf(
      LlmInvalidOutputError,
    );
    await expect(empty.llm.chatJson({ ...request, schema: Schema })).rejects.toBeInstanceOf(
      LlmInvalidOutputError,
    );
  });
});
