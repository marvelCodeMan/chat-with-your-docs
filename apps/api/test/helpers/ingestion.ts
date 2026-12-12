import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { pool } from '../../src/db/pool';
import type { IngestionDeps, IngestionJob, IngestionSettings } from '../../src/ingestion/runJob';
import { FakeEmbedder } from '../../src/providers/embedding/fake';
import { FakeLlm, type FakeReply } from '../../src/providers/llm/fake';
import { insertDocument, insertUser, insertVersion } from './fixtures';

export const VALID_SUMMARY = JSON.stringify({
  summary: 'A short test document.',
  suggestedQuestions: ['What does it cover?', 'Who is it for?', 'When was it written?'],
});

export const TEST_SETTINGS: IngestionSettings = {
  chunkTokens: 300,
  chunkOverlapTokens: 50,
  maxPdfPages: 300,
  summaryInputTokens: 4000,
  summaryModel: 'summary-model',
};

export function readFixture(name: string): Buffer {
  return readFileSync(fileURLToPath(new URL(`../fixtures/${name}`, import.meta.url)));
}

export function ingestionDeps(
  options: {
    llmScript?: FakeReply[];
    settings?: Partial<IngestionSettings>;
    repos?: IngestionDeps['repos'];
  } = {},
): { deps: IngestionDeps; embedder: FakeEmbedder; llm: FakeLlm } {
  const embedder = new FakeEmbedder();
  const llm = new FakeLlm(options.llmScript ?? [VALID_SUMMARY]);
  const deps: IngestionDeps = {
    embedder,
    llm,
    settings: { ...TEST_SETTINGS, ...options.settings },
    ...(options.repos ? { repos: options.repos } : {}),
  };
  return { deps, embedder, llm };
}

export async function newUser(): Promise<string> {
  return insertUser(`user-${crypto.randomUUID()}@example.com`);
}

export async function processingJob(
  userId: string,
  sourceType: IngestionJob['sourceType'],
  bytes: Uint8Array,
  options: { title?: string; documentId?: string; versionNo?: number } = {},
): Promise<IngestionJob> {
  const documentId = options.documentId ?? (await insertDocument(userId, options.title ?? 'doc'));
  const versionId = await insertVersion(userId, documentId, {
    status: 'processing',
    versionNo: options.versionNo ?? 1,
  });
  return { versionId, documentId, userId, sourceType, bytes };
}

export type StoredChunk = { ordinal: number; page: number | null; content: string };

export async function chunksOf(versionId: string): Promise<StoredChunk[]> {
  const { rows } = await pool.query<StoredChunk>(
    'SELECT ordinal, page, content FROM chunks WHERE version_id = $1 ORDER BY ordinal',
    [versionId],
  );
  return rows;
}

export type StoredVersion = {
  status: string;
  failureReason: string | null;
  pageCount: number | null;
  summary: string | null;
  suggestedQuestions: string[];
  completedAt: Date | null;
};

export async function versionOf(versionId: string): Promise<StoredVersion | null> {
  const { rows } = await pool.query<StoredVersion>(
    `SELECT status, failure_reason AS "failureReason", page_count AS "pageCount", summary,
            suggested_questions AS "suggestedQuestions", completed_at AS "completedAt"
       FROM document_versions WHERE id = $1`,
    [versionId],
  );
  return rows[0] ?? null;
}

export async function activeVersionOf(documentId: string): Promise<string | null> {
  const { rows } = await pool.query<{ activeVersionId: string | null }>(
    'SELECT active_version_id AS "activeVersionId" FROM documents WHERE id = $1',
    [documentId],
  );
  return rows[0]?.activeVersionId ?? null;
}
