import type { AbstainReason } from './abstain';

export function topScore(candidates: readonly { similarity: number }[]): number | null {
  if (candidates.length === 0) return null;
  return Math.max(...candidates.map((candidate) => candidate.similarity));
}

export function documentsGate(hasReadyDocument: boolean): AbstainReason | null {
  return hasReadyDocument ? null : 'no_documents';
}

// The top cosine similarity, never the RRF score: RRF only orders results (06 Q6).
export function scoreGate(score: number | null, minScore: number): AbstainReason | null {
  return score !== null && score >= minScore ? null : 'low_score';
}
