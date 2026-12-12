import * as chunksRepo from '../repositories/chunksRepo';
import * as documentsRepo from '../repositories/documentsRepo';
import * as versionsRepo from '../repositories/versionsRepo';

export const ingestionRepos = {
  findProcessing: versionsRepo.findProcessing,
  markReady: versionsRepo.markReady,
  markFailed: versionsRepo.markFailed,
  lockForActivation: documentsRepo.lockForActivation,
  setActiveVersion: documentsRepo.setActiveVersion,
  insertChunks: chunksRepo.insertMany,
  deleteChunksForVersion: chunksRepo.deleteForVersion,
};

export type IngestionRepos = typeof ingestionRepos;
