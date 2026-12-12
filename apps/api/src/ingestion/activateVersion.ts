import { withTransaction } from '../db/withTransaction';
import type { NewChunk } from '../repositories/chunksRepo';
import type { ReadyFields } from '../repositories/versionsRepo';
import type { IngestionRepos } from './repos';

export type Activation = {
  userId: string;
  documentId: string;
  versionId: string;
  chunks: NewChunk[];
  ready: ReadyFields;
};

export function activateVersion(
  activation: Activation,
  repos: IngestionRepos,
): Promise<'activated' | 'gone'> {
  const { userId, documentId, versionId } = activation;
  return withTransaction(async (client) => {
    const document = await repos.lockForActivation(userId, documentId, client);
    if (!document) return 'gone';
    if (!(await repos.markReady(userId, versionId, activation.ready, client))) return 'gone';
    await repos.insertChunks(userId, versionId, activation.chunks, client);
    if (!(await repos.setActiveVersion(userId, documentId, versionId, client))) {
      throw new Error('locked document row disappeared during activation');
    }
    const previous = document.activeVersionId;
    if (previous && previous !== versionId) {
      await repos.deleteChunksForVersion(userId, previous, client);
    }
    return 'activated';
  });
}
