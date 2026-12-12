import type pg from 'pg';
import { queryerFor } from '../db/queryer';
import { vectorLiteral } from '../db/vectorLiteral';

export type NewChunk = {
  ordinal: number;
  page: number | null;
  content: string;
  tokenCount: number;
  embedding: number[];
};

export async function insertMany(
  userId: string,
  versionId: string,
  chunks: NewChunk[],
  client?: pg.PoolClient,
): Promise<number> {
  const { rowCount } = await queryerFor(client).query(
    `INSERT INTO chunks (version_id, user_id, ordinal, page, content, token_count, embedding)
     SELECT $1, $2, c.ordinal, c.page, c.content, c.token_count, c.embedding::vector
       FROM unnest($3::int[], $4::int[], $5::text[], $6::int[], $7::text[])
            AS c(ordinal, page, content, token_count, embedding)`,
    [
      versionId,
      userId,
      chunks.map((chunk) => chunk.ordinal),
      chunks.map((chunk) => chunk.page),
      chunks.map((chunk) => chunk.content),
      chunks.map((chunk) => chunk.tokenCount),
      chunks.map((chunk) => vectorLiteral(chunk.embedding)),
    ],
  );
  return rowCount ?? 0;
}

export async function deleteForVersion(
  userId: string,
  versionId: string,
  client?: pg.PoolClient,
): Promise<number> {
  const { rowCount } = await queryerFor(client).query(
    'DELETE FROM chunks WHERE version_id = $1 AND user_id = $2',
    [versionId, userId],
  );
  return rowCount ?? 0;
}
