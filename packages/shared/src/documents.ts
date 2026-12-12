import { z } from 'zod';

export const VersionStatus = z.enum(['processing', 'ready', 'failed']);
export type VersionStatus = z.infer<typeof VersionStatus>;

export const SourceType = z.enum(['pdf', 'txt', 'md']);
export type SourceType = z.infer<typeof SourceType>;

const EXTENSION_TYPES: Readonly<Record<string, SourceType>> = {
  pdf: 'pdf',
  txt: 'txt',
  md: 'md',
  markdown: 'md',
};

export const UPLOAD_ACCEPT = Object.keys(EXTENSION_TYPES)
  .map((extension) => `.${extension}`)
  .join(',');

export function sourceTypeForFilename(filename: string): SourceType | null {
  const dot = filename.lastIndexOf('.');
  if (dot < 0) return null;
  return EXTENSION_TYPES[filename.slice(dot + 1).toLowerCase()] ?? null;
}

const timestamp = z.iso.datetime({ offset: true });

export const ActiveVersion = z.object({
  versionId: z.uuid(),
  versionNo: z.number().int().min(1),
  filename: z.string(),
  sourceType: SourceType,
  pageCount: z.number().int().min(1).nullable(),
  summary: z.string().nullable(),
  suggestedQuestions: z.array(z.string()),
  readyAt: timestamp,
});
export type ActiveVersion = z.infer<typeof ActiveVersion>;

export const LatestVersion = z.object({
  versionId: z.uuid(),
  versionNo: z.number().int().min(1),
  filename: z.string(),
  status: VersionStatus,
  failureReason: z.string().nullable(),
  createdAt: timestamp,
});
export type LatestVersion = z.infer<typeof LatestVersion>;

export const DocumentItem = z.object({
  id: z.uuid(),
  title: z.string(),
  createdAt: timestamp,
  activeVersion: ActiveVersion.nullable(),
  latestVersion: LatestVersion,
});
export type DocumentItem = z.infer<typeof DocumentItem>;

export const DocumentLimits = z.object({
  maxDocuments: z.number().int().min(1),
  maxUploadMb: z.number().int().min(1),
});
export type DocumentLimits = z.infer<typeof DocumentLimits>;

export const DocumentsResponse = z.object({
  documents: z.array(DocumentItem),
  limits: DocumentLimits,
});
export type DocumentsResponse = z.infer<typeof DocumentsResponse>;

export const DocumentResponse = z.object({ document: DocumentItem });
export type DocumentResponse = z.infer<typeof DocumentResponse>;
