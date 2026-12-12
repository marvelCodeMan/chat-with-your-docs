import type { SourceType } from '@chat/shared';
import { describeError } from '../lib/describeError';
import { logger, type LogFields } from '../lib/logger';
import type { EmbeddingProvider } from '../providers/embedding/index';
import type { LlmProvider } from '../providers/llm/index';
import { chunkUnits } from '../rag/chunk';
import { parseDocument } from '../rag/parseDocument';
import { summarize } from '../rag/summarize';
import { activateVersion } from './activateVersion';
import { embedInBatches } from './embedInBatches';
import { failureCodeOf, failureText, IngestionFailure } from './failures';
import { ingestionRepos, type IngestionRepos } from './repos';

export type IngestionJob = {
  versionId: string;
  documentId: string;
  userId: string;
  sourceType: SourceType;
  bytes: Uint8Array;
};

export type IngestionSettings = {
  chunkTokens: number;
  chunkOverlapTokens: number;
  maxPdfPages: number;
  summaryInputTokens: number;
  summaryModel: string;
};

export type IngestionDeps = {
  embedder: EmbeddingProvider;
  llm: LlmProvider;
  settings: IngestionSettings;
  repos?: Partial<IngestionRepos>;
};

const DOCUMENT_GONE = 'DOCUMENT_GONE';

type Progress = Pick<LogFields, 'pages' | 'chunks' | 'summary'>;

async function ingest(
  job: IngestionJob,
  deps: IngestionDeps,
  repos: IngestionRepos,
  progress: Progress,
): Promise<string> {
  const { embedder, llm, settings } = deps;
  const parsed = await parseDocument(job.sourceType, job.bytes, settings);
  if (parsed.pageCount !== null) progress.pages = parsed.pageCount;
  const chunks = chunkUnits(parsed.units, {
    countTokens: (text) => embedder.countTokens(text),
    chunkTokens: settings.chunkTokens,
    overlapTokens: settings.chunkOverlapTokens,
  });
  if (chunks.length === 0) throw new IngestionFailure('UNREADABLE');
  progress.chunks = chunks.length;

  const version = await repos.findProcessing(job.userId, job.versionId);
  if (!version) return DOCUMENT_GONE;
  const embeddings = await embedInBatches(
    embedder,
    chunks.map((chunk) => `${version.title}\n${chunk.content}`),
  );

  if (!(await repos.findProcessing(job.userId, job.versionId))) return DOCUMENT_GONE;
  const summary = await summarize({
    llm,
    model: settings.summaryModel,
    title: version.title,
    chunks,
    inputTokens: settings.summaryInputTokens,
  });
  progress.summary = summary ? 'ok' : 'unavailable';

  const outcome = await activateVersion(
    {
      userId: job.userId,
      documentId: job.documentId,
      versionId: job.versionId,
      chunks: chunks.map((chunk, i) => ({ ...chunk, embedding: embeddings[i] ?? [] })),
      ready: {
        pageCount: parsed.pageCount,
        summary: summary?.summary ?? null,
        suggestedQuestions: summary?.suggestedQuestions ?? [],
      },
    },
    repos,
  );
  return outcome === 'activated' ? 'ready' : DOCUMENT_GONE;
}

async function fail(
  job: IngestionJob,
  error: unknown,
  deps: IngestionDeps,
  repos: IngestionRepos,
): Promise<string> {
  const code = failureCodeOf(error);
  const marked = await repos.markFailed(
    job.userId,
    job.versionId,
    failureText(code, deps.settings),
  );
  if (!marked) return DOCUMENT_GONE;
  if (code === 'INTERNAL') {
    logger.error('ingestion error', { versionId: job.versionId, ...describeError(error) });
  }
  return code;
}

export async function runJob(job: IngestionJob, deps: IngestionDeps): Promise<void> {
  const repos = { ...ingestionRepos, ...deps.repos };
  const startedAt = Date.now();
  const fields: LogFields = {
    versionId: job.versionId,
    documentId: job.documentId,
    sourceType: job.sourceType,
    sizeBytes: job.bytes.byteLength,
  };
  const progress: Progress = {};
  logger.info('ingestion started', fields);

  let outcome: string;
  try {
    outcome = await ingest(job, deps, repos, progress);
  } catch (error) {
    outcome = await fail(job, error, deps, repos);
  }
  logger.info('ingestion finished', {
    ...fields,
    ...progress,
    outcome,
    durationMs: Date.now() - startedAt,
  });
}
