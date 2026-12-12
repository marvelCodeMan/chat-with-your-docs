export type ContextSource<C> = { label: string; chunk: C };

// Greedy in fused order: a chunk that would overflow the budget is skipped, so one oversized
// table row (05 I10) cannot crowd out every smaller source after it.
export function buildContext<C extends { tokenCount: number }>(
  candidates: readonly C[],
  { topK, tokenBudget }: { topK: number; tokenBudget: number },
): ContextSource<C>[] {
  const picked: C[] = [];
  let used = 0;
  for (const chunk of candidates) {
    if (picked.length === topK) break;
    if (used + chunk.tokenCount > tokenBudget) continue;
    picked.push(chunk);
    used += chunk.tokenCount;
  }
  return picked.map((chunk, i) => ({ label: `S${i + 1}`, chunk }));
}
