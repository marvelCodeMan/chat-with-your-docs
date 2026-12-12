'use client';

import { UPLOAD_ACCEPT, type DocumentItem, type DocumentsResponse } from '@chat/shared';
import { useRef, useState, type DragEvent } from 'react';
import { DocumentCard } from '@/components/documents/DocumentCard';
import { NameMatchDialog } from '@/components/documents/NameMatchDialog';
import { Button } from '@/components/ui/Button';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { EmptyState } from '@/components/ui/EmptyState';
import { ErrorBanner } from '@/components/ui/ErrorBanner';
import { Spinner } from '@/components/ui/Spinner';
import {
  deleteDocument,
  listDocuments,
  replaceDocument,
  uploadDocument,
} from '@/lib/api/documents';
import type { AppErrorCode } from '@/lib/api/errors';
import { titleMatches, uploadProblem } from '@/lib/documents/checkUpload';
import { useAction } from '@/lib/hooks/useAction';
import { useResource } from '@/lib/hooks/useResource';

const POLL_MS = 2000;

type Send = { file: File; replaceId?: string };
type Pending = { file: File; matches: DocumentItem[] };

const anyProcessing = (data: DocumentsResponse) =>
  data.documents.some((doc) => doc.latestVersion.status === 'processing');

function send({ file, replaceId }: Send): Promise<DocumentItem> {
  return replaceId ? replaceDocument(replaceId, file) : uploadDocument(file);
}

function finishedSince(
  before: readonly DocumentItem[] | undefined,
  now: readonly DocumentItem[],
): string[] {
  const was = new Map(
    before?.map((doc) => [doc.latestVersion.versionId, doc.latestVersion.status]),
  );
  return now.flatMap(({ title, latestVersion }) => {
    if (was.get(latestVersion.versionId) !== 'processing') return [];
    if (latestVersion.status === 'ready') return [`'${title}' is ready`];
    if (latestVersion.status === 'failed') return [`'${title}' failed to process`];
    return [];
  });
}

function useStatusAnnouncements(documents: readonly DocumentItem[] | undefined): string {
  const [previous, setPrevious] = useState(documents);
  const [message, setMessage] = useState('');
  if (documents !== previous) {
    setPrevious(documents);
    const finished = documents ? finishedSince(previous, documents) : [];
    if (finished.length > 0) setMessage(finished.join('. '));
  }
  return message;
}

