import pg from 'pg';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { failureText } from '../../src/ingestion/failures';
import { runJob } from '../../src/ingestion/runJob';
import { LlmBusyError } from '../../src/providers/llm/errors';
import { summaryPrompt, UNTRUSTED_DATA_RULE } from '../../src/rag/prompts';
import { deleteWithCitingTurns } from '../../src/repositories/documentsRepo';
import { captureLogs } from '../helpers/captureLogs';
import { rowCountsFor } from '../helpers/fixtures';
import {
  activeVersionOf,
  chunksOf,
  ingestionDeps,
  newUser,
  processingJob,
  readFixture,
  TEST_SETTINGS,
  versionOf,
} from '../helpers/ingestion';
import { fixturePdfs, TABLE_HEADER, TABLE_ROWS } from '../fixtures/makePdf';

const pdfs = fixturePdfs();
const limits = { maxPdfPages: TEST_SETTINGS.maxPdfPages };
const text = (value: string): Uint8Array => new TextEncoder().encode(value);
const lines = (content: string): string[] => content.split('\n');

afterEach(() => {
  vi.restoreAllMocks();
});

describe('runJob: parsing and chunking', () => {
  it('keeps page numbers for a two-page PDF', async () => {
    const userId = await newUser();
    const job = await processingJob(userId, 'pdf', pdfs.text2Pages);
    await runJob(job, ingestionDeps().deps);

    const version = await versionOf(job.versionId);
    const chunks = await chunksOf(job.versionId);
    expect(version?.status).toBe('ready');
    expect(version?.pageCount).toBe(2);
    const alpha = chunks.filter((chunk) => chunk.content.includes('ALPHA-ONE'));
    const bravo = chunks.filter((chunk) => chunk.content.includes('BRAVO-TWO'));
    expect(alpha.length).toBeGreaterThan(0);
    expect(alpha.every((chunk) => chunk.page === 1)).toBe(true);
    expect(bravo.every((chunk) => chunk.page === 2)).toBe(true);
    expect(
      chunks.some(
        (chunk) => chunk.content.includes('ALPHA-ONE') && chunk.content.includes('BRAVO-TWO'),
      ),
    ).toBe(false);
  });

  it('stores table rows whole, joined with " | "', async () => {
    const userId = await newUser();
    const job = await processingJob(userId, 'pdf', pdfs.table);
    await runJob(job, ingestionDeps().deps);

    const chunkLines = (await chunksOf(job.versionId)).flatMap((chunk) => lines(chunk.content));
    expect(chunkLines).toContain('Q3 2024 | 4.2M | 12%');
    for (const row of TABLE_ROWS) expect(chunkLines).toContain(row.join(' | '));
  });

  it('repeats the table header on a chunk that starts mid-table', async () => {
    const userId = await newUser();
    const job = await processingJob(userId, 'pdf', pdfs.table);
    await runJob(job, ingestionDeps({ settings: { chunkTokens: 40, chunkOverlapTokens: 5 } }).deps);

    const header = TABLE_HEADER.join(' | ');
    const startingWithHeader = (await chunksOf(job.versionId)).filter(
      (chunk) => lines(chunk.content)[0] === header,
    );
    expect(startingWithHeader.length).toBeGreaterThanOrEqual(2);
  });

  it('ingests markdown with null pages and rebuilt table rows', async () => {
    const userId = await newUser();
    const job = await processingJob(userId, 'md', readFixture('notes.md'));
    await runJob(job, ingestionDeps().deps);

    const chunks = await chunksOf(job.versionId);
    expect((await versionOf(job.versionId))?.status).toBe('ready');
    expect(chunks.every((chunk) => chunk.page === null)).toBe(true);
    expect(chunks.flatMap((chunk) => lines(chunk.content))).toContain('Annual | 24 | 5');
  });
});

