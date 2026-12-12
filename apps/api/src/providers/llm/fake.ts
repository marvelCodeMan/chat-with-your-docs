import type { z } from 'zod';
import type { ChatRequest, LlmProvider } from './index';
import { parseJsonOutput } from './parseJsonOutput';

export type FakeReply = string | Error;

function wordCount(text: string): number {
  return text.split(/\s+/).filter(Boolean).length;
}

export class FakeLlm implements LlmProvider {
  readonly calls: ChatRequest[] = [];
  private readonly script: FakeReply[];

  constructor(script: FakeReply[] = []) {
    this.script = [...script];
  }

  async chatJson<T>(request: ChatRequest & { schema: z.ZodType<T> }): Promise<T> {
    return parseJsonOutput(await this.reply(request), request.schema);
  }

  chatText(request: ChatRequest): Promise<string> {
    return this.reply(request);
  }

  private reply({ model, system, user, maxOutputTokens, onUsage }: ChatRequest): Promise<string> {
    this.calls.push({ model, system, user, maxOutputTokens });
    const next = this.script.shift();
    if (next === undefined) return Promise.reject(new Error('FakeLlm script is exhausted'));
    if (next instanceof Error) return Promise.reject(next);
    onUsage?.({
      promptTokens: wordCount(system) + wordCount(user),
      completionTokens: wordCount(next),
    });
    return Promise.resolve(next);
  }
}
