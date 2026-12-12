import type { ActiveVersion, DocumentItem, LatestVersion } from '@chat/shared';

let counter = 0;

function uuid(): string {
  counter += 1;
  return `00000000-0000-4000-8000-${String(counter).padStart(12, '0')}`;
}

export function activeVersion(overrides: Partial<ActiveVersion> = {}): ActiveVersion {
  return {
    versionId: uuid(),
    versionNo: 1,
    filename: 'report.pdf',
    sourceType: 'pdf',
    pageCount: 3,
    summary: 'A short summary.',
    suggestedQuestions: ['What is the total?'],
    readyAt: '2026-12-12T10:00:00.000Z',
    ...overrides,
  };
}

export function latestVersion(overrides: Partial<LatestVersion> = {}): LatestVersion {
  return {
    versionId: uuid(),
    versionNo: 1,
    filename: 'report.pdf',
    status: 'processing',
    failureReason: null,
    createdAt: '2026-12-12T10:00:00.000Z',
    ...overrides,
  };
}

export function readyDocument(overrides: Partial<DocumentItem> = {}): DocumentItem {
  const active = activeVersion();
  return {
    id: uuid(),
    title: 'report.pdf',
    createdAt: '2026-12-12T10:00:00.000Z',
    activeVersion: active,
    latestVersion: latestVersion({
      versionId: active.versionId,
      versionNo: active.versionNo,
      filename: active.filename,
      status: 'ready',
    }),
    ...overrides,
  };
}

export function processingDocument(overrides: Partial<DocumentItem> = {}): DocumentItem {
  return {
    id: uuid(),
    title: 'report.pdf',
    createdAt: '2026-12-12T10:00:00.000Z',
    activeVersion: null,
    latestVersion: latestVersion(),
    ...overrides,
  };
}

export const LIMITS = { maxDocuments: 20, maxUploadMb: 25 };