describe('runJob: failures', () => {
  it.each([
    ['scanned', pdfs.scanned, 'NO_TEXT_LAYER'],
    ['encrypted', pdfs.encrypted, 'ENCRYPTED'],
    ['corrupt', pdfs.corrupt, 'UNREADABLE'],
  ] as const)(
    'fails a %s PDF with its reason, no chunks and no LLM call',
    async (_, bytes, code) => {
      const userId = await newUser();
      const job = await processingJob(userId, 'pdf', bytes);
      const { deps, llm } = ingestionDeps();
      await runJob(job, deps);

      const version = await versionOf(job.versionId);
      expect(version?.status).toBe('failed');
      expect(version?.failureReason).toBe(failureText(code, limits));
      expect(version?.completedAt).not.toBeNull();
      expect(await chunksOf(job.versionId)).toHaveLength(0);
      expect(llm.calls).toHaveLength(0);
    },
  );

  it('fails a PDF over MAX_PDF_PAGES', async () => {
    const userId = await newUser();
    const job = await processingJob(userId, 'pdf', pdfs.text2Pages);
    await runJob(job, ingestionDeps({ settings: { maxPdfPages: 1 } }).deps);

    expect((await versionOf(job.versionId))?.failureReason).toBe(
      failureText('TOO_MANY_PAGES', { maxPdfPages: 1 }),
    );
  });

  it('stores the INTERNAL text, never the raw error, and logs only the error class', async () => {
    const userId = await newUser();
    const job = await processingJob(userId, 'txt', text('Some ordinary text for the document.'));
    const logs = captureLogs();
    const { deps } = ingestionDeps({
      repos: {
        setActiveVersion: () => Promise.reject(new Error('relation chunks password=x')),
      },
    });
    await runJob(job, deps);
    logs.stop();

    expect((await versionOf(job.versionId))?.failureReason).toBe(failureText('INTERNAL', limits));
    expect(logs.lines.join('\n')).not.toContain('password=x');
    expect(logs.lines.some((line) => line.includes('"errorClass":"Error"'))).toBe(true);
  });
});

describe('runJob: activation (R3)', () => {
  it('activates a replacement and deletes the previous version’s chunks', async () => {
    const userId = await newUser();
    const v1 = await processingJob(userId, 'pdf', pdfs.text2Pages);
    await runJob(v1, ingestionDeps().deps);
    const v2 = await processingJob(userId, 'pdf', pdfs.table, {
      documentId: v1.documentId,
      versionNo: 2,
    });
    await runJob(v2, ingestionDeps().deps);

    expect(await activeVersionOf(v1.documentId)).toBe(v2.versionId);
    expect(await chunksOf(v1.versionId)).toHaveLength(0);
    expect((await chunksOf(v2.versionId)).length).toBeGreaterThan(0);
    expect((await versionOf(v1.versionId))?.status).toBe('ready');
  });

  it('keeps v1 intact and v2 empty while v2 is still processing', async () => {
    const userId = await newUser();
    const v1 = await processingJob(userId, 'pdf', pdfs.text2Pages);
    await runJob(v1, ingestionDeps().deps);
    const v1Chunks = await chunksOf(v1.versionId);
    const v2 = await processingJob(userId, 'pdf', pdfs.table, {
      documentId: v1.documentId,
      versionNo: 2,
    });
    const { deps, embedder } = ingestionDeps();
    const hold = embedder.holdNextDocuments();
    const running = runJob(v2, deps);
    await hold.reached;

    expect(await chunksOf(v2.versionId)).toHaveLength(0);
    expect(await chunksOf(v1.versionId)).toEqual(v1Chunks);
    expect(await activeVersionOf(v1.documentId)).toBe(v1.versionId);

    hold.release();
    await running;
  });

  it('rolls back the chunk insert when activation fails part-way', async () => {
    const userId = await newUser();
    const v1 = await processingJob(userId, 'pdf', pdfs.text2Pages);
    await runJob(v1, ingestionDeps().deps);
    const v1ChunkCount = (await chunksOf(v1.versionId)).length;
    const v2 = await processingJob(userId, 'pdf', pdfs.table, {
      documentId: v1.documentId,
      versionNo: 2,
    });
    const { deps } = ingestionDeps({
      repos: { setActiveVersion: () => Promise.reject(new Error('forced')) },
    });
    await runJob(v2, deps);

    expect(await activeVersionOf(v1.documentId)).toBe(v1.versionId);
    expect(await chunksOf(v1.versionId)).toHaveLength(v1ChunkCount);
    expect(await chunksOf(v2.versionId)).toHaveLength(0);
    const v2Row = await versionOf(v2.versionId);
    expect(v2Row?.status).toBe('failed');
    expect(v2Row?.failureReason).toBe(failureText('INTERNAL', limits));
  });

  it('keeps the old version active when a replacement fails', async () => {
    const userId = await newUser();
    const v1 = await processingJob(userId, 'pdf', pdfs.text2Pages);
    await runJob(v1, ingestionDeps().deps);
    const v1ChunkCount = (await chunksOf(v1.versionId)).length;
    const v2 = await processingJob(userId, 'pdf', pdfs.scanned, {
      documentId: v1.documentId,
      versionNo: 2,
    });
    await runJob(v2, ingestionDeps().deps);

    expect((await versionOf(v2.versionId))?.status).toBe('failed');
    expect(await activeVersionOf(v1.documentId)).toBe(v1.versionId);
    expect(await chunksOf(v1.versionId)).toHaveLength(v1ChunkCount);
  });
});

