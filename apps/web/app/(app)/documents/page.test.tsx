import type { DocumentItem } from '@chat/shared';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  activeVersion,
  latestVersion,
  LIMITS,
  processingDocument,
  readyDocument,
} from '@/test/documentFixtures';
import { apiError, json, mockFetch } from '@/test/fetchMock';
import DocumentsPage from './page';

vi.mock('next/navigation', async () => (await import('@/test/navigationMock')).navigationModule);

const MB = 1024 * 1024;

function listOf(documents: DocumentItem[], limits = LIMITS) {
  return () => json(200, { documents, limits });
}

function writes(fetchMock: ReturnType<typeof mockFetch>) {
  return fetchMock.mock.calls.filter(([, init]) => (init?.method ?? 'GET') !== 'GET');
}

function listCalls(fetchMock: ReturnType<typeof mockFetch>) {
  return fetchMock.mock.calls.filter(
    ([url, init]) => String(url) === '/api/documents' && (init?.method ?? 'GET') === 'GET',
  );
}

function fileNamed(name: string, size?: number): File {
  const file = new File(['%PDF-1.7'], name);
  if (size !== undefined) Object.defineProperty(file, 'size', { value: size });
  return file;
}

async function renderPage() {
  render(<DocumentsPage />);
  await screen.findByRole('heading', { name: 'Documents' });
  await waitFor(() => expect(screen.queryByRole('status')).not.toBeInTheDocument());
}

async function choose(file: File) {
  const user = userEvent.setup({ applyAccept: false });
  await user.upload(screen.getByLabelText('Choose a file to upload'), file);
  return user;
}

afterEach(() => {
  vi.useRealTimers();
});

