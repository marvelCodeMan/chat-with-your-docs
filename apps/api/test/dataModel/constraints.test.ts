import { beforeEach, describe, expect, it } from 'vitest';
import { pool } from '../../src/db/pool';
import {
  activate,
  insertChunk,
  insertCitation,
  insertDocument,
  insertTurn,
  insertUser,
  insertVersion,
} from '../helpers/fixtures';

const sqlState = (code: string) => expect.objectContaining({ code });

let userA: string;
let userB: string;
let docA: string;
let versionA: string;

beforeEach(async () => {
  [userA, userB] = await Promise.all([insertUser('a@x.com'), insertUser('b@x.com')]);
  docA = await insertDocument(userA);
  versionA = await insertVersion(userA, docA);
});

describe('isolation constraints (R2): cross-user links fail with 23503', () => {
  it("rejects a version owned by B for A's document", async () => {
    await expect(insertVersion(userB, docA, { versionNo: 2 })).rejects.toEqual(sqlState('23503'));
  });

  it("rejects a chunk owned by B for A's version", async () => {
    await expect(insertChunk(userB, versionA)).rejects.toEqual(sqlState('23503'));
  });

  it("rejects A's citation that points at B's document", async () => {
    const docB = await insertDocument(userB);
    const versionB = await insertVersion(userB, docB);
    const turnA = await insertTurn(userA);
    await expect(insertCitation(turnA, 1, userA, docB, versionB)).rejects.toEqual(
      sqlState('23503'),
    );
  });

  it('rejects a citation whose version belongs to a different document', async () => {
    const otherDoc = await insertDocument(userA);
    const otherVersion = await insertVersion(userA, otherDoc);
    const turnA = await insertTurn(userA);
    await expect(insertCitation(turnA, 1, userA, docA, otherVersion)).rejects.toEqual(
      sqlState('23503'),
    );
  });

  it("rejects an active version taken from A's other document", async () => {
    const otherDoc = await insertDocument(userA);
    const otherVersion = await insertVersion(userA, otherDoc);
    await expect(activate(docA, otherVersion)).rejects.toEqual(sqlState('23503'));
  });
});

describe('value constraints', () => {
  it('stores emails lowercased and unique', async () => {
    await expect(insertUser('Alice@x.com')).rejects.toEqual(sqlState('23514'));
    await expect(insertUser('alice@x.com')).resolves.toEqual(expect.any(String));
    await expect(insertUser('alice@x.com')).rejects.toEqual(sqlState('23505'));
  });

  it('allows only processing, ready and failed as a status', async () => {
    await expect(
      pool.query(
        `INSERT INTO document_versions (document_id, user_id, version_no, filename, source_type, size_bytes, status)
         VALUES ($1, $2, 2, 'a.pdf', 'pdf', 1, 'done')`,
        [docA, userA],
      ),
    ).rejects.toEqual(sqlState('23514'));
  });

  it('requires a failure reason exactly when the status is failed', async () => {
    await expect(
      insertVersion(userA, docA, { versionNo: 2, status: 'failed', failureReason: null }),
    ).rejects.toEqual(sqlState('23514'));
    await expect(
      insertVersion(userA, docA, { versionNo: 2, status: 'ready', failureReason: 'nope' }),
    ).rejects.toEqual(sqlState('23514'));
  });

  it('allows at most one processing version per document', async () => {
    await insertVersion(userA, docA, { versionNo: 2, status: 'processing' });
    await expect(
      insertVersion(userA, docA, { versionNo: 3, status: 'processing' }),
    ).rejects.toEqual(sqlState('23505'));
    await expect(insertVersion(userA, docA, { versionNo: 3, status: 'failed' })).resolves.toEqual(
      expect.any(String),
    );
  });

  it('rejects a duplicate version number for one document', async () => {
    await expect(insertVersion(userA, docA, { versionNo: 1 })).rejects.toEqual(sqlState('23505'));
  });

  it('accepts only 384-dimension embeddings', async () => {
    await expect(insertChunk(userA, versionA, { dims: 383 })).rejects.toThrow();
    await expect(insertChunk(userA, versionA, { dims: 384 })).resolves.toEqual(expect.any(String));
  });

  it('rejects page 0 and accepts a null page', async () => {
    await expect(insertChunk(userA, versionA, { page: 0 })).rejects.toEqual(sqlState('23514'));
    await expect(insertChunk(userA, versionA, { page: null })).resolves.toEqual(expect.any(String));
  });
});

describe('full-text column', () => {
  it('fills tsv without app code and matches stemmed words', async () => {
    const chunkId = await insertChunk(userA, versionA, {
      content: 'The termination notice period is 30 days',
    });
    const { rows } = await pool.query<{ matches: boolean }>(
      `SELECT tsv @@ plainto_tsquery('english', 'terminate notice') AS matches
         FROM chunks WHERE id = $1`,
      [chunkId],
    );
    expect(rows[0]?.matches).toBe(true);
  });
});
