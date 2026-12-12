import type pg from 'pg';
import { queryerFor } from '../db/queryer';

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
