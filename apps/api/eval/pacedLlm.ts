import type { ChatRequest, LlmProvider } from '../src/providers/llm/index';
import type { z } from 'zod';

const WINDOW_MS = 60_000;

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

// Keeps the tokens sent in any 60 s window under the provider's per-minute quota (Groq free tier).
export function pacedLlm(llm: LlmProvider, tokensPerMinute: number): LlmProvider {
  const spent: { at: number; tokens: number }[] = [];

  async function reserve(request: ChatRequest): Promise<ChatRequest> {
    const estimate =
      Math.ceil((request.system.length + request.user.length) / 4) + request.maxOutputTokens;
    for (;;) {
      const now = Date.now();
      while (spent[0] && now - spent[0].at > WINDOW_MS) spent.shift();
      const used = spent.reduce((sum, entry) => sum + entry.tokens, 0);
      if (spent.length === 0 || used + estimate <= tokensPerMinute) break;
      await sleep((spent[0]?.at ?? now) + WINDOW_MS - now + 50);
    }
    const entry = { at: Date.now(), tokens: estimate };
    spent.push(entry);
    return {
      ...request,
      onUsage: (usage) => {
        entry.tokens = usage.promptTokens + usage.completionTokens;
        request.onUsage?.(usage);
      },
    };
  }

  return {
    async chatJson<T>(request: ChatRequest & { schema: z.ZodType<T> }): Promise<T> {
      return llm.chatJson({ ...(await reserve(request)), schema: request.schema });
    },
    async chatText(request: ChatRequest): Promise<string> {
      return llm.chatText(await reserve(request));
    },
  };
}
