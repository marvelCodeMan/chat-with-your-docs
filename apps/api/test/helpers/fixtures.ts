import { pool } from '../../src/db/pool';
import { vectorLiteral as literalOf } from '../../src/db/vectorLiteral';
import { EMBEDDING_DIM } from '../../src/providers/embedding/dimension';

type Status = 'processing' | 'ready' | 'failed';

async function insertReturningId(sql: string, params: unknown[]): Promise<string> {
  const { rows } = await pool.query<{ id: string }>(sql, params);
  const id = rows[0]?.id;
  if (!id) throw new Error('fixture insert returned no id');
  return id;
}

export function vectorLiteral(dims = EMBEDDING_DIM, value = 0.01): string {
  return `[${Array.from({ length: dims }, () => value).join(',')}]`;
}

export function insertUser(email: string): Promise<string> {
  return insertReturningId(
    'INSERT INTO users (email, password_hash) VALUES ($1, $2) RETURNING id',
    [email, '$2a$04$fixturefixturefixturefixturefixturefixturefixturefixtu'],
  );
}

export function insertDocument(userId: string, title = 'doc.pdf'): Promise<string> {
  return insertReturningId('INSERT INTO documents (user_id, title) VALUES ($1, $2) RETURNING id', [
    userId,
    title,
  ]);
}

export function insertVersion(
  userId: string,
  documentId: string,
  options: { versionNo?: number; status?: Status; failureReason?: string | null } = {},
): Promise<string> {
  const status = options.status ?? 'ready';
  const failureReason =
    options.failureReason !== undefined ? options.failureReason : status === 'failed' ? 'x' : null;
  return insertReturningId(
    `INSERT INTO document_versions
       (document_id, user_id, version_no, filename, source_type, size_bytes, status, failure_reason,
        completed_at)
     VALUES ($1, $2, $3, 'doc.pdf', 'pdf', 100, $4, $5,
             CASE WHEN $4 = 'processing' THEN NULL ELSE now() END)
     RETURNING id`,
    [documentId, userId, options.versionNo ?? 1, status, failureReason],
  );
}

export async function activate(documentId: string, versionId: string): Promise<void> {
  await pool.query('UPDATE documents SET active_version_id = $2 WHERE id = $1', [
    documentId,
    versionId,
  ]);
}

export function insertChunk(
  userId: string,
  versionId: string,
  options: {
    ordinal?: number;
    page?: number | null;
    content?: string;
    dims?: number;
    embedding?: number[];
  } = {},
): Promise<string> {
  return insertReturningId(
    `INSERT INTO chunks (version_id, user_id, ordinal, page, content, token_count, embedding)
     VALUES ($1, $2, $3, $4, $5, 5, $6::vector) RETURNING id`,
    [
      versionId,
      userId,
      options.ordinal ?? 0,
      options.page === undefined ? 1 : options.page,
      options.content ?? 'some chunk text',
      options.embedding ? literalOf(options.embedding) : vectorLiteral(options.dims),
    ],
  );
}

export function insertTurn(
  userId: string,
  outcome: 'answered' | 'abstained' = 'answered',
): Promise<string> {
  return insertReturningId(
    `INSERT INTO chat_turns (user_id, question, answer, outcome)
     VALUES ($1, 'question?', 'answer', $2) RETURNING id`,
    [userId, outcome],
  );
}

export async function insertCitation(
  turnId: string,
  ordinal: number,
  userId: string,
  documentId: string,
  versionId: string,
): Promise<void> {
  await pool.query(
    `INSERT INTO citations (turn_id, ordinal, user_id, document_id, version_id, page, snippet)
     VALUES ($1, $2, $3, $4, $5, 1, 'snippet')`,
    [turnId, ordinal, userId, documentId, versionId],
  );
}

export type RowCounts = Record<
  'users' | 'documents' | 'document_versions' | 'chunks' | 'chat_turns' | 'citations',
  number
>;

export async function rowCountsFor(userId: string): Promise<RowCounts> {
  const { rows } = await pool.query<RowCounts>(
    `SELECT
       (SELECT count(*)::int FROM users             WHERE id = $1)      AS users,
       (SELECT count(*)::int FROM documents         WHERE user_id = $1) AS documents,
       (SELECT count(*)::int FROM document_versions WHERE user_id = $1) AS document_versions,
       (SELECT count(*)::int FROM chunks            WHERE user_id = $1) AS chunks,
       (SELECT count(*)::int FROM chat_turns        WHERE user_id = $1) AS chat_turns,
       (SELECT count(*)::int FROM citations         WHERE user_id = $1) AS citations`,
    [userId],
  );
  const counts = rows[0];
  if (!counts) throw new Error('row count query returned nothing');
  return counts;
}

export async function existingIds(
  table: 'documents' | 'chat_turns',
  ids: string[],
): Promise<string[]> {
  const { rows } = await pool.query<{ id: string }>(
    `SELECT id FROM ${table} WHERE id = ANY($1::uuid[]) ORDER BY id`,
    [ids],
  );
  return rows.map((row) => row.id);
}
