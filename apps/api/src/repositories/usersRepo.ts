import type pg from 'pg';
import { queryerFor } from '../db/queryer';

export type UserRow = { id: string; email: string };
export type UserCredentials = UserRow & { passwordHash: string };

export async function insert(
  email: string,
  passwordHash: string,
  client?: pg.PoolClient,
): Promise<UserRow | null> {
  const { rows } = await queryerFor(client).query<UserRow>(
    `INSERT INTO users (email, password_hash) VALUES ($1, $2)
     ON CONFLICT (email) DO NOTHING
     RETURNING id, email`,
    [email, passwordHash],
  );
  return rows[0] ?? null;
}

export async function findByEmail(
  email: string,
  client?: pg.PoolClient,
): Promise<UserCredentials | null> {
  const { rows } = await queryerFor(client).query<UserCredentials>(
    'SELECT id, email, password_hash AS "passwordHash" FROM users WHERE email = $1',
    [email],
  );
  return rows[0] ?? null;
}

export async function findById(id: string, client?: pg.PoolClient): Promise<UserRow | null> {
  const { rows } = await queryerFor(client).query<UserRow>(
    'SELECT id, email FROM users WHERE id = $1',
    [id],
  );
  return rows[0] ?? null;
}

export async function findPasswordHash(id: string, client?: pg.PoolClient): Promise<string | null> {
  const { rows } = await queryerFor(client).query<{ passwordHash: string }>(
    'SELECT password_hash AS "passwordHash" FROM users WHERE id = $1',
    [id],
  );
  return rows[0]?.passwordHash ?? null;
}

export async function deleteById(id: string, client?: pg.PoolClient): Promise<string | null> {
  const { rows } = await queryerFor(client).query<{ id: string }>(
    'DELETE FROM users WHERE id = $1 RETURNING id',
    [id],
  );
  return rows[0]?.id ?? null;
}
