import {
  DocumentResponse,
  DocumentsResponse,
  ErrorResponse,
  type DocumentItem,
} from '@chat/shared';
import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { pool } from '../src/db/pool';
import { createIngestionQueue } from '../src/ingestion/queue';
import { runJob } from '../src/ingestion/runJob';
import { captureLogs } from './helpers/captureLogs';
import { signedInUser, text, type Session } from './helpers/chat';
import {
  activate,
  insertChunk,
  insertCitation,
  insertDocument,
  insertTurn,
  insertVersion,
  rowCountsFor,
} from './helpers/fixtures';
import { chunksOf, ingestionDeps, VALID_SUMMARY, versionOf } from './helpers/ingestion';
import { recordingQueue } from './helpers/recordingQueue';
import { testApp } from './helpers/testApp';

type App = ReturnType<typeof testApp>;

const PDF = Buffer.from('%PDF-1.7\n1 0 obj\n<<>>\nendobj\n');
const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13]);

function upload(app: App, session: Session, bytes: Uint8Array, filename: string) {
  return request(app)
    .post('/api/documents')
    .set('Cookie', session.cookie)
    .attach('file', Buffer.from(bytes), filename);
}

function replace(app: App, session: Session, id: string, bytes: Uint8Array, filename: string) {
  return request(app)
    .post(`/api/documents/${id}/versions`)
    .set('Cookie', session.cookie)
    .attach('file', Buffer.from(bytes), filename);
}

function remove(app: App, session: Session, id: string) {
  return request(app).delete(`/api/documents/${id}`).set('Cookie', session.cookie);
}

async function list(app: App, session: Session): Promise<DocumentsResponse> {
  const res = await request(app).get('/api/documents').set('Cookie', session.cookie);
  expect(res.status).toBe(200);
  return DocumentsResponse.parse(res.body);
}

function accepted(res: request.Response): DocumentItem {
  expect(res.status).toBe(202);
  return DocumentResponse.parse(res.body).document;
}

function errorCode(res: request.Response): string {
  return ErrorResponse.parse(res.body).error.code;
}

async function documentIds(userId: string): Promise<string[]> {
  const { rows } = await pool.query<{ id: string }>('SELECT id FROM documents WHERE user_id = $1', [
    userId,
  ]);
  return rows.map((row) => row.id);
}

async function versionCount(documentId: string): Promise<number> {
  const { rows } = await pool.query<{ n: number }>(
    'SELECT count(*)::int AS n FROM document_versions WHERE document_id = $1',
    [documentId],
  );
  return rows[0]?.n ?? -1;
}

async function documentsWithVersions(userId: string, count: number): Promise<void> {
  await Promise.all(
    Array.from({ length: count }, async (_, i) => {
      const documentId = await insertDocument(userId, `existing-${i}.pdf`);
      await activate(documentId, await insertVersion(userId, documentId));
    }),
  );
}

async function markFailed(versionId: string): Promise<void> {
  await pool.query(
    `UPDATE document_versions SET status = 'failed', failure_reason = 'x' WHERE id = $1`,
    [versionId],
  );
}

function realQueue(summaries = 4) {
  const { deps } = ingestionDeps({
    llmScript: Array.from({ length: summaries }, () => VALID_SUMMARY),
  });
  return createIngestionQueue({ deps, maxPending: 20 });
}