export default function DocumentsPage() {
  const library = useResource(listDocuments, { pollMs: POLL_MS, pollWhile: anyProcessing });
  const upload = useAction(send);
  const removal = useAction(deleteDocument);
  const fileInput = useRef<HTMLInputElement>(null);
  const replaceTarget = useRef<DocumentItem | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [pageError, setPageError] = useState<AppErrorCode | null>(null);
  const [pending, setPending] = useState<Pending | null>(null);
  const [deleting, setDeleting] = useState<DocumentItem | null>(null);
  const [dragging, setDragging] = useState(false);
  const announcement = useStatusAnnouncements(library.data?.documents);

  const data = library.data;
  const documents = data?.documents ?? [];
  const atCap = data !== undefined && documents.length >= data.limits.maxDocuments;

  function clearMessages() {
    setProblem(null);
    setPageError(null);
    upload.clearError();
  }

  async function submit(request: Send): Promise<void> {
    const result = await upload.run(request);
    setPending(null);
    if (result.ok || result.error?.code === 'NOT_FOUND') library.reload();
  }

  function handleFile(file: File, target: DocumentItem | null) {
    if (!data) return;
    clearMessages();
    const found = uploadProblem(file, data.limits);
    if (found) {
      setProblem(found);
      return;
    }
    if (target) {
      void submit({ file, replaceId: target.id });
      return;
    }
    if (atCap) return;
    const matches = titleMatches(documents, file.name);
    if (matches.length > 0) setPending({ file, matches });
    else void submit({ file });
  }

  function choose(target: DocumentItem | null) {
    replaceTarget.current = target;
    fileInput.current?.click();
  }

  function onDrop(event: DragEvent<HTMLElement>) {
    event.preventDefault();
    setDragging(false);
    const files = Array.from(event.dataTransfer.files);
    if (files.length > 1) {
      clearMessages();
      setProblem('Upload one file at a time');
      return;
    }
    const [file] = files;
    if (file) handleFile(file, null);
  }

  async function confirmDelete(): Promise<void> {
    if (!deleting) return;
    const result = await removal.run(deleting.id);
    if (result.ok || result.error?.code === 'NOT_FOUND') {
      setDeleting(null);
      removal.clearError();
      if (!result.ok) setPageError('NOT_FOUND');
      library.reload();
    }
  }

  return (
    <section className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-baseline gap-3">
          <h1 className="text-xl font-semibold">Documents</h1>
          {data ? (
            <p className="text-sm text-neutral-500">
              {documents.length} of {data.limits.maxDocuments}
            </p>
          ) : null}
        </div>
        <Button onClick={() => choose(null)} disabled={!data || atCap} loading={upload.pending}>
          {upload.pending ? 'Uploading…' : 'Upload'}
        </Button>
        <input
          ref={fileInput}
          type="file"
          accept={UPLOAD_ACCEPT}
          aria-label="Choose a file to upload"
          className="sr-only"
          tabIndex={-1}
          onChange={(event) => {
            const file = event.target.files?.[0];
            event.target.value = '';
            if (file) handleFile(file, replaceTarget.current);
          }}
        />
      </div>

      {atCap && data ? (
        <p className="text-sm text-neutral-600">
          {`You've reached ${data.limits.maxDocuments} documents. Delete one to upload another.`}
        </p>
      ) : null}
      {problem ? (
        <p role="alert" className="text-sm text-red-700">
          {problem}
        </p>
      ) : null}
      {upload.error ? <ErrorBanner code={upload.error.code} /> : null}
      {pageError ? <ErrorBanner code={pageError} /> : null}
      {library.error ? <ErrorBanner code={library.error.code} onRetry={library.reload} /> : null}

      <div aria-live="polite" className="sr-only">
        {announcement}
      </div>

      <section
        aria-label="Your documents. Drop a file here to upload it."
        onDragOver={(event) => {
          event.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={onDrop}
        className={`min-h-40 rounded-lg transition ${dragging ? 'bg-indigo-50 ring-2 ring-indigo-400' : ''}`}
      >
        {!data && library.loading ? (
          <div className="flex justify-center py-10">
            <Spinner />
          </div>
        ) : null}
        {data && documents.length === 0 ? (
          <EmptyState
            title="No documents yet."
            line="Upload a PDF, TXT or Markdown file to get started."
          />
        ) : null}
        {documents.length > 0 ? (
          <ul className="flex flex-col gap-3">
            {documents.map((item) => (
              <DocumentCard
                key={item.id}
                item={item}
                onReplace={(doc) => choose(doc)}
                onDelete={(doc) => {
                  clearMessages();
                  removal.clearError();
                  setDeleting(doc);
                }}
              />
            ))}
          </ul>
        ) : null}
      </section>

      <NameMatchDialog
        open={pending !== null}
        filename={pending?.file.name ?? ''}
        matches={pending?.matches ?? []}
        busy={upload.pending}
        onReplace={(item) => {
          if (pending) void submit({ file: pending.file, replaceId: item.id });
        }}
        onUploadNew={async () => {
          if (pending) await submit({ file: pending.file });
        }}
        onClose={() => setPending(null)}
      />

      <ConfirmDialog
        open={deleting !== null}
        title="Delete document?"
        body={`Delete '${deleting?.title ?? ''}'? All its versions, its summary and every chat answer that cited it will be permanently removed.`}
        confirmLabel="Delete"
        onConfirm={confirmDelete}
        onClose={() => {
          setDeleting(null);
          removal.clearError();
        }}
      >
        {removal.error ? <ErrorBanner code={removal.error.code} /> : null}
      </ConfirmDialog>
    </section>
  );
}
