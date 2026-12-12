import { config } from '../src/config';
import { runJob, type IngestionDeps } from '../src/ingestion/runJob';
import type { EmbeddingProvider } from '../src/providers/embedding/index';
import { FakeLlm } from '../src/providers/llm/fake';
import { processingJob, versionOf, VALID_SUMMARY } from '../test/helpers/ingestion';
import { insertUser } from '../test/helpers/fixtures';
import { evalDocuments, type EvalDocument } from './makeDocs';

async function ingestOne(
  deps: IngestionDeps,
  userId: string,
  document: EvalDocument,
  replace?: { documentId: string; versionNo: number },
): Promise<{ documentId: string }> {
  const job = await processingJob(userId, document.sourceType, document.bytes, {
    title: document.title,
    ...replace,
  });
  await runJob(job, deps);
  const version = await versionOf(job.versionId);
  if (version?.status !== 'ready') {
    throw new Error(`${document.title} did not ingest: ${version?.failureReason ?? 'missing'}`);
  }
  return { documentId: job.documentId };
}

// Summaries do not affect retrieval or answers, so the LLM here is a fake.
export async function ingestEvalSet(embedder: EmbeddingProvider): Promise<{ userId: string }> {
  const userId = await insertUser('eval@example.com');
  const { documents, contractV1, contractV2 } = evalDocuments();
  const deps: IngestionDeps = {
    embedder,
    llm: new FakeLlm(Array<string>(documents.length + 2).fill(VALID_SUMMARY)),
    settings: { ...config.ingestion, summaryModel: config.llm.summaryModel },
  };
  for (const document of documents) await ingestOne(deps, userId, document);
  const contract = await ingestOne(deps, userId, contractV1);
  await ingestOne(deps, userId, contractV2, { documentId: contract.documentId, versionNo: 2 });
  return { userId };
}
