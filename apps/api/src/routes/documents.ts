import type { DocumentResponse, DocumentsResponse } from '@chat/shared';
import { Router } from 'express';
import { z } from 'zod';
import type { Config } from '../config';
import type { IngestionQueue } from '../ingestion/queue';
import { currentUser, requireAuth } from '../middleware/requireAuth';
import { uploadedFile, uploadFile } from '../middleware/uploadFile';
import {
  deleteDocument,
  documentNotFound,
  listDocuments,
  replaceDocument,
  uploadDocument,
  type DocumentsDeps,
} from '../services/documentsService';

const DocumentId = z.uuid();

export function documentsRouter(config: Config, queue: IngestionQueue): Router {
  const router = Router();
  const authenticated = requireAuth(config);
  const upload = uploadFile(config);
  const deps: DocumentsDeps = {
    queue,
    limits: { maxDocuments: config.maxDocumentsPerUser, maxUploadMb: config.maxUploadMb },
  };

  // Before any SQL or upload parsing: a malformed id is the same 404 as someone else's id (04 DO11).
  router.param('id', (_req, _res, next, id) => {
    next(DocumentId.safeParse(id).success ? undefined : documentNotFound());
  });

  router.get('/', authenticated, async (req, res) => {
    res.json((await listDocuments(currentUser(req).id, deps.limits)) satisfies DocumentsResponse);
  });

  router.post('/', authenticated, upload, async (req, res) => {
    const document = await uploadDocument(currentUser(req).id, uploadedFile(req), deps);
    res.status(202).json({ document } satisfies DocumentResponse);
  });

  router.post('/:id/versions', authenticated, upload, async (req, res) => {
    const userId = currentUser(req).id;
    const document = await replaceDocument(userId, req.params.id, uploadedFile(req), deps);
    res.status(202).json({ document } satisfies DocumentResponse);
  });

  router.delete('/:id', authenticated, async (req, res) => {
    await deleteDocument(currentUser(req).id, req.params.id);
    res.status(204).end();
  });

  return router;
}
