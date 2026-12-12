import { describe, expect, it } from 'vitest';
import { failureText } from '../../src/ingestion/failures';
import { createIngestionQueue } from '../../src/ingestion/queue';
import { insertDocument } from '../helpers/fixtures';
import {
  ingestionDeps,
  newUser,
  processingJob,
  TEST_SETTINGS,
  VALID_SUMMARY,
  versionOf,
} from '../helpers/ingestion';

const text = (value: string): Uint8Array => new TextEncoder().encode(value);

async function waitFor(condition: () => Promise<boolean>, timeoutMs = 2000): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  while (!(await condition())) {
    if (Date.now() > deadline) throw new Error('condition not met in time');
    await new Promise((resolve) => setTimeout(resolve, 10));
  }
}

describe('ingestion queue (I1)', () => {
  it('runs one job at a time and fails a job that finds the queue full', async () => {
    const userId = await newUser();
    const jobs = await Promise.all(
      [1, 2, 3].map(async (n) =>
        processingJob(userId, 'txt', text(`Document number ${n} has some text.`), {
          documentId: await insertDocument(userId, `doc-${n}`),
        }),
      ),
    );
    const { deps, embedder } = ingestionDeps({
      llmScript: [VALID_SUMMARY, VALID_SUMMARY, VALID_SUMMARY],
    });
    const queue = createIngestionQueue({ deps, maxPending: 1 });
    const hold = embedder.holdNextDocuments();

    const [first, second, third] = jobs;
    if (!first || !second || !third) throw new Error('jobs missing');
    queue.enqueue(first);
    await hold.reached;
    queue.enqueue(second);
    queue.enqueue(third);
    await waitFor(async () => (await versionOf(third.versionId))?.status === 'failed');
    expect((await versionOf(third.versionId))?.failureReason).toBe(
      failureText('QUEUE_FULL', { maxPdfPages: TEST_SETTINGS.maxPdfPages }),
    );
    expect((await versionOf(second.versionId))?.status).toBe('processing');

    hold.release();
    await queue.idle();
    expect((await versionOf(first.versionId))?.status).toBe('ready');
    expect((await versionOf(second.versionId))?.status).toBe('ready');
    expect(embedder.maxConcurrentDocuments).toBe(1);
    const embedded = embedder.documentInputs.flat();
    expect(embedded.filter((input) => input.includes('number 1'))).toHaveLength(1);
    expect(embedded.filter((input) => input.includes('number 3'))).toHaveLength(0);
  });

  it('never throws from enqueue, even when a job fails', async () => {
    const userId = await newUser();
    const job = await processingJob(userId, 'pdf', text('%PDF-1.7 not really'));
    const queue = createIngestionQueue({ deps: ingestionDeps().deps, maxPending: 5 });

    expect(() => queue.enqueue(job)).not.toThrow();
    await queue.idle();
    expect((await versionOf(job.versionId))?.status).toBe('failed');
  });
});