describe('POST /api/documents: upload', () => {
  it('accepts a PDF as v1 processing, enqueues its bytes once, and lists it', async () => {
    const session = await signedInUser();
    const queue = recordingQueue();
    const app = testApp({}, { ingestion: queue });

    const item = accepted(await upload(app, session, PDF, 'Report.pdf'));
    expect(item.title).toBe('Report.pdf');
    expect(item.activeVersion).toBeNull();
    expect(item.latestVersion).toMatchObject({
      versionNo: 1,
      filename: 'Report.pdf',
      status: 'processing',
      failureReason: null,
    });

    expect(queue.jobs).toHaveLength(1);
    const [job] = queue.jobs;
    expect(job).toMatchObject({
      versionId: item.latestVersion.versionId,
      documentId: item.id,
      userId: session.userId,
      sourceType: 'pdf',
    });
    expect(Buffer.from(job?.bytes ?? []).equals(PDF)).toBe(true);

    expect((await list(app, session)).documents).toEqual([item]);
  });

  it('enqueues only after the version row has committed', async () => {
    const session = await signedInUser();
    let seen: Promise<string | null> = Promise.resolve(null);
    const queue = recordingQueue((job) => {
      seen = pool
        .query<{ status: string }>('SELECT status FROM document_versions WHERE id = $1', [
          job.versionId,
        ])
        .then(({ rows }) => rows[0]?.status ?? null);
    });
    accepted(await upload(testApp({}, { ingestion: queue }), session, PDF, 'a.pdf'));
    expect(await seen).toBe('processing');
  });

  it('cleans the filename and keeps UTF-8 names intact', async () => {
    const session = await signedInUser();
    const item = accepted(await upload(testApp(), session, text('x'), '../résumé notes.txt'));
    expect(item.title).toBe('résumé notes.txt');
  });
});

describe('POST /api/documents: refused uploads', () => {
  it('needs a file: none, or a non-multipart body → 400 FILE_REQUIRED', async () => {
    const session = await signedInUser();
    const queue = recordingQueue();
    const app = testApp({}, { ingestion: queue });

    const fieldOnly = await request(app)
      .post('/api/documents')
      .set('Cookie', session.cookie)
      .field('note', 'x');
    expect(fieldOnly.status).toBe(400);
    expect(errorCode(fieldOnly)).toBe('FILE_REQUIRED');

    const json = await request(app)
      .post('/api/documents')
      .set('Cookie', session.cookie)
      .send({ file: 'x' });
    expect(json.status).toBe(400);
    expect(errorCode(json)).toBe('FILE_REQUIRED');
    expect(queue.jobs).toHaveLength(0);
  });

  it('refuses an unexpected field or a second file with 400 VALIDATION_ERROR', async () => {
    const session = await signedInUser();
    const app = testApp();
    const wrongField = await request(app)
      .post('/api/documents')
      .set('Cookie', session.cookie)
      .attach('upload', PDF, 'a.pdf');
    expect(wrongField.status).toBe(400);
    expect(errorCode(wrongField)).toBe('VALIDATION_ERROR');

    const twoFiles = await request(app)
      .post('/api/documents')
      .set('Cookie', session.cookie)
      .attach('file', PDF, 'a.pdf')
      .attach('file', PDF, 'b.pdf');
    expect(twoFiles.status).toBe(400);
    expect(errorCode(twoFiles)).toBe('VALIDATION_ERROR');
    expect(await documentIds(session.userId)).toEqual([]);
  });

  it('refuses a file over MAX_UPLOAD_MB with 413 and stores nothing', async () => {
    const session = await signedInUser();
    const queue = recordingQueue();
    const app = testApp({ maxUploadMb: 25 }, { ingestion: queue });
    const big = Buffer.concat([PDF, Buffer.alloc(26 * 1024 * 1024, 0x20)]);
    const res = await upload(app, session, big, 'big.pdf');
    expect(res.status).toBe(413);
    expect(errorCode(res)).toBe('FILE_TOO_LARGE');
    expect(await documentIds(session.userId)).toEqual([]);
    expect(queue.jobs).toHaveLength(0);
  });

  it('refuses .docx and a PNG renamed .pdf with 415 and stores nothing', async () => {
    const session = await signedInUser();
    const queue = recordingQueue();
    const app = testApp({}, { ingestion: queue });
    for (const [bytes, name] of [
      [text('hello'), 'a.docx'],
      [PNG, 'a.pdf'],
    ] as const) {
      const res = await upload(app, session, bytes, name);
      expect(res.status).toBe(415);
      expect(errorCode(res)).toBe('UNSUPPORTED_FILE_TYPE');
    }
    expect(await documentIds(session.userId)).toEqual([]);
    expect(queue.jobs).toHaveLength(0);
  });

  it('refuses an empty file with 400 EMPTY_FILE', async () => {
    const session = await signedInUser();
    const res = await upload(testApp(), session, Buffer.from('  \n'), 'a.txt');
    expect(res.status).toBe(400);
    expect(errorCode(res)).toBe('EMPTY_FILE');
  });

  it('needs a session', async () => {
    const res = await request(testApp()).post('/api/documents').attach('file', PDF, 'a.pdf');
    expect(res.status).toBe(401);
  });
});