describe('documents page: pre-checks (no request)', () => {
  it('refuses an unsupported file inline', async () => {
    const fetchMock = mockFetch({ 'GET /api/documents': listOf([]) });
    await renderPage();
    await choose(fileNamed('a.docx'));
    expect(screen.getByRole('alert')).toHaveTextContent(
      'Only PDF, TXT and Markdown files are supported',
    );
    expect(writes(fetchMock)).toHaveLength(0);
  });

  it('refuses a dropped batch of two files', async () => {
    const fetchMock = mockFetch({ 'GET /api/documents': listOf([]) });
    await renderPage();
    const zone = screen.getByRole('region', { name: /drop a file here/i });
    fireEvent.drop(zone, {
      dataTransfer: { files: [fileNamed('a.pdf'), fileNamed('b.pdf')] },
    });
    expect(screen.getByRole('alert')).toHaveTextContent('Upload one file at a time');
    expect(writes(fetchMock)).toHaveLength(0);
  });

  it('refuses a file over the server limit', async () => {
    const fetchMock = mockFetch({ 'GET /api/documents': listOf([]) });
    await renderPage();
    await choose(fileNamed('big.pdf', 25 * MB + 1));
    expect(screen.getByRole('alert')).toHaveTextContent('This file is larger than 25 MB');
    expect(writes(fetchMock)).toHaveLength(0);
  });

  it('disables Upload at the document cap and says why', async () => {
    const full = Array.from({ length: 20 }, () => readyDocument());
    mockFetch({ 'GET /api/documents': listOf(full) });
    await renderPage();
    expect(screen.getByText('20 of 20')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Upload' })).toBeDisabled();
    expect(
      screen.getByText("You've reached 20 documents. Delete one to upload another."),
    ).toBeInTheDocument();
  });
});

describe('documents page: upload', () => {
  it('uploads a new file and shows it after the list reloads', async () => {
    const uploaded = processingDocument({ title: 'notes.md' });
    let documents: DocumentItem[] = [];
    const fetchMock = mockFetch({
      'GET /api/documents': () => listOf(documents)(),
      'POST /api/documents': () => {
        documents = [uploaded];
        return json(202, { document: uploaded });
      },
    });
    await renderPage();
    await choose(fileNamed('notes.md'));
    expect(await screen.findByRole('heading', { name: 'notes.md' })).toBeInTheDocument();
    const [[, init] = []] = writes(fetchMock);
    expect(init?.body).toBeInstanceOf(FormData);
    expect((init?.body as FormData).get('file')).toBeInstanceOf(File);
  });

  it('shows the server error for a refused upload', async () => {
    mockFetch({
      'GET /api/documents': listOf([]),
      'POST /api/documents': () => apiError(415, 'UNSUPPORTED_FILE_TYPE'),
    });
    await renderPage();
    await choose(fileNamed('a.txt'));
    expect(
      await screen.findByText(
        'Only PDF, TXT and Markdown files are supported. Text files must be UTF-8.',
      ),
    ).toBeInTheDocument();
  });
});

describe('documents page: name match (DO2)', () => {
  const existing = readyDocument({ title: 'Report.pdf' });

  async function openMatch() {
    const fetchMock = mockFetch({
      'GET /api/documents': listOf([existing]),
      'POST /api/documents': () => json(202, { document: processingDocument() }),
      [`POST /api/documents/${existing.id}/versions`]: () =>
        json(202, { document: { ...existing, latestVersion: latestVersion({ versionNo: 2 }) } }),
    });
    await renderPage();
    const user = await choose(fileNamed('report.pdf'));
    const dialog = screen.getByRole('dialog');
    return { fetchMock, user, dialog };
  }

  it('Replace sends the file as a new version of the matching document', async () => {
    const { fetchMock, user, dialog } = await openMatch();
    await user.click(within(dialog).getByRole('button', { name: /Replace 'Report.pdf' \(added/ }));
    await waitFor(() => expect(writes(fetchMock)).toHaveLength(1));
    expect(String(writes(fetchMock)[0]?.[0])).toBe(`/api/documents/${existing.id}/versions`);
  });

  it('"Upload as a new document" sends a plain upload', async () => {
    const { fetchMock, user, dialog } = await openMatch();
    await user.click(within(dialog).getByRole('button', { name: 'Upload as a new document' }));
    await waitFor(() => expect(writes(fetchMock)).toHaveLength(1));
    expect(String(writes(fetchMock)[0]?.[0])).toBe('/api/documents');
  });

  it('Cancel sends nothing', async () => {
    const { fetchMock, user, dialog } = await openMatch();
    await user.click(within(dialog).getByRole('button', { name: 'Cancel' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(writes(fetchMock)).toHaveLength(0);
  });

  it('disables Replace for a match that is still updating', async () => {
    const updating = processingDocument({ title: 'report.pdf' });
    mockFetch({ 'GET /api/documents': listOf([updating]) });
    await renderPage();
    await choose(fileNamed('Report.pdf'));
    expect(
      within(screen.getByRole('dialog')).getByRole('button', { name: /updating…/ }),
    ).toBeDisabled();
  });
});

describe('documents page: cards', () => {
  it('shows a failed version with its reason and "Upload again"', async () => {
    const failed = processingDocument({
      title: 'scan.pdf',
      latestVersion: latestVersion({ status: 'failed', failureReason: 'This PDF has no text.' }),
    });
    mockFetch({ 'GET /api/documents': listOf([failed]) });
    await renderPage();
    expect(screen.getByText('Failed')).toBeInTheDocument();
    expect(screen.getByText('This PDF has no text.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: "Upload again 'scan.pdf'" })).toBeEnabled();
  });

  it('disables Replace while the latest version is processing', async () => {
    const updating = readyDocument({
      title: 'contract.pdf',
      latestVersion: latestVersion({ versionNo: 2, status: 'processing' }),
    });
    mockFetch({ 'GET /api/documents': listOf([updating]) });
    await renderPage();
    expect(screen.getByRole('button', { name: "Replace 'contract.pdf'" })).toBeDisabled();
    expect(screen.getByText("Updating to v2… answers use v1 until it's ready")).toBeInTheDocument();
  });

  it("Replace on a card uploads the chosen file as that document's next version", async () => {
    const doc = readyDocument({ title: 'contract.pdf' });
    const fetchMock = mockFetch({
      'GET /api/documents': listOf([doc]),
      [`POST /api/documents/${doc.id}/versions`]: () =>
        json(202, { document: { ...doc, latestVersion: latestVersion({ versionNo: 2 }) } }),
    });
    await renderPage();
    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: "Replace 'contract.pdf'" }));
    await user.upload(screen.getByLabelText('Choose a file to upload'), fileNamed('other.pdf'));
    await waitFor(() => expect(writes(fetchMock)).toHaveLength(1));
    expect(String(writes(fetchMock)[0]?.[0])).toBe(`/api/documents/${doc.id}/versions`);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('links a suggested question to the chat page, prefilled', async () => {
    const question = 'What was Q3 revenue & growth?';
    const doc = readyDocument({ activeVersion: activeVersion({ suggestedQuestions: [question] }) });
    mockFetch({ 'GET /api/documents': listOf([doc]) });
    await renderPage();
    expect(screen.getByRole('link', { name: question })).toHaveAttribute(
      'href',
      `/chat?q=${encodeURIComponent(question)}`,
    );
  });

  it('renders summary markup as literal text (R5)', async () => {
    const doc = readyDocument({ activeVersion: activeVersion({ summary: '<b>x</b>' }) });
    mockFetch({ 'GET /api/documents': listOf([doc]) });
    const { container } = render(<DocumentsPage />);
    expect(await screen.findByText('<b>x</b>')).toBeInTheDocument();
    expect(container.querySelector('b')).toBeNull();
  });

  it('shows "Summary unavailable" for a ready version without a summary', async () => {
    const doc = readyDocument({ activeVersion: activeVersion({ summary: null }) });
    mockFetch({ 'GET /api/documents': listOf([doc]) });
    await renderPage();
    expect(screen.getByText('Summary unavailable')).toBeInTheDocument();
  });

  it('shows the empty state for no documents', async () => {
    mockFetch({ 'GET /api/documents': listOf([]) });
    await renderPage();
    expect(screen.getByText('No documents yet.')).toBeInTheDocument();
    expect(
      screen.getByText('Upload a PDF, TXT or Markdown file to get started.'),
    ).toBeInTheDocument();
  });
});

describe('documents page: delete', () => {
  it('deletes after confirmation and removes the item', async () => {
    const doc = readyDocument({ title: 'old.pdf' });
    let documents = [doc];
    const fetchMock = mockFetch({
      'GET /api/documents': () => listOf(documents)(),
      [`DELETE /api/documents/${doc.id}`]: () => {
        documents = [];
        return new Response(null, { status: 204 });
      },
    });
    await renderPage();
    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: "Delete 'old.pdf'" }));
    const dialog = screen.getByRole('dialog', { name: 'Delete document?' });
    expect(dialog).toHaveTextContent(
      "Delete 'old.pdf'? All its versions, its summary and every chat answer that cited it will be permanently removed.",
    );
    await user.click(within(dialog).getByRole('button', { name: 'Delete' }));
    await waitFor(() =>
      expect(screen.queryByRole('heading', { name: 'old.pdf' })).not.toBeInTheDocument(),
    );
    expect(writes(fetchMock).map(([, init]) => init?.method)).toEqual(['DELETE']);
  });

  it('says the item no longer exists on a 404 and reloads the list', async () => {
    const doc = readyDocument({ title: 'gone.pdf' });
    const fetchMock = mockFetch({
      'GET /api/documents': listOf([doc]),
      [`DELETE /api/documents/${doc.id}`]: () => apiError(404, 'NOT_FOUND'),
    });
    await renderPage();
    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: "Delete 'gone.pdf'" }));
    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Delete' }));
    expect(await screen.findByText('This item no longer exists.')).toBeInTheDocument();
    await waitFor(() => expect(listCalls(fetchMock)).toHaveLength(2));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });
});

