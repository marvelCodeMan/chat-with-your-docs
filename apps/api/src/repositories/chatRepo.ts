import type { TurnOutcome } from '@chat/shared';
import type pg from 'pg';
import { queryerFor } from '../db/queryer';

export type NewTurn = {
  question: string;
  searchQuery: string | null;
  answer: string;
  outcome: TurnOutcome;
};

export type NewCitation = {
  ordinal: number;
  documentId: string;
  versionId: string;
  page: number | null;
  snippet: string;
};

export type TurnRow = {
  id: string;
  question: string;
  searchedFor: string | null;
  answer: string;
  outcome: string;
  createdAt: Date;
  citations: unknown;
};

// One statement, so the turn and its citations commit together. A cited document deleted since
// retrieval fails the citation FK (23503) and nothing is stored (06 Q14).
export async function insertTurn(
  userId: string,
  turn: NewTurn,
  citations: readonly NewCitation[],
  client?: pg.PoolClient,
): Promise<string> {
  const { rows } = await queryerFor(client).query<{ id: string }>(
    `WITH turn AS (
       INSERT INTO chat_turns (user_id, question, search_query, answer, outcome)
       VALUES ($1, $2, $3, $4, $5)
       RETURNING id
     ), cited AS (
       INSERT INTO citations (turn_id, ordinal, user_id, document_id, version_id, page, snippet)
       SELECT turn.id, c.ordinal, $1, c.document_id, c.version_id, c.page, c.snippet
         FROM turn
        CROSS JOIN unnest($6::smallint[], $7::uuid[], $8::uuid[], $9::int[], $10::text[])
              AS c(ordinal, document_id, version_id, page, snippet)
     )
     SELECT id FROM turn`,
    [
      userId,
      turn.question,
      turn.searchQuery,
      turn.answer,
      turn.outcome,
      citations.map((citation) => citation.ordinal),
      citations.map((citation) => citation.documentId),
      citations.map((citation) => citation.versionId),
      citations.map((citation) => citation.page),
      citations.map((citation) => citation.snippet),
    ],
  );
  const id = rows[0]?.id;
  if (!id) throw new Error('chat turn insert returned no id');
  return id;
}

// isOutdated is derived on read (06 Q15), so it cannot drift from the active version.
const TURNS_WITH_CITATIONS = `
  SELECT t.id, t.question, t.search_query AS "searchedFor", t.answer, t.outcome,
         t.created_at AS "createdAt", COALESCE(cited.citations, '[]'::json) AS citations
    FROM (SELECT id, question, search_query, answer, outcome, created_at
            FROM chat_turns
           WHERE user_id = $1 AND ($3::uuid IS NULL OR id = $3)
           ORDER BY created_at DESC, id DESC
           LIMIT $2) t
    LEFT JOIN LATERAL (
      SELECT json_agg(json_build_object(
               'n', c.ordinal,
               'documentId', c.document_id,
               'documentTitle', d.title,
               'versionNo', v.version_no,
               'page', c.page,
               'snippet', c.snippet,
               'isOutdated', c.version_id IS DISTINCT FROM d.active_version_id
             ) ORDER BY c.ordinal) AS citations
        FROM citations c
        JOIN documents d ON d.id = c.document_id AND d.user_id = c.user_id
        JOIN document_versions v ON v.id = c.version_id AND v.document_id = c.document_id
       WHERE c.turn_id = t.id AND c.user_id = $1
    ) cited ON true
   ORDER BY t.created_at, t.id`;

export async function listTurns(
  userId: string,
  limit: number,
  client?: pg.PoolClient,
): Promise<TurnRow[]> {
  const { rows } = await queryerFor(client).query<TurnRow>(TURNS_WITH_CITATIONS, [
    userId,
    limit,
    null,
  ]);
  return rows;
}

export async function findTurn(
  userId: string,
  turnId: string,
  client?: pg.PoolClient,
): Promise<TurnRow | null> {
  const { rows } = await queryerFor(client).query<TurnRow>(TURNS_WITH_CITATIONS, [
    userId,
    1,
    turnId,
  ]);
  return rows[0] ?? null;
}

export async function recentForRewrite(
  userId: string,
  count: number,
  client?: pg.PoolClient,
): Promise<{ question: string; answer: string }[]> {
  const { rows } = await queryerFor(client).query<{ question: string; answer: string }>(
    `SELECT question, answer
       FROM (SELECT question, answer, created_at, id
               FROM chat_turns
              WHERE user_id = $1
              ORDER BY created_at DESC, id DESC
              LIMIT $2) recent
      ORDER BY created_at, id`,
    [userId, count],
  );
  return rows;
}

export async function deleteAll(userId: string, client?: pg.PoolClient): Promise<number> {
  const { rowCount } = await queryerFor(client).query('DELETE FROM chat_turns WHERE user_id = $1', [
    userId,
  ]);
  return rowCount ?? 0;
}
