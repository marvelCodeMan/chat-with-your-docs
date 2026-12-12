import { z } from 'zod';
import { pool } from '../../src/db/pool';
import { config } from '../../src/config';
import { runJob, type IngestionJob } from '../../src/ingestion/runJob';
import { signSession } from '../../src/lib/jwt';
import { ingestionDeps, newUser, processingJob } from './ingestion';

export type Session = { userId: string; cookie: string };

export async function signedInUser(): Promise<Session> {
  const userId = await newUser();
  return { userId, cookie: `session=${signSession(userId, config.jwtSecret)}` };
}

export async function ingest(
  userId: string,
  sourceType: IngestionJob['sourceType'],
  bytes: Uint8Array,
  options: { title?: string; documentId?: string; versionNo?: number } = {},
): Promise<IngestionJob> {
  const job = await processingJob(userId, sourceType, bytes, options);
  await runJob(job, ingestionDeps().deps);
  return job;
}

export function text(value: string): Uint8Array {
  return new TextEncoder().encode(value);
}

// The stored vector of one of the version's chunks, so a fake query embedding can land on it.
export async function chunkVector(
  versionId: string,
  where: { page?: number; contains?: string } = {},
): Promise<number[]> {
  const { rows } = await pool.query<{ embedding: string }>(
    `SELECT embedding::text AS embedding
       FROM chunks
      WHERE version_id = $1
        AND ($2::int IS NULL OR page = $2)
        AND ($3::text IS NULL OR strpos(content, $3) > 0)
      ORDER BY ordinal
      LIMIT 1`,
    [versionId, where.page ?? null, where.contains ?? null],
  );
  const embedding = rows[0]?.embedding;
  if (!embedding) throw new Error('no chunk matched');
  return z.array(z.number()).parse(JSON.parse(embedding));
}

export function answerJson(answer: string, answerable = true): string {
  return JSON.stringify({ answerable, answer });
}

export async function turnCount(userId: string): Promise<number> {
  const { rows } = await pool.query<{ n: number }>(
    'SELECT count(*)::int AS n FROM chat_turns WHERE user_id = $1',
    [userId],
  );
  return rows[0]?.n ?? -1;
}