describe('documents page: polling', () => {
  it('re-fetches every 2 s while processing, announces when ready, then stops', async () => {
    vi.useFakeTimers();
    const processing = processingDocument({ title: 'report.pdf' });
    const ready: DocumentItem = {
      ...processing,
      activeVersion: activeVersion({ versionId: processing.latestVersion.versionId }),
      latestVersion: { ...processing.latestVersion, status: 'ready' },
    };
    const responses = [[processing], [processing], [ready]];
    const fetchMock = mockFetch({
      'GET /api/documents': () => listOf(responses.shift() ?? [ready])(),
    });
    const advance = (ms: number) => act(async () => vi.advanceTimersByTimeAsync(ms));

    render(<DocumentsPage />);
    await advance(0);
    expect(screen.getByText('Processing')).toBeInTheDocument();
    expect(listCalls(fetchMock)).toHaveLength(1);

    await advance(2000);
    expect(listCalls(fetchMock)).toHaveLength(2);
    await advance(2000);
    expect(listCalls(fetchMock)).toHaveLength(3);
    expect(screen.getByText('Ready')).toBeInTheDocument();
    expect(screen.getByText("'report.pdf' is ready")).toBeInTheDocument();

    await advance(10_000);
    expect(listCalls(fetchMock)).toHaveLength(3);
  });

  it('announces a version that failed', async () => {
    vi.useFakeTimers();
    const processing = processingDocument({ title: 'scan.pdf' });
    const failed: DocumentItem = {
      ...processing,
      latestVersion: { ...processing.latestVersion, status: 'failed', failureReason: 'No text.' },
    };
    const responses = [[processing], [failed]];
    mockFetch({ 'GET /api/documents': () => listOf(responses.shift() ?? [failed])() });
    const advance = (ms: number) => act(async () => vi.advanceTimersByTimeAsync(ms));

    render(<DocumentsPage />);
    await advance(0);
    await advance(2000);
    expect(screen.getByText("'scan.pdf' failed to process")).toBeInTheDocument();
  });
});
