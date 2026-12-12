import { beforeEach, describe, expect, it } from 'vitest';
import { pool } from '../../src/db/pool';
import {
  activate,
  existingIds,
  insertChunk,
  insertCitation,
  insertDocument,
  insertTurn,
  insertUser,
  insertVersion,
  rowCountsFor,
} from '../helpers/fixtures';

let userA: string;
let userB: string;
let docA: string;
let turnA: string;

async function countFor(table: string, column: string, id: string): Promise<number> {
  const { rows } = await pool.query<{ n: number }>(
    `SELECT count(*)::int AS n FROM ${table} WHERE ${column} = $1`,
    [id],
  );
  return rows[0]?.n ?? -1;
}

beforeEach(async () => {
  [userA, userB] = await Promise.all([insertUser('a@x.com'), insertUser('b@x.com')]);

  docA = await insertDocument(userA);
  const superseded = await insertVersion(userA, docA, { versionNo: 1 });
  const active = await insertVersion(userA, docA, { versionNo: 2 });
  await activate(docA, active);
  await insertChunk(userA, active, { ordinal: 0 });
  await insertChunk(userA, active, { ordinal: 1 });
  turnA = await insertTurn(userA);
  await insertCitation(turnA, 1, userA, docA, superseded);
  await insertCitation(turnA, 2, userA, docA, active);

  const docB = await insertDocument(userB);
  const versionB = await insertVersion(userB, docB);
  await activate(docB, versionB);
  await insertChunk(userB, versionB);
  const turnB = await insertTurn(userB);
  await insertCitation(turnB, 1, userB, docB, versionB);
});

describe('cascades (R6)', () => {
  it('deleting a document removes its versions, chunks and citations, but not the citing turn', async () => {
    const before = await rowCountsFor(userB);
    await pool.query('DELETE FROM documents WHERE id = $1', [docA]);

    expect(await countFor('document_versions', 'document_id', docA)).toBe(0);
    expect(await countFor('citations', 'document_id', docA)).toBe(0);
    expect((await rowCountsFor(userA)).chunks).toBe(0);
    expect(await existingIds('chat_turns', [turnA])).toEqual([turnA]);
    expect(await rowCountsFor(userB)).toEqual(before);
  });

  it('deletes a document whose active_version_id is set in one statement', async () => {
    const result = await pool.query('DELETE FROM documents WHERE id = $1', [docA]);
    expect(result.rowCount).toBe(1);
  });

  it("deleting a user removes all of that user's rows and none of anyone else's", async () => {
    const before = await rowCountsFor(userB);
    await pool.query('DELETE FROM users WHERE id = $1', [userA]);

    expect(await rowCountsFor(userA)).toEqual({
      users: 0,
      documents: 0,
      document_versions: 0,
      chunks: 0,
      chat_turns: 0,
      citations: 0,
    });
    expect(await rowCountsFor(userB)).toEqual(before);
  });

  it('deleting a chat turn removes its citations', async () => {
    await pool.query('DELETE FROM chat_turns WHERE id = $1', [turnA]);
    expect(await countFor('citations', 'turn_id', turnA)).toBe(0);
  });
});
