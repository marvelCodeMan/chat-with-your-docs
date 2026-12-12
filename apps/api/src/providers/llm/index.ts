import type { z } from 'zod';

export type LlmUsage = { promptTokens: number; completionTokens: number };

export type ChatRequest = {
  model: string;
  system: string;
  user: string;
  maxOutputTokens: number;
  onUsage?: (usage: LlmUsage) => void;
};

export interface LlmProvider {
  chatJson<T>(request: ChatRequest & { schema: z.ZodType<T> }): Promise<T>;
  chatText(request: ChatRequest): Promise<string>;
}