describe('document cap (DO3)', () => {
  it('refuses the 21st document with 409 DOCUMENT_LIMIT_REACHED, no rows and no job', async () => {
    const session = await signedInUser();
    await documentsWithVersions(session.userId, 20);
    const queue = recordingQueue();
    const res = await upload(testApp({}, { ingestion: queue }), session, PDF, 'one-more.pdf');
    expect(res.status).toBe(409);
    expect(errorCode(res)).toBe('DOCUMENT_LIMIT_REACHED');
    expect(await documentIds(session.userId)).toHaveLength(20);
    expect(queue.jobs).toHaveLength(0);
  });

  it('lets exactly one of two concurrent uploads take the last slot', async () => {
    const session = await signedInUser();
    await documentsWithVersions(session.userId, 19);
    const app = testApp();
    const results = await Promise.all([
      upload(app, session, PDF, 'a.pdf'),
      upload(app, session, PDF, 'b.pdf'),
    ]);
    expect(results.map((res) => res.status).sort()).toEqual([202, 409]);
    expect(await documentIds(session.userId)).toHaveLength(20);
  });
});

describe('POST /api/documents/:id/versions: replace (R3)', () => {
  it('adds v2 as processing while v1 stays active; refuses a second; allows a retry after failure', async () => {
    const session = await signedInUser();
    const documentId = await insertDocument(session.userId, 'contract.txt');
    const v1 = await insertVersion(session.userId, documentId);
    await activate(documentId, v1);
    const queue = recordingQueue();
    const app = testApp({}, { ingestion: queue });

    const v2 = accepted(await replace(app, session, documentId, text('v2'), 'contract-v2.txt'));
    expect(v2.title).toBe('contract.txt');
    expect(v2.activeVersion?.versionId).toBe(v1);
    expect(v2.latestVersion).toMatchObject({
      versionNo: 2,
      filename: 'contract-v2.txt',
      status: 'processing',
    });
    expect(queue.jobs.map((job) => job.versionId)).toEqual([v2.latestVersion.versionId]);

    const again = await replace(app, session, documentId, text('v3'), 'contract.txt');
    expect(again.status).toBe(409);
    expect(errorCode(again)).toBe('VERSION_IN_PROGRESS');
    expect(queue.jobs).toHaveLength(1);

    await markFailed(v2.latestVersion.versionId);
    const v3 = accepted(await replace(app, session, documentId, text('v3'), 'contract.txt'));
    expect(v3.latestVersion.versionNo).toBe(3);
    expect(v3.activeVersion?.versionId).toBe(v1);
  });

  it('runs end to end through the real pipeline: v1 ready with a summary, then v2 replaces it', async () => {
    const session = await signedInUser();
    const queue = realQueue();
    const app = testApp({}, { ingestion: queue });

    const first = accepted(
      await upload(app, session, text('The notice period is 30 days.'), 'contract.txt'),
    );
    await queue.idle();
    const [ready] = (await list(app, session)).documents;
    expect(ready?.activeVersion).toMatchObject({
      versionNo: 1,
      sourceType: 'txt',
      pageCount: null,
      summary: 'A short test document.',
    });
    expect(ready?.activeVersion?.suggestedQuestions).toHaveLength(3);
    expect(ready?.latestVersion.status).toBe('ready');

    accepted(
      await replace(app, session, first.id, text('The notice period is 60 days.'), 'contract.txt'),
    );
    await queue.idle();
    const [replaced] = (await list(app, session)).documents;
    expect(replaced?.activeVersion?.versionNo).toBe(2);
    expect(replaced?.latestVersion.versionId).toBe(replaced?.activeVersion?.versionId);
    expect(await chunksOf(first.latestVersion.versionId)).toEqual([]);
    expect((await chunksOf(replaced?.activeVersion?.versionId ?? '')).length).toBeGreaterThan(0);
  });
});

