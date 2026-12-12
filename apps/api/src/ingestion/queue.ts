import { describeError } from '../lib/describeError';
import { logger } from '../lib/logger';
import { failureText } from './failures';
import { ingestionRepos } from './repos';
import { runJob, type IngestionDeps, type IngestionJob } from './runJob';

export type IngestionQueue = {
  enqueue(job: IngestionJob): void;
  idle(): Promise<void>;
};

export function createIngestionQueue({
  deps,
  maxPending,
}: {
  deps: IngestionDeps;
  maxPending: number;
}): IngestionQueue {
  const markFailed = deps.repos?.markFailed ?? ingestionRepos.markFailed;
  const pending: IngestionJob[] = [];
  const rejections = new Set<Promise<void>>();
  let running: Promise<void> | null = null;

  function startNext(): void {
    if (running) return;
    const job = pending.shift();
    if (!job) return;
    running = runJob(job, deps)
      .catch((error: unknown) => {
        logger.error('ingestion job crashed', {
          versionId: job.versionId,
          ...describeError(error),
        });
      })
      .finally(() => {
        running = null;
        startNext();
      });
  }

  function rejectQueueFull(job: IngestionJob): void {
    const rejection = markFailed(
      job.userId,
      job.versionId,
      failureText('QUEUE_FULL', deps.settings),
    )
      .then(() => {
        logger.info('ingestion rejected', { versionId: job.versionId, outcome: 'QUEUE_FULL' });
      })
      .catch((error: unknown) => {
        logger.error('ingestion rejection failed', {
          versionId: job.versionId,
          ...describeError(error),
        });
      })
      .finally(() => rejections.delete(rejection));
    rejections.add(rejection);
  }

  return {
    enqueue(job) {
      if (pending.length >= maxPending) {
        rejectQueueFull(job);
        return;
      }
      pending.push(job);
      startNext();
    },
    async idle() {
      while (running || rejections.size > 0) {
        await Promise.allSettled([running, ...rejections]);
      }
    },
  };
}
