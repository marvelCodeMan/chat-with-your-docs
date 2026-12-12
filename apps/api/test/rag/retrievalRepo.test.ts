import { describe, expect, it } from 'vitest';
import { topScore } from '../../src/rag/gate';
import { insertMany } from '../../src/repositories/chunksRepo';
import {
  hasReadyDocument,
  searchActiveChunks,
  type RetrievedChunk,
} from '../../src/repositories/retrievalRepo';
import { activate, insertChunk, insertDocument, insertVersion } from '../helpers/fixtures';
import { newUser } from '../helpers/ingestion';
import { basis, cosine, seededVectors, withSimilarity } from '../helpers/vectors';

const K = { vectorK: 20, keywordK: 20 };
const QUERY = basis(0);

async function activeDocument(userId: string): Promise<{ documentId: string; versionId: string }> {
  const documentId = await insertDocument(userId);
  const versionId = await insertVersion(userId, documentId);
  await activate(documentId, versionId);
  return { documentId, versionId };
}

function ids(rows: RetrievedChunk[]): string[] {
  return rows.map((row) => row.chunkId);
}

function byId(rows: RetrievedChunk[], id: string): RetrievedChunk | undefined {
  return rows.find((row) => row.chunkId === id);
}

describe('searchActiveChunks: isolation (R2)', () => {
  it('returns only the caller’s chunks when two users hold identical content and vectors', async () => {
    const [a, b] = [await newUser(), await newUser()];
    const content = 'The notice period is 30 days.';
    const aChunk = await insertChunk(a, (await activeDocument(a)).versionId, {
      content,
      embedding: QUERY,
    });
    await insertChunk(b, (await activeDocument(b)).versionId, { content, embedding: QUERY });

    const rows = await searchActiveChunks(a, QUERY, 'notice period', K);

    expect(ids(rows)).toEqual([aChunk]);
  });

  it('never returns another user’s chunk, even when it is the only keyword match', async () => {
    const [a, b] = [await newUser(), await newUser()];
    const aChunk = await insertChunk(a, (await activeDocument(a)).versionId, {
      content: 'Unrelated text.',
      embedding: basis(5),
    });
    await insertChunk(b, (await activeDocument(b)).versionId, {
      content: 'Part ZX-4471 is backordered.',
      embedding: QUERY,
    });

    const rows = await searchActiveChunks(a, QUERY, 'ZX-4471', K);

    expect(ids(rows)).toEqual([aChunk]);
    expect(rows[0]?.keywordRank).toBeNull();
  });
});

describe('searchActiveChunks: active versions only (R3)', () => {
  it('never returns chunks of a version that is not active', async () => {
    const userId = await newUser();
    const { documentId, versionId } = await activeDocument(userId);
    const activeChunk = await insertChunk(userId, versionId, { embedding: basis(3) });
    const stale = await insertVersion(userId, documentId, { versionNo: 2 });
    await insertChunk(userId, stale, { content: 'stale notice', embedding: QUERY });

    const rows = await searchActiveChunks(userId, QUERY, 'stale notice', K);

    expect(ids(rows)).toEqual([activeChunk]);
  });

  it('returns nothing from a document whose active_version_id is NULL', async () => {
    const userId = await newUser();
    const documentId = await insertDocument(userId);
    const versionId = await insertVersion(userId, documentId, { status: 'processing' });
    await insertChunk(userId, versionId, { content: 'pending notice', embedding: QUERY });

    expect(await searchActiveChunks(userId, QUERY, 'pending notice', K)).toEqual([]);
  });
});

describe('searchActiveChunks: exact KNN', () => {
  it('ranks the vector half exactly like a brute-force cosine ranking (100% recall)', async () => {
    const userId = await newUser();
    const { versionId } = await activeDocument(userId);
    const vectors = seededVectors(500, 7);
    await insertMany(
      userId,
      versionId,
      vectors.map((embedding, ordinal) => ({
        ordinal,
        page: 1,
        content: `filler ${ordinal}`,
        tokenCount: 2,
        embedding,
      })),
    );
    const [query = QUERY] = seededVectors(1, 99);
    // pgvector stores float4, so rank against the stored precision.
    const stored = vectors.map((vector) => vector.map(Math.fround));
    const expected = stored
      .map((vector, ordinal) => ({ ordinal, score: cosine(query.map(Math.fround), vector) }))
      .sort((x, y) => y.score - x.score)
      .slice(0, 20)
      .map((entry) => `filler ${entry.ordinal}`);

    const rows = await searchActiveChunks(userId, query, 'nothing-matches-this', K);
    const vectorHalf = rows
      .filter((row) => row.vectorRank !== null)
      .sort((x, y) => (x.vectorRank ?? 0) - (y.vectorRank ?? 0));

    expect(vectorHalf.map((row) => row.content)).toEqual(expected);
    expect(vectorHalf.map((row) => row.vectorRank)).toEqual(
      Array.from({ length: 20 }, (_, i) => i + 1),
    );
  });
});

