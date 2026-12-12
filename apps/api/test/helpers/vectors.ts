import { EMBEDDING_DIM } from '../../src/providers/embedding/dimension';

function normalize(values: number[]): number[] {
  const norm = Math.sqrt(values.reduce((sum, value) => sum + value * value, 0));
  return values.map((value) => value / norm);
}

export function basis(axis: number): number[] {
  return Array.from({ length: EMBEDDING_DIM }, (_, i) => (i === axis ? 1 : 0));
}

// A unit vector whose cosine similarity with basis(0) is exactly `similarity`.
export function withSimilarity(similarity: number, otherAxis = 1): number[] {
  const rest = Math.sqrt(1 - similarity * similarity);
  return Array.from({ length: EMBEDDING_DIM }, (_, i) =>
    i === 0 ? similarity : i === otherAxis ? rest : 0,
  );
}

export function seededVectors(count: number, seed: number): number[][] {
  let state = seed;
  const next = (): number => {
    state = (Math.imul(state, 1103515245) + 12345) >>> 0;
    return state / 0xffffffff - 0.5;
  };
  return Array.from({ length: count }, () =>
    normalize(Array.from({ length: EMBEDDING_DIM }, next)),
  );
}

export function cosine(a: number[], b: number[]): number {
  let dot = 0;
  let normA = 0;
  let normB = 0;
  a.forEach((value, i) => {
    const other = b[i] ?? 0;
    dot += value * other;
    normA += value * value;
    normB += other * other;
  });
  return dot / Math.sqrt(normA * normB);
}