describe('runJob: deleted mid-job (I17)', () => {
  it('stops quietly when the document is deleted during embedding', async () => {
    const userId = await newUser();
    const job = await processingJob(userId, 'pdf', pdfs.text2Pages);
    const { deps, embedder, llm } = ingestionDeps();
    const hold = embedder.holdNextDocuments();
    const logs = captureLogs();
    const running = runJob(job, deps);
    await hold.reached;
    await deleteWithCitingTurns(userId, job.documentId);
    hold.release();

    await expect(running).resolves.toBeUndefined();
    logs.stop();
    expect(logs.lines.some((line) => line.includes('"level":"error"'))).toBe(false);
    expect(llm.calls).toHaveLength(0);
    const counts = await rowCountsFor(userId);
    expect(counts.documents + counts.document_versions + counts.chunks).toBe(0);
  });
});

describe('runJob: summary (R5)', () => {
  it('stores the summary and suggested questions', async () => {
    const userId = await newUser();
    const job = await processingJob(userId, 'md', readFixture('notes.md'));
    await runJob(job, ingestionDeps().deps);

    const version = await versionOf(job.versionId);
    expect(version?.summary).toBe('A short test document.');
    expect(version?.suggestedQuestions.length).toBeGreaterThanOrEqual(3);
    expect(version?.suggestedQuestions.length).toBeLessThanOrEqual(5);
  });

  it('still becomes ready, without a summary, when the LLM stays busy', async () => {
    const userId = await newUser();
    const job = await processingJob(userId, 'md', readFixture('notes.md'));
    const busy = new LlmBusyError(0);
    const { deps, llm } = ingestionDeps({ llmScript: [busy, busy, busy] });
    await runJob(job, deps);

    const version = await versionOf(job.versionId);
    expect(version?.status).toBe('ready');
    expect(version?.summary).toBeNull();
    expect(version?.suggestedQuestions).toEqual([]);
    expect(llm.calls).toHaveLength(3);
  });

  it('sends document text to the LLM only inside the document block', async () => {
    const userId = await newUser();
    const source = readFixture('notes.md').toString('utf8');
    const job = await processingJob(userId, 'md', text(source), { title: 'notes.md' });
    const { deps, llm } = ingestionDeps();
    await runJob(job, deps);

    const call = llm.calls[0];
    const user = call?.user ?? '';
    const inside = user.slice(user.indexOf('<document>'), user.indexOf('</document>'));
    const outside = user.replace(inside, '') + (call?.system ?? '');
    const template = summaryPrompt({ title: '', text: '' });
    const wordsOf = (value: string): string[] => value.toLowerCase().split(/\W+/).filter(Boolean);
    const templateWords = new Set(wordsOf(`${template.system} ${template.user}`));

    expect(call?.system).toContain(UNTRUSTED_DATA_RULE);
    for (const word of source.split(/\W+/).filter(Boolean)) expect(inside).toContain(word);
    for (const word of wordsOf(outside)) expect(templateWords).toContain(word);
  });

  it('keeps one closing tag when the document tries to close its own block', async () => {
    const userId = await newUser();
    const job = await processingJob(userId, 'txt', readFixture('injection.txt'));
    const { deps, llm } = ingestionDeps();
    await runJob(job, deps);

    expect(llm.calls[0]?.user.match(/<\/document\s*>/gi)).toHaveLength(1);
  });
});

