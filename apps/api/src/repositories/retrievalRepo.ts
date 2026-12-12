import type pg from 'pg';
import { queryerFor } from '../db/queryer';
import { vectorLiteral } from '../db/vectorLiteral';

export type RetrievedChunk = {
  chunkId: string;
  documentId: string;
  versionId: string;
  title: string;
  page: number | null;
  content: string;
  tokenCount: number;
  similarity: number;
  rrf: number;
  vectorRank: number | null;
  keywordRank: number | null;
};

const RRF_K = 60;

// The only statement that reads chunks for answering (06 Q7): the caller's own chunks of each
// document's active version. Exact KNN (no ANN index), OR-ed full text, and RRF fusion in one trip.
// Equal keyword scores are common on short chunks; they are ordered by vector distance, not by the
// random chunk id, so rankings do not change when the same text is ingested again.
const SEARCH_ACTIVE_CHUNKS = `
  WITH active AS NOT MATERIALIZED (
    SELECT c.id, c.version_id, d.id AS document_id, d.title, c.page, c.content, c.token_count,
           c.embedding, c.tsv
      FROM chunks c
      JOIN documents d ON c.version_id = d.active_version_id AND d.user_id = $1
     WHERE c.user_id = $1
  ),
  vector_hits AS (
    SELECT id, row_number() OVER (ORDER BY distance, id) AS rank
      FROM (SELECT id, embedding <=> $2::vector AS distance
              FROM active
             ORDER BY distance, id
             LIMIT $4) nearest
  ),
  keyword_query AS (
    SELECT replace(plainto_tsquery('english', $3)::text, ' & ', ' | ')::tsquery AS query
  ),
  keyword_hits AS (
    SELECT id, row_number() OVER (ORDER BY score DESC, distance, id) AS rank
      FROM (SELECT a.id, ts_rank_cd(a.tsv, k.query) AS score, a.embedding <=> $2::vector AS distance
              FROM active a CROSS JOIN keyword_query k
             WHERE a.tsv @@ k.query
             ORDER BY score DESC, distance, a.id
             LIMIT $5) matched
  ),
  fused AS (
    SELECT id,
           sum(1.0 / (${RRF_K} + rank)) AS rrf,
           min(rank) FILTER (WHERE half = 'vector') AS vector_rank,
           min(rank) FILTER (WHERE half = 'keyword') AS keyword_rank
      FROM (SELECT id, rank, 'vector' AS half FROM vector_hits
            UNION ALL
            SELECT id, rank, 'keyword' AS half FROM keyword_hits) hits
     GROUP BY id
  )
  SELECT a.id AS "chunkId", a.document_id AS "documentId", a.version_id AS "versionId", a.title,
         a.page, a.content, a.token_count AS "tokenCount",
         1 - (a.embedding <=> $2::vector) AS similarity,
         f.rrf::float8 AS rrf,
         f.vector_rank::int AS "vectorRank",
         f.keyword_rank::int AS "keywordRank"
    FROM fused f
    JOIN active a ON a.id = f.id
   ORDER BY f.rrf DESC, similarity DESC, a.id`;

export async function searchActiveChunks(
  userId: string,
  queryVector: number[],
  queryText: string,
  { vectorK, keywordK }: { vectorK: number; keywordK: number },
  client?: pg.PoolClient,
): Promise<RetrievedChunk[]> {
  const { rows } = await queryerFor(client).query<RetrievedChunk>(SEARCH_ACTIVE_CHUNKS, [
    userId,
    vectorLiteral(queryVector),
    queryText,
    vectorK,
    keywordK,
  ]);
  return rows;
}

export async function hasReadyDocument(userId: string, client?: pg.PoolClient): Promise<boolean> {
  const { rows } = await queryerFor(client).query<{ ready: boolean }>(
    `SELECT EXISTS (
       SELECT 1 FROM documents WHERE user_id = $1 AND active_version_id IS NOT NULL
     ) AS ready`,
    [userId],
  );
  return rows[0]?.ready ?? false;
}
