import { sourceTypeForFilename, type DocumentItem, type DocumentLimits } from '@chat/shared';

const MB = 1024 * 1024;

export function uploadProblem(
  file: Pick<File, 'name' | 'size'>,
  limits: DocumentLimits,
): string | null {
  if (!sourceTypeForFilename(file.name)) return 'Only PDF, TXT and Markdown files are supported';
  if (file.size > limits.maxUploadMb * MB) {
    return `This file is larger than ${limits.maxUploadMb} MB`;
  }
  return null;
}

export function titleMatches(documents: readonly DocumentItem[], filename: string): DocumentItem[] {
  const name = filename.toLowerCase();
  return documents.filter((doc) => doc.title.toLowerCase() === name);
}