describe('searchActiveChunks: hybrid fusion', () => {
  it('finds a rare token by keyword and a paraphrase by vector, fused by RRF', async () => {
    const userId = await newUser();
    const { versionId } = await activeDocument(userId);
    const keywordChunk = await insertChunk(userId, versionId, {
      ordinal: 0,
      content: 'Part ZX-4471 is backordered until March.',
      embedding: basis(9),
    });
    const vectorChunk = await insertChunk(userId, versionId, {
      ordinal: 1,
      content: 'Lorem ipsum dolor sit amet.',
      embedding: withSimilarity(0.99),
    });
    for (let ordinal = 2; ordinal < 8; ordinal++) {
      await insertChunk(userId, versionId, {
        ordinal,
        content: `Filler paragraph number ${ordinal}.`,
        embedding: withSimilarity(0.3, ordinal + 10),
      });
    }

    const rows = await searchActiveChunks(userId, QUERY, 'Where is part ZX-4471?', {
      vectorK: 5,
      keywordK: 5,
    });

    expect(byId(rows, keywordChunk)).toMatchObject({ keywordRank: 1, vectorRank: null });
    expect(byId(rows, vectorChunk)).toMatchObject({ vectorRank: 1, keywordRank: null });
    expect(byId(rows, vectorChunk)?.similarity).toBeCloseTo(0.99, 5);
    const handRrf = (row: RetrievedChunk): number =>
      (row.vectorRank ? 1 / (60 + row.vectorRank) : 0) +
      (row.keywordRank ? 1 / (60 + row.keywordRank) : 0);
    for (const row of rows) expect(row.rrf).toBeCloseTo(handRrf(row), 10);
    const expectedOrder = [...rows]
      .sort((x, y) => handRrf(y) - handRrf(x) || y.similarity - x.similarity)
      .map((row) => row.chunkId);
    expect(ids(rows)).toEqual(expectedOrder);
  });

  it('matches any of the question’s words (OR semantics), with stemming', async () => {
    const userId = await newUser();
    const { versionId } = await activeDocument(userId);
    const chunk = await insertChunk(userId, versionId, {
      content: 'Termination requires written consent.',
      embedding: basis(4),
    });

    const rows = await searchActiveChunks(userId, QUERY, 'notice period termination', K);

    expect(byId(rows, chunk)?.keywordRank).toBe(1);
  });

  it('orders equal keyword scores by vector distance, not by chunk id', async () => {
    const userId = await newUser();
    const { versionId } = await activeDocument(userId);
    const bySimilarity: string[] = [];
    for (const [ordinal, similarity] of [0.2, 0.7, 0.4, 0.6].entries()) {
      const id = await insertChunk(userId, versionId, {
        ordinal,
        content: 'Invoices are payable monthly.',
        embedding: withSimilarity(similarity, ordinal + 1),
      });
      bySimilarity.push(id);
    }

    const rows = await searchActiveChunks(userId, QUERY, 'invoices', K);
    const keywordOrder = rows
      .filter((row) => row.keywordRank !== null)
      .sort((x, y) => (x.keywordRank ?? 0) - (y.keywordRank ?? 0))
      .map((row) => row.chunkId);

    expect(keywordOrder).toEqual([1, 3, 2, 0].map((i) => bySimilarity[i]));
  });

  it('survives a question with only stop words or tsquery syntax, using the vector half', async () => {
    const userId = await newUser();
    const { versionId } = await activeDocument(userId);
    const chunk = await insertChunk(userId, versionId, {
      content: 'Lorem ipsum.',
      embedding: QUERY,
    });

    for (const text of ['what is it?', "'); DROP TABLE chunks; --", '!a & b | :* <-> (', '']) {
      const rows = await searchActiveChunks(userId, QUERY, text, K);
      expect(ids(rows)).toEqual([chunk]);
      expect(rows[0]?.keywordRank).toBeNull();
    }
  });

  it('gives topScore as the best vector match even when another row is fused first', async () => {
    const userId = await newUser();
    const { versionId } = await activeDocument(userId);
    const best = await insertChunk(userId, versionId, {
      ordinal: 0,
      content: 'Lorem ipsum.',
      embedding: withSimilarity(0.9),
    });
    const both = await insertChunk(userId, versionId, {
      ordinal: 1,
      content: 'The renewal fee is due in March.',
      embedding: withSimilarity(0.8, 2),
    });
    await insertChunk(userId, versionId, {
      ordinal: 2,
      content: 'Renewal reminders are sent by post.',
      embedding: basis(7),
    });

    const rows = await searchActiveChunks(userId, QUERY, 'renewal fee', K);

    expect(rows[0]?.chunkId).toBe(both);
    expect(byId(rows, best)?.vectorRank).toBe(1);
    expect(topScore(rows)).toBeCloseTo(0.9, 5);
  });

  it('returns nothing for a user without chunks', async () => {
    expect(await searchActiveChunks(await newUser(), QUERY, 'anything', K)).toEqual([]);
  });

  it('returns page, title and token count with each row', async () => {
    const userId = await newUser();
    const documentId = await insertDocument(userId, 'report.pdf');
    const versionId = await insertVersion(userId, documentId);
    await activate(documentId, versionId);
    await insertChunk(userId, versionId, { page: 4, embedding: QUERY });

    const [row] = await searchActiveChunks(userId, QUERY, 'x', K);

    expect(row).toMatchObject({
      documentId,
      versionId,
      title: 'report.pdf',
      page: 4,
      tokenCount: 5,
    });
  });
});

describe('hasReadyDocument', () => {
  it('is true only when the caller has a document with an active version', async () => {
    const [a, b] = [await newUser(), await newUser()];
    expect(await hasReadyDocument(a)).toBe(false);

    const pending = await insertDocument(a);
    await insertVersion(a, pending, { status: 'processing' });
    await activeDocument(b);
    expect(await hasReadyDocument(a)).toBe(false);

    await activeDocument(a);
    expect(await hasReadyDocument(a)).toBe(true);
  });
});
