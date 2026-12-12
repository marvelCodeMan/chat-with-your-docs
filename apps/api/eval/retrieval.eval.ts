import { it } from 'vitest';
import { config } from '../src/config';
import { loadTransformersEmbedder } from '../src/providers/embedding/transformers';
import { buildContext } from '../src/rag/context';
import { topScore } from '../src/rag/gate';
import { searchActiveChunks, type RetrievedChunk } from '../src/repositories/retrievalRepo';
import { ingestEvalSet } from './ingestEvalSet';
import { loadQuestions, writeResult } from './questions';
import { containsEvidence, gateSweep, pickThreshold, type EvalQuestion } from './scoring';

function isEvidence(question: EvalQuestion, chunk: RetrievedChunk): boolean {
  const evidence = question.evidence;
  if (!evidence) return false;
  return (
    chunk.title === evidence.doc &&
    (evidence.page === undefined || chunk.page === evidence.page) &&
    containsEvidence(chunk.content, evidence.text)
  );
}

const round = (value: number | null) => (value === null ? null : Math.round(value * 1000) / 1000);

it('retrieval evaluation: real embedder, no LLM', async () => {
  const embedder = await loadTransformersEmbedder({ cacheDir: config.embedding.cacheDir });
  const { userId } = await ingestEvalSet(embedder);

  const rows = [];
  for (const question of loadQuestions()) {
    const query = question.goldRewrite ?? question.question;
    const candidates = await searchActiveChunks(
      userId,
      await embedder.embedQuery(query),
      query,
      config.rag,
    );
    const context = buildContext(candidates, {
      topK: config.rag.topK,
      tokenBudget: config.rag.contextTokens,
    });
    const rank = candidates.findIndex((chunk) => isEvidence(question, chunk)) + 1;
    rows.push({
      id: question.id,
      answerable: question.answerable,
      topScore: round(topScore(candidates)),
      evidenceRank: question.answerable ? rank || null : null,
      evidenceInContext: question.answerable
        ? context.some((source) => isEvidence(question, source.chunk))
        : null,
      contextChunks: context.length,
    });
  }

  const answerable = rows.filter((row) => row.answerable);
  const recallAtContext =
    answerable.filter((row) => row.evidenceInContext).length / answerable.length;
  const mrr =
    answerable.reduce((sum, row) => sum + (row.evidenceRank ? 1 / row.evidenceRank : 0), 0) /
    answerable.length;
  const sweep = gateSweep(rows);
  const picked = pickThreshold(sweep);
  const file = writeResult('retrieval', {
    settings: config.rag,
    recallAtContext: round(recallAtContext),
    mrr: round(mrr),
    pickedThreshold: picked,
    sweep,
    questions: rows,
  });

  console.log(`recall@context ${round(recallAtContext)} (target ≥ 0.90) · MRR ${round(mrr)}`);
  console.log(`highest threshold with gate pass rate ≥ 0.90: ${picked ?? 'none'}`);
  console.table(sweep.filter((point) => Math.round(point.threshold * 100) % 5 === 0));
  console.table(rows);
  console.log(`written to ${file}`);
});