describe('runJob: embeddings, SQL and logs', () => {
  it('embeds title + newline + content but stores content alone', async () => {
    const userId = await newUser();
    const job = await processingJob(userId, 'md', readFixture('notes.md'), { title: 'notes.md' });
    const { deps, embedder } = ingestionDeps();
    await runJob(job, deps);

    const inputs = embedder.documentInputs.flat();
    expect(inputs.length).toBeGreaterThan(0);
    expect(inputs.every((input) => input.startsWith('notes.md\n'))).toBe(true);
    const chunks = await chunksOf(job.versionId);
    expect(chunks.some((chunk) => chunk.content.startsWith('notes.md'))).toBe(false);
  });

  it('inserts 50 chunks with one INSERT statement', async () => {
    const userId = await newUser();
    const paragraph = (i: number): string =>
      Array.from({ length: 60 }, (_, w) => `p${i}w${w}`).join(' ');
    const source = Array.from({ length: 50 }, (_, i) => paragraph(i)).join('\n\n');
    const job = await processingJob(userId, 'txt', text(source));
    const query = vi.spyOn(pg.Client.prototype, 'query');
    await runJob(job, ingestionDeps({ settings: { chunkTokens: 100 } }).deps);

    expect(await chunksOf(job.versionId)).toHaveLength(50);
    const inserts = query.mock.calls.filter(
      ([sql]) => typeof sql === 'string' && sql.includes('INSERT INTO chunks'),
    );
    expect(inserts).toHaveLength(1);
  });

  it('never logs document text or the title', async () => {
    const userId = await newUser();
    const job = await processingJob(
      userId,
      'txt',
      text('The launch code is TOPSECRET and nobody knows it.'),
      {
        title: 'secret-name.txt',
      },
    );
    const logs = captureLogs();
    await runJob(job, ingestionDeps().deps);
    logs.stop();

    const output = logs.lines.join('\n');
    expect(output).not.toContain('TOPSECRET');
    expect(output).not.toContain('secret-name');
  });

  it('logs one start and one end line with the outcome and summary state', async () => {
    const userId = await newUser();
    const job = await processingJob(userId, 'pdf', pdfs.text2Pages);
    const logs = captureLogs();
    await runJob(job, ingestionDeps().deps);
    logs.stop();

    const entries = logs.lines.map((line) => JSON.parse(line) as Record<string, unknown>);
    const end = entries.find((entry) => entry.msg === 'ingestion finished');
    expect(entries.filter((entry) => entry.msg === 'ingestion started')).toHaveLength(1);
    expect(end).toMatchObject({
      versionId: job.versionId,
      documentId: job.documentId,
      sourceType: 'pdf',
      sizeBytes: pdfs.text2Pages.byteLength,
      pages: 2,
      outcome: 'ready',
      summary: 'ok',
    });
    expect(end?.chunks).toEqual(expect.any(Number));
    expect(end?.durationMs).toEqual(expect.any(Number));
  });
});
