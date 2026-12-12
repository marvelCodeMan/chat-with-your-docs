import type { z } from 'zod';

export type ChatRequest = {
  model: string;
  system: string;
  user: string;
  maxOutputTokens: number;
};

export interface LlmProvider {
  chatJson<T>(request: ChatRequest & { schema: z.ZodType<T> }): Promise<T>;
  chatText(request: ChatRequest): Promise<string>;
}
