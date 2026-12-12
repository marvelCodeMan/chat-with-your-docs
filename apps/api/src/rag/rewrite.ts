import { isLlmError } from '../providers/llm/errors';
import type { LlmProvider, LlmUsage } from '../providers/llm/index';
import { REWRITE_MAX_CHARS, rewritePrompt, type HistoryTurn } from './prompts';

// gpt-oss spends output tokens on reasoning before the one-line query.
const MAX_OUTPUT_TOKENS = 600;

export type RewriteState = 'none' | 'used' | 'failed';

export type Rewrite = {
  query: string;
  searchedFor: string | null;
  state: RewriteState;
};

function cleanQuery(raw: string): string {
  const line = raw.replace(/\s+/g, ' ').trim();
  const quoted = /^(["'“‘])(.*)(["'”’])$/.exec(line);
  return (quoted?.[2] ?? line).trim();
}

export async function rewriteQuestion({
  llm,
  model,
  question,
  history,
  onUsage,
}: {
  llm: LlmProvider;
  model: string;
  question: string;
  history: readonly HistoryTurn[];
  onUsage?: (usage: LlmUsage) => void;
}): Promise<Rewrite> {
  const original = (state: RewriteState): Rewrite => ({
    query: question,
    searchedFor: null,
    state,
  });
  if (history.length === 0) return original('none');

  let raw: string;
  try {
    raw = await llm.chatText({
      model,
      ...rewritePrompt({ history, question }),
      maxOutputTokens: MAX_OUTPUT_TOKENS,
      ...(onUsage ? { onUsage } : {}),
    });
  } catch (error) {
    if (isLlmError(error)) return original('failed');
    throw error;
  }

  const query = cleanQuery(raw);
  if (query.length === 0 || query.length > REWRITE_MAX_CHARS) return original('failed');
  const unchanged = query.toLowerCase() === question.trim().toLowerCase();
  return { query, searchedFor: unchanged ? null : query, state: 'used' };
}
