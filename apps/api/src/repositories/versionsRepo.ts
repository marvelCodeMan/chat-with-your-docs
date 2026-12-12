import type { SourceType } from '@chat/shared';
import type pg from 'pg';
import { FOREIGN_KEY_VIOLATION, pgErrorCode, UNIQUE_VIOLATION } from '../db/pgErrorCode';
import { queryerFor } from '../db/queryer';

export type NewVersion = { filename: string; sourceType: SourceType; sizeBytes: number };

export type ProcessingVersion = { title: string };

export type ReadyFields = {
  pageCount: number | null;
  summary: string | null;
  suggestedQuestions: string[];
};

export async function findProcessing(
  userId: string,
  versionId: string,
  client?: pg.PoolClient,
): Promise<ProcessingVersion | null> {
  const { rows } = await queryerFor(client).query<ProcessingVersion>(
    `SELECT d.title
       FROM document_versions v
       JOIN documents d ON d.id = v.document_id AND d.user_id = v.user_id
      WHERE v.id = $1 AND v.user_id = $2 AND v.status = 'processing'`,
    [versionId, userId],
  );
  return rows[0] ?? null;
}

export async function markReady(
  userId: string,
  versionId: string,
  fields: ReadyFields,
  client?: pg.PoolClient,
): Promise<boolean> {
  const { rows } = await queryerFor(client).query(
    `UPDATE document_versions
        SET status = 'ready', page_count = $3, summary = $4, suggested_questions = $5,
            completed_at = now()
      WHERE id = $1 AND user_id = $2 AND status = 'processing'
      RETURNING id`,
    [versionId, userId, fields.pageCount, fields.summary, fields.suggestedQuestions],
  );
  return rows.length > 0;
}

export async function markFailed(
  userId: string,
  versionId: string,
  reason: string,
  client?: pg.PoolClient,
): Promise<boolean> {
  const { rows } = await queryerFor(client).query(
    `UPDATE document_versions
        SET status = 'failed', failure_reason = $3, completed_at = now()
      WHERE id = $1 AND user_id = $2 AND status = 'processing'
      RETURNING id`,
    [versionId, userId, reason],
  );
  return rows.length > 0;
}

// The one statement not scoped by user (05 I2): a startup sweep that returns only a count.
export async function failAllProcessing(reason: string, client?: pg.PoolClient): Promise<number> {
  const { rowCount } = await queryerFor(client).query(
    `UPDATE document_versions
        SET status = 'failed', failure_reason = $1, completed_at = now()
      WHERE status = 'processing'`,
    [reason],
  );
  return rowCount ?? 0;
}

export async function insertFirst(
  userId: string,
  documentId: string,
  version: NewVersion,
  client?: pg.PoolClient,
): Promise<string | null> {
  const { rows } = await queryerFor(client).query<{ id: string }>(
    `INSERT INTO document_versions
       (document_id, user_id, version_no, filename, source_type, size_bytes)
     VALUES ($1, $2, 1, $3, $4, $5)
     RETURNING id`,
    [documentId, userId, version.filename, version.sourceType, version.sizeBytes],
  );
  return rows[0]?.id ?? null;
}

// Ownership, "nothing processing" and the next number are one statement. A racing replace or delete
// surfaces as a unique (23505) or foreign key (23503) violation, which means the same as no row.
export async function insertNext(
  userId: string,
  documentId: string,
  version: NewVersion,
  client?: pg.PoolClient,
): Promise<string | null> {
  try {
    const { rows } = await queryerFor(client).query<{ id: string }>(
      `INSERT INTO document_versions
         (document_id, user_id, version_no, filename, source_type, size_bytes)
       SELECT d.id, d.user_id,
              (SELECT coalesce(max(v.version_no), 0) + 1
                 FROM document_versions v
                WHERE v.document_id = d.id AND v.user_id = d.user_id),
              $3, $4, $5
         FROM documents d
        WHERE d.id = $1 AND d.user_id = $2
          AND NOT EXISTS (
                SELECT 1 FROM document_versions p
                 WHERE p.document_id = d.id AND p.user_id = d.user_id AND p.status = 'processing'
              )
       RETURNING id`,
      [documentId, userId, version.filename, version.sourceType, version.sizeBytes],
    );
    return rows[0]?.id ?? null;
  } catch (error) {
    const code = pgErrorCode(error);
    if (code === UNIQUE_VIOLATION || code === FOREIGN_KEY_VIOLATION) return null;
    throw error;
  }
}
