import { DocumentItem, type DocumentLimits, type DocumentsResponse } from '@chat/shared';
import { withTransaction } from '../db/withTransaction';
import type { IngestionQueue } from '../ingestion/queue';
import { AppError } from '../lib/appError';
import { logger } from '../lib/logger';
import { shapeResponse } from '../lib/shapeResponse';
import { inspectUpload } from '../lib/uploads/inspectUpload';
import type { UploadedFile } from '../middleware/uploadFile';
import * as documentsRepo from '../repositories/documentsRepo';
import type { DocumentRow } from '../repositories/documentsRepo';
import * as versionsRepo from '../repositories/versionsRepo';
import type { NewVersion } from '../repositories/versionsRepo';

export type DocumentsDeps = { queue: IngestionQueue; limits: DocumentLimits };

export const documentNotFound = () => new AppError(404, 'NOT_FOUND', 'Document not found');

type Created = { documentId: string; versionId: string };

function toDocumentItem(row: DocumentRow): DocumentItem {
  return shapeResponse(
    DocumentItem,
    {
      id: row.id,
      title: row.title,
      createdAt: row.createdAt.toISOString(),
      activeVersion:
        row.activeVersionId === null
          ? null
          : {
              versionId: row.activeVersionId,
              versionNo: row.activeVersionNo,
              filename: row.activeFilename,
              sourceType: row.activeSourceType,
              pageCount: row.activePageCount,
              summary: row.activeSummary,
              suggestedQuestions: row.activeQuestions,
              readyAt: row.activeReadyAt?.toISOString(),
            },
      latestVersion: {
        versionId: row.latestVersionId,
        versionNo: row.latestVersionNo,
        filename: row.latestFilename,
        status: row.latestStatus,
        failureReason: row.latestFailureReason,
        createdAt: row.latestCreatedAt.toISOString(),
      },
    },
    'document',
  );
}

function inspect(file: UploadedFile): NewVersion {
  const { sourceType, filename } = inspectUpload(file.bytes, file.originalName);
  return { filename, sourceType, sizeBytes: file.bytes.byteLength };
}

// Called only after the version row has committed, so the job can always see it (04 DO8).
async function startIngestion(
  userId: string,
  created: Created,
  version: NewVersion,
  file: UploadedFile,
  deps: DocumentsDeps,
): Promise<DocumentItem> {
  deps.queue.enqueue({ ...created, userId, sourceType: version.sourceType, bytes: file.bytes });
  logger.info('document version uploaded', {
    ...created,
    sourceType: version.sourceType,
    sizeBytes: version.sizeBytes,
  });
  const [row] = await documentsRepo.findItems(userId, {
    documentId: created.documentId,
    limit: 1,
  });
  if (!row) throw documentNotFound();
  return toDocumentItem(row);
}

export async function listDocuments(
  userId: string,
  limits: DocumentLimits,
): Promise<DocumentsResponse> {
  const rows = await documentsRepo.findItems(userId, { limit: limits.maxDocuments });
  return { documents: rows.map(toDocumentItem), limits };
}

export async function uploadDocument(
  userId: string,
  file: UploadedFile,
  deps: DocumentsDeps,
): Promise<DocumentItem> {
  const version = inspect(file);
  const created = await withTransaction(async (client): Promise<Created> => {
    const count = await documentsRepo.lockUserAndCount(userId, client);
    if (count === null) throw new AppError(401, 'UNAUTHENTICATED', 'Not signed in');
    if (count >= deps.limits.maxDocuments) {
      throw new AppError(409, 'DOCUMENT_LIMIT_REACHED', 'Document limit reached');
    }
    const documentId = await documentsRepo.insert(userId, version.filename, client);
    const versionId =
      documentId && (await versionsRepo.insertFirst(userId, documentId, version, client));
    if (!documentId || !versionId) throw new Error('document insert returned no row');
    return { documentId, versionId };
  });
  return startIngestion(userId, created, version, file, deps);
}

export async function replaceDocument(
  userId: string,
  documentId: string,
  file: UploadedFile,
  deps: DocumentsDeps,
): Promise<DocumentItem> {
  const version = inspect(file);
  const versionId = await versionsRepo.insertNext(userId, documentId, version);
  if (!versionId) {
    if (await documentsRepo.exists(userId, documentId)) {
      throw new AppError(409, 'VERSION_IN_PROGRESS', 'A version is still processing');
    }
    throw documentNotFound();
  }
  return startIngestion(userId, { documentId, versionId }, version, file, deps);
}

export async function deleteDocument(userId: string, documentId: string): Promise<void> {
  const deleted = await withTransaction(async (client) => {
    // Lock first: the delete's snapshot must start after any chat turn citing this document has committed.
    await documentsRepo.lockDocument(userId, documentId, client);
    return documentsRepo.deleteWithCitingTurns(userId, documentId, client);
  });
  if (!deleted) throw documentNotFound();
}
