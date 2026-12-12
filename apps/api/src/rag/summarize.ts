import { LlmBusyError, LlmInvalidOutputError, LlmUnavailableError } from '../providers/llm/errors';
import type { LlmProvider } from '../providers/llm/index';
import { summaryPrompt } from './prompts';
import { SummaryOutput } from './summaryOutput';

const MAX_ATTEMPTS = 3;
const MAX_INVALID_OUTPUTS = 2;
const MAX_WAIT_SEC = 20;
const TOTAL_WAIT_SEC = 45;
const UNAVAILABLE_WAIT_SEC = 5;
const MAX_OUTPUT_TOKENS = 1500;

type SummaryChunk = { content: string; tokenCount: number };

function tokensOf(chunks: SummaryChunk[]): number {
  return chunks.reduce((sum, chunk) => sum + chunk.tokenCount, 0);
}

function evenlySpaced<C>(chunks: C[], count: number): C[] {
  return Array.from(
    { length: count },
    (_, i) => chunks[Math.floor((i * chunks.length) / count)],
  ).filter((chunk): chunk is C => chunk !== undefined);
}

export function selectSummaryInput<C extends SummaryChunk>(chunks: C[], budget: number): C[] {
  if (tokensOf(chunks) <= budget) return chunks;
  for (let count = chunks.length - 1; count >= 1; count--) {
    const picked = evenlySpaced(chunks, count);
    if (tokensOf(picked) <= budget) return picked;
  }
  return [];
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function waitSecFor(error: unknown): number | null {
  if (error instanceof LlmBusyError) return error.retryAfterSec;
  if (error instanceof LlmUnavailableError) return UNAVAILABLE_WAIT_SEC;
  return null;
}

export async function summarize({
  llm,
  model,
  title,
  chunks,
  inputTokens,
}: {
  llm: LlmProvider;
  model: string;
  title: string;
  chunks: SummaryChunk[];
  inputTokens: number;
}): Promise<SummaryOutput | null> {
  const picked = selectSummaryInput(chunks, inputTokens);
  if (picked.length === 0) return null;
  const prompt = summaryPrompt({ title, text: picked.map((chunk) => chunk.content).join('\n\n') });

  let invalidOutputs = 0;
  let waitedSec = 0;
  for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
    try {
      return await llm.chatJson({
        model,
        ...prompt,
        schema: SummaryOutput,
        maxOutputTokens: MAX_OUTPUT_TOKENS,
      });
    } catch (error) {
      if (error instanceof LlmInvalidOutputError) {
        invalidOutputs++;
        if (invalidOutputs >= MAX_INVALID_OUTPUTS) return null;
        continue;
      }
      const waitSec = waitSecFor(error);
      if (waitSec === null) throw error;
      if (attempt === MAX_ATTEMPTS) return null;
      const wait = Math.min(waitSec, MAX_WAIT_SEC, TOTAL_WAIT_SEC - waitedSec);
      await sleep(wait * 1000);
      waitedSec += wait;
    }
  }
  return null;
}