describe('isolation (R2, DO11)', () => {
  it("never lists, replaces or deletes another user's document; every miss is the same 404", async () => {
    const [a, b] = await Promise.all([signedInUser(), signedInUser()]);
    const queue = recordingQueue();
    const app = testApp({}, { ingestion: queue });
    const mine = accepted(await upload(app, a, PDF, 'a-private.pdf'));
    queue.jobs.length = 0;

    expect((await list(app, b)).documents).toEqual([]);

    const replaced = await replace(app, b, mine.id, PDF, 'b.pdf');
    expect(replaced.status).toBe(404);
    expect(await versionCount(mine.id)).toBe(1);
    expect(queue.jobs).toHaveLength(0);

    const deleted = await remove(app, b, mine.id);
    expect(deleted.status).toBe(404);
    expect(await documentIds(a.userId)).toEqual([mine.id]);

    const random = await remove(app, b, crypto.randomUUID());
    const malformed = await remove(app, b, 'not-a-uuid');
    const malformedReplace = await replace(app, b, 'not-a-uuid', PDF, 'b.pdf');
    expect([random.status, malformed.status, malformedReplace.status]).toEqual([404, 404, 404]);
    expect(deleted.text).toBe(random.text);
    expect(malformed.text).toBe(random.text);
    expect(errorCode(random)).toBe('NOT_FOUND');
  });
});

describe('DELETE /api/documents/:id (R6)', () => {
  it('removes every version, chunk, citation and citing turn, and keeps other turns', async () => {
    const session = await signedInUser();
    const userId = session.userId;
    const documentId = await insertDocument(userId, 'contract.pdf');
    const v1 = await insertVersion(userId, documentId, { versionNo: 1 });
    const v2 = await insertVersion(userId, documentId, { versionNo: 2 });
    await activate(documentId, v2);
    await insertChunk(userId, v2, { ordinal: 0 });
    await pool.query(
      `UPDATE document_versions SET summary = 'S', suggested_questions = '{"Q?"}' WHERE id = $1`,
      [v2],
    );
    const [citing1, citing2, other] = await Promise.all([
      insertTurn(userId),
      insertTurn(userId),
      insertTurn(userId, 'abstained'),
    ]);
    if (!citing1 || !citing2 || !other) throw new Error('turn fixture missing');
    await insertCitation(citing1, 1, userId, documentId, v1);
    await insertCitation(citing2, 1, userId, documentId, v2);

    const app = testApp();
    expect((await remove(app, session, documentId)).status).toBe(204);

    const { rows } = await pool.query<{ table: string; n: number }>(
      `SELECT 'documents' AS table, count(*)::int AS n FROM documents WHERE id = $1
       UNION ALL SELECT 'document_versions', count(*)::int FROM document_versions WHERE document_id = $1
       UNION ALL SELECT 'chunks', count(*)::int FROM chunks WHERE version_id = ANY($2::uuid[])
       UNION ALL SELECT 'citations', count(*)::int FROM citations WHERE document_id = $1`,
      [documentId, [v1, v2]],
    );
    expect(rows.every((row) => row.n === 0)).toBe(true);
    const turns = await pool.query<{ id: string }>('SELECT id FROM chat_turns WHERE user_id = $1', [
      userId,
    ]);
    expect(turns.rows.map((row) => row.id)).toEqual([other]);

    expect((await remove(app, session, documentId)).status).toBe(404);
  });

  it('leaves nothing behind when the document is deleted before its queued job runs', async () => {
    const session = await signedInUser();
    const queue = recordingQueue();
    const app = testApp({}, { ingestion: queue });
    const item = accepted(await upload(app, session, text('Some words to index.'), 'gone.txt'));
    expect((await remove(app, session, item.id)).status).toBe(204);

    const [job] = queue.jobs;
    if (!job) throw new Error('no job queued');
    await expect(runJob(job, ingestionDeps().deps)).resolves.toBeUndefined();
    expect(await versionOf(job.versionId)).toBeNull();
    expect(await chunksOf(job.versionId)).toEqual([]);
    expect(await documentIds(session.userId)).toEqual([]);
  });
});

