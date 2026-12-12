import type { z } from 'zod';
import type { ChatRequest, LlmProvider } from './index';
import { parseJsonOutput } from './parseJsonOutput';

export type FakeReply = string | Error;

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

  private reply({ model, system, user, maxOutputTokens }: ChatRequest): Promise<string> {
    this.calls.push({ model, system, user, maxOutputTokens });
    const next = this.script.shift();
    if (next === undefined) return Promise.reject(new Error('FakeLlm script is exhausted'));
    return next instanceof Error ? Promise.reject(next) : Promise.resolve(next);
  }
}
