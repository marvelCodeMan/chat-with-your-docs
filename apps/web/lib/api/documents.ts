import { DocumentResponse, DocumentsResponse, type DocumentItem } from '@chat/shared';
import { z } from 'zod';
import { apiFetch } from './client';

const NoContent = z.undefined();

function fileForm(file: File): FormData {
  const form = new FormData();
  form.append('file', file);
  return form;
}

export function listDocuments(): Promise<DocumentsResponse> {
  return apiFetch('/api/documents', DocumentsResponse);
}

export async function uploadDocument(file: File): Promise<DocumentItem> {
  const body = fileForm(file);
  return (await apiFetch('/api/documents', DocumentResponse, { method: 'POST', body })).document;
}

export async function replaceDocument(id: string, file: File): Promise<DocumentItem> {
  const body = fileForm(file);
  const path = `/api/documents/${encodeURIComponent(id)}/versions` as const;
  return (await apiFetch(path, DocumentResponse, { method: 'POST', body })).document;
}

export function deleteDocument(id: string): Promise<undefined> {
  return apiFetch(`/api/documents/${encodeURIComponent(id)}`, NoContent, { method: 'DELETE' });
}
