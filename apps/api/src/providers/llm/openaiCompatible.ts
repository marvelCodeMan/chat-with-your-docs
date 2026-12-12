import OpenAI, { APIConnectionError, APIError, type ClientOptions } from 'openai';
import type { z } from 'zod';
import { LlmBusyError, LlmInvalidOutputError, LlmUnavailableError } from './errors';
import type { ChatRequest, LlmProvider } from './index';
import { parseJsonOutput } from './parseJsonOutput';

const BUSY_STATUSES = new Set([429, 503]);
const DEFAULT_RETRY_AFTER_SEC = 20;
const JSON_GENERATION_FAILED = 'json_validate_failed';

type Options = {
  apiKey: string;
  baseUrl: string;
  timeoutMs: number;
  reasoningEffort: 'low' | 'medium' | 'high' | null;
  fetch?: ClientOptions['fetch'];
};

function retryAfterSec(headers: Headers | undefined): number {
  const seconds = Number(headers?.get('retry-after'));
  return Number.isFinite(seconds) && seconds > 0 ? Math.ceil(seconds) : DEFAULT_RETRY_AFTER_SEC;
}

function toLlmError(error: unknown): unknown {
  if (error instanceof APIConnectionError) return new LlmUnavailableError();
  if (!(error instanceof APIError)) return error;
  if (error.status !== undefined && BUSY_STATUSES.has(error.status)) {
    return new LlmBusyError(retryAfterSec(error.headers));
  }
  if (error.code === JSON_GENERATION_FAILED) return new LlmInvalidOutputError();
  return new LlmUnavailableError();
}

export function createOpenAiCompatibleLlm(options: Options): LlmProvider {
  const client = new OpenAI({
    apiKey: options.apiKey,
    baseURL: options.baseUrl,
    timeout: options.timeoutMs,
    maxRetries: 0,
    ...(options.fetch ? { fetch: options.fetch } : {}),
  });

  async function complete(request: ChatRequest, json: boolean): Promise<string | null> {
    try {
      const response = await client.chat.completions.create({
        model: request.model,
        max_completion_tokens: request.maxOutputTokens,
        messages: [
          { role: 'system', content: request.system },
          { role: 'user', content: request.user },
        ],
        ...(json ? { response_format: { type: 'json_object' as const } } : {}),
        ...(options.reasoningEffort ? { reasoning_effort: options.reasoningEffort } : {}),
      });
      if (response.usage) {
        request.onUsage?.({
          promptTokens: response.usage.prompt_tokens,
          completionTokens: response.usage.completion_tokens,
        });
      }
      return response.choices[0]?.message.content ?? null;
    } catch (error) {
      throw toLlmError(error);
    }
  }

  return {
    async chatJson<T>(request: ChatRequest & { schema: z.ZodType<T> }): Promise<T> {
      const content = await complete(request, true);
      if (content === null) throw new LlmInvalidOutputError();
      return parseJsonOutput(content, request.schema);
    },
    async chatText(request: ChatRequest): Promise<string> {
      return (await complete(request, false)) ?? '';
    },
  };
}
