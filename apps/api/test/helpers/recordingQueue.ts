import type { IngestionQueue } from '../../src/ingestion/queue';
import type { IngestionJob } from '../../src/ingestion/runJob';

export type RecordingQueue = IngestionQueue & { jobs: IngestionJob[] };

export function recordingQueue(onEnqueue?: (job: IngestionJob) => void): RecordingQueue {
  const jobs: IngestionJob[] = [];
  return {
    jobs,
    enqueue(job) {
      jobs.push(job);
      onEnqueue?.(job);
    },
    idle: () => Promise.resolve(),
  };
}