describe('account deletion with documents (R6, extends 03)', () => {
  it("removes every row of the user's documents and chats and leaves another user's alone", async () => {
    const queue = realQueue();
    const app = testApp({}, { ingestion: queue });
    const agentA = request.agent(app);
    const credentials = { email: 'owner@x.com', password: 'password-123' };
    const signup = await agentA.post('/api/auth/signup').send(credentials);
    expect(signup.status).toBe(201);
    const b = await signedInUser();

    const docs: DocumentItem[] = [];
    for (const [body, name] of [
      ['Alpha document text.', 'alpha.txt'],
      ['Bravo document text.', 'bravo.md'],
    ] as const) {
      const res = await agentA.post('/api/documents').attach('file', Buffer.from(body), name);
      docs.push(accepted(res));
    }
    accepted(await upload(app, b, text('B owns this.'), 'b.txt'));
    await queue.idle();

    const { rows } = await pool.query<{ id: string }>('SELECT id FROM users WHERE email = $1', [
      credentials.email,
    ]);
    const userA = rows[0]?.id ?? '';
    const turn = await insertTurn(userA);
    for (const doc of docs) {
      await insertCitation(turn, docs.indexOf(doc) + 1, userA, doc.id, doc.latestVersion.versionId);
    }
    const before = await rowCountsFor(userA);
    expect(before.chunks).toBeGreaterThan(0);
    expect(before.citations).toBe(2);
    const bBefore = await rowCountsFor(b.userId);

    const res = await agentA.delete('/api/auth/account').send({ password: credentials.password });
    expect(res.status).toBe(204);
    expect(await rowCountsFor(userA)).toEqual({
      users: 0,
      documents: 0,
      document_versions: 0,
      chunks: 0,
      chat_turns: 0,
      citations: 0,
    });
    expect(await rowCountsFor(b.userId)).toEqual(bBefore);
  });
});

describe('GET /api/documents', () => {
  it('returns schema-valid items newest first with the server limits', async () => {
    const session = await signedInUser();
    const app = testApp({ maxDocumentsPerUser: 20, maxUploadMb: 25 });
    const older = accepted(await upload(app, session, PDF, 'older.pdf'));
    const newer = accepted(await upload(app, session, text('x'), 'newer.txt'));
    const body = await list(app, session);
    expect(body.limits).toEqual({ maxDocuments: 20, maxUploadMb: 25 });
    expect(body.documents.map((doc) => doc.id)).toEqual([newer.id, older.id]);
  });
});

describe('a row that breaks the contract', () => {
  it('is a 500 INTERNAL, not a 400 blamed on the client', async () => {
    const session = await signedInUser();
    const documentId = await insertDocument(session.userId, 'a.pdf');
    const versionId = await insertVersion(session.userId, documentId);
    await activate(documentId, versionId);
    await pool.query('UPDATE document_versions SET completed_at = NULL WHERE id = $1', [versionId]);
    const res = await request(testApp()).get('/api/documents').set('Cookie', session.cookie);
    expect(res.status).toBe(500);
    expect(errorCode(res)).toBe('INTERNAL');
  });
});

describe('logging (DO14)', () => {
  it('never logs the filename or the file content', async () => {
    const session = await signedInUser();
    const queue = realQueue();
    const app = testApp({}, { ingestion: queue });
    const logs = captureLogs();
    try {
      accepted(await upload(app, session, text('TOPSECRET contents here.'), 'secret-name.txt'));
      await queue.idle();
    } finally {
      logs.stop();
    }
    expect(logs.lines.length).toBeGreaterThan(0);
    expect(logs.lines.some((line) => line.includes('document version uploaded'))).toBe(true);
    for (const line of logs.lines) {
      expect(line).not.toContain('secret-name');
      expect(line).not.toContain('TOPSECRET');
    }
  });
});
