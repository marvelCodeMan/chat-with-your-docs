import type pg from 'pg';
import { queryerFor } from '../db/queryer';

export type DocumentRow = {
  id: string;
  title: string;
  createdAt: Date;
  activeVersionId: string | null;
  activeVersionNo: number | null;
  activeFilename: string | null;
  activeSourceType: string | null;
  activePageCount: number | null;
  activeSummary: string | null;
  activeQuestions: string[] | null;
  activeReadyAt: Date | null;
  latestVersionId: string;
  latestVersionNo: number;
  latestFilename: string;
  latestStatus: string;
  latestFailureReason: string | null;
  latestCreatedAt: Date;
};

// Two statements on purpose: in READ COMMITTED the count must take a fresh snapshot after the lock is
// granted, so an upload that committed while this one waited is counted (04 DO3).
export async function lockUserAndCount(
  userId: string,
  client: pg.PoolClient,
): Promise<number | null> {
  const locked = await client.query('SELECT id FROM users WHERE id = $1 FOR UPDATE', [userId]);
  if (locked.rows.length === 0) return null;
  const { rows } = await client.query<{ count: number }>(
    'SELECT count(*)::int AS count FROM documents WHERE user_id = $1',
    [userId],
  );
  return rows[0]?.count ?? null;
}

export async function insert(
  userId: string,
  title: string,
  client?: pg.PoolClient,
): Promise<string | null> {
  const { rows } = await queryerFor(client).query<{ id: string }>(
    'INSERT INTO documents (user_id, title) VALUES ($1, $2) RETURNING id',
    [userId, title],
  );
  return rows[0]?.id ?? null;
}

// The one query that builds library items: list, upload and replace responses all read through it.
export async function findItems(
  userId: string,
  options: { limit: number; documentId?: string },
  client?: pg.PoolClient,
): Promise<DocumentRow[]> {
  const { rows } = await queryerFor(client).query<DocumentRow>(
    `SELECT d.id, d.title, d.created_at AS "createdAt",
            a.id AS "activeVersionId", a.version_no AS "activeVersionNo",
            a.filename AS "activeFilename", a.source_type AS "activeSourceType",
            a.page_count AS "activePageCount", a.summary AS "activeSummary",
            a.suggested_questions AS "activeQuestions", a.completed_at AS "activeReadyAt",
            l.id AS "latestVersionId", l.version_no AS "latestVersionNo",
            l.filename AS "latestFilename", l.status AS "latestStatus",
            l.failure_reason AS "latestFailureReason", l.created_at AS "latestCreatedAt"
       FROM documents d
       LEFT JOIN document_versions a
         ON a.id = d.active_version_id AND a.user_id = d.user_id
      CROSS JOIN LATERAL (
            SELECT v.id, v.version_no, v.filename, v.status, v.failure_reason, v.created_at
              FROM document_versions v
             WHERE v.document_id = d.id AND v.user_id = d.user_id
             ORDER BY v.version_no DESC
             LIMIT 1
           ) l
      WHERE d.user_id = $1 AND ($2::uuid IS NULL OR d.id = $2::uuid)
      ORDER BY d.created_at DESC, d.id DESC
      LIMIT $3`,
    [userId, options.documentId ?? null, options.limit],
  );
  return rows;
}

export async function exists(
  userId: string,
  documentId: string,
  client?: pg.PoolClient,
): Promise<boolean> {
  const { rows } = await queryerFor(client).query<{ found: boolean }>(
    'SELECT EXISTS (SELECT 1 FROM documents WHERE id = $1 AND user_id = $2) AS found',
    [documentId, userId],
  );
  return rows[0]?.found ?? false;
}

// One statement on purpose (01 M14): citations are the only link from a document to the turns that
// cited it, so the turn delete must read them from the same snapshot as the document delete.
export async function deleteWithCitingTurns(
  userId: string,
  documentId: string,
  client?: pg.PoolClient,
): Promise<string | null> {
  const { rows } = await queryerFor(client).query<{ id: string }>(
    `WITH citing_turns AS (
       DELETE FROM chat_turns t
        WHERE t.user_id = $1
          AND EXISTS (
            SELECT 1 FROM citations c
             WHERE c.turn_id = t.id AND c.user_id = $1 AND c.document_id = $2
          )
       RETURNING t.id
     )
     DELETE FROM documents
      WHERE id = $2 AND user_id = $1
     RETURNING id`,
    [userId, documentId],
  );
  return rows[0]?.id ?? null;
}

export async function lockForActivation(
  userId: string,
  documentId: string,
  client?: pg.PoolClient,
): Promise<{ activeVersionId: string | null } | null> {
  const { rows } = await queryerFor(client).query<{ activeVersionId: string | null }>(
    `SELECT active_version_id AS "activeVersionId"
       FROM documents
      WHERE id = $1 AND user_id = $2
      FOR UPDATE`,
    [documentId, userId],
  );
  return rows[0] ?? null;
}

export async function setActiveVersion(
  userId: string,
  documentId: string,
  versionId: string,
  client?: pg.PoolClient,
): Promise<boolean> {
  const { rows } = await queryerFor(client).query(
    `UPDATE documents SET active_version_id = $3
      WHERE id = $1 AND user_id = $2
      RETURNING id`,
    [documentId, userId, versionId],
  );
  return rows.length > 0;
}
