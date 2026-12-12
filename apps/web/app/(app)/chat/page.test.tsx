import type { ChatTurn, Citation } from '@chat/shared';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { activeVersion, LIMITS, readyDocument } from '@/test/documentFixtures';
import { apiError, json, mockFetch, never } from '@/test/fetchMock';
import { nav, setLocation } from '@/test/navigationMock';
import ChatPage from './page';

vi.mock('next/navigation', async () => (await import('@/test/navigationMock')).navigationModule);

let seq = 0;
const id = () => `00000000-0000-4000-9000-${String(++seq).padStart(12, '0')}`;

function citation(overrides: Partial<Citation> = {}): Citation {
  return {
    n: 1,
    documentId: id(),
    documentTitle: 'contract.pdf',
    versionNo: 1,
    page: 14,
    snippet: 'The fee is 5% of the total.',
    isOutdated: false,
    ...overrides,
  };
}

function turn(overrides: Partial<ChatTurn> = {}): ChatTurn {
  return {
    id: id(),
    question: 'What is the fee?',
    searchedFor: null,
    answer: 'The fee is 5% [1].',
    outcome: 'answered',
    createdAt: '2026-12-12T10:00:00.000Z',
    citations: [citation()],
    ...overrides,
  };
}

const abstained = (overrides: Partial<ChatTurn> = {}) =>
  turn({
    answer: "I couldn't find this in your documents.",
    outcome: 'abstained',
    citations: [],
    ...overrides,
  });

type Routes = Parameters<typeof mockFetch>[0];

function setup(turns: ChatTurn[], routes: Routes = {}) {
  return mockFetch({
    'GET /api/chat': () => json(200, { turns }),
    'GET /api/documents': () => json(200, { documents: [readyDocument()], limits: LIMITS }),
    ...routes,
  });
}

function posts(fetchMock: ReturnType<typeof mockFetch>) {
  return fetchMock.mock.calls.filter(([, init]) => init?.method === 'POST');
}

async function renderChat() {
  render(<ChatPage />);
  await waitFor(() => expect(screen.queryByText('Loading')).not.toBeInTheDocument());
  return screen.getByRole('textbox', { name: 'Ask a question about your documents' });
}

const scrollIntoView = vi.fn();

beforeEach(() => {
  setLocation('/chat');
  scrollIntoView.mockReset();
  Element.prototype.scrollIntoView = scrollIntoView;
});

describe('chat page: history (C1, C14)', () => {
  it('renders turns oldest first in a log and scrolls to the bottom', async () => {
    const turns = [
      turn({ question: 'First?' }),
      turn({ question: 'Second?' }),
      turn({ question: 'Third?' }),
    ];
    setup(turns);
    await renderChat();
    const log = screen.getByRole('log');
    expect(log).toHaveAttribute('aria-live', 'polite');
    const questions = within(log)
      .getAllByText(/^(First|Second|Third)\?$/)
      .map((el) => el.textContent);
    expect(questions).toEqual(['First?', 'Second?', 'Third?']);
    expect(scrollIntoView).toHaveBeenCalled();
  });

  it('notes the 50-turn window only when 50 turns are shown', async () => {
    setup(Array.from({ length: 50 }, () => abstained()));
    await renderChat();
    expect(screen.getByText('Showing your latest 50 questions')).toBeInTheDocument();
  });

  it('has no note at 49 turns', async () => {
    setup(Array.from({ length: 49 }, () => abstained()));
    await renderChat();
    expect(screen.queryByText('Showing your latest 50 questions')).not.toBeInTheDocument();
  });
});

describe('chat page: prefill (C5)', () => {
  it('fills and focuses the textarea from ?q=, removes the param and never sends', async () => {
    setLocation('/chat?q=What%20is%20the%20fee%3F');
    const fetchMock = setup([]);
    const box = await renderChat();
    expect(box).toHaveValue('What is the fee?');
    expect(box).toHaveFocus();
    expect(nav.router.replace).toHaveBeenCalledWith('/chat');
    expect(posts(fetchMock)).toHaveLength(0);
  });

  it('cuts a long ?q= to the question limit', async () => {
    setLocation(`/chat?q=${'x'.repeat(1500)}`);
    setup([]);
    const box = await renderChat();
    expect((box as HTMLTextAreaElement).value).toHaveLength(1000);
  });
});

describe('chat page: asking (C2, C3, C4)', () => {
  it('Enter sends one POST with the question; Shift+Enter adds a newline', async () => {
    const answer = turn({ question: 'Line one' });
    const fetchMock = setup([], { 'POST /api/chat': () => json(200, { turn: answer }) });
    const box = await renderChat();
    const user = userEvent.setup();
    await user.type(box, 'Line one{Shift>}{Enter}{/Shift}');
    expect(box).toHaveValue('Line one\n');
    expect(posts(fetchMock)).toHaveLength(0);
    await user.type(box, '{Enter}');
    await waitFor(() => expect(posts(fetchMock)).toHaveLength(1));
    expect(JSON.parse(String(posts(fetchMock)[0]?.[1]?.body))).toEqual({ question: 'Line one' });
  });

  it('disables Send for empty or whitespace text, and Enter does nothing', async () => {
    const fetchMock = setup([]);
    const box = await renderChat();
    const send = screen.getByRole('button', { name: 'Send' });
    expect(send).toBeDisabled();
    const user = userEvent.setup();
    await user.type(box, '   {Enter}');
    expect(send).toBeDisabled();
    expect(posts(fetchMock)).toHaveLength(0);
  });

  it('disables Send over 1000 characters and shows the overflow', async () => {
    setup([]);
    const box = await renderChat();
    const user = userEvent.setup();
    await user.click(box);
    await user.paste('x'.repeat(1001));
    expect(screen.getByRole('button', { name: 'Send' })).toBeDisabled();
    expect(screen.getByText(/1001 \/ 1000/)).toHaveTextContent('(1 over the limit)');
  });

  it('shows the pending turn and ignores a second Enter while waiting', async () => {
    const fetchMock = setup([], { 'POST /api/chat': never });
    const box = await renderChat();
    const user = userEvent.setup();
    await user.type(box, 'Is it pending?{Enter}');
    expect(await screen.findByText('Searching your documents…')).toBeInTheDocument();
    expect(within(screen.getByRole('log')).getByText('Is it pending?')).toBeInTheDocument();
    await user.type(box, 'again{Enter}');
    expect(posts(fetchMock)).toHaveLength(1);
  });

  it('replaces the pending turn with the answer, clears the box and keeps focus', async () => {
    const answer = turn({ question: 'What is the fee?', answer: 'It is 5% [1].' });
    setup([], { 'POST /api/chat': () => json(200, { turn: answer }) });
    const box = await renderChat();
    const user = userEvent.setup();
    await user.type(box, 'What is the fee?{Enter}');
    expect(await screen.findByText('It is 5%')).toBeInTheDocument();
    expect(screen.queryByText('Searching your documents…')).not.toBeInTheDocument();
    expect(box).toHaveValue('');
    expect(box).toHaveFocus();
  });

  it.each([
    [503, 'LLM_BUSY', 'The AI service is busy right now. Try again in a minute.'],
    [409, 'SOURCES_CHANGED', 'Your documents changed while answering. Ask again.'],
    [429, 'RATE_LIMITED', "You're asking quickly. Wait a moment before the next question."],
  ])('on %i %s keeps the question and adds nothing to the log', async (status, code, text) => {
    setup([], { 'POST /api/chat': () => apiError(status, code) });
    const box = await renderChat();
    const user = userEvent.setup();
    await user.type(box, 'Keep me{Enter}');
    expect(await screen.findByText(text)).toBeInTheDocument();
    expect(box).toHaveValue('Keep me');
    expect(within(screen.getByRole('log')).queryByRole('article')).not.toBeInTheDocument();
  });
});

describe('chat page: answers and citations (C6–C10)', () => {
  it('turns known markers into buttons that focus their citation; unknown ones stay text', async () => {
    setup([
      turn({
        answer: 'Fee is 5% [1]. Term is 3 years [2]. Extra [3].',
        citations: [
          citation({ n: 1, documentTitle: 'fees.pdf', page: 2 }),
          citation({ n: 2, documentTitle: 'terms.md', page: null }),
        ],
      }),
    ]);
    await renderChat();
    expect(screen.getByRole('button', { name: 'Citation 1: fees.pdf, page 2' })).toBeVisible();
    const second = screen.getByRole('button', { name: 'Citation 2: terms.md' });
    await userEvent.setup().click(second);
    expect(document.activeElement?.textContent).toContain('[2] terms.md');
    expect(scrollIntoView).toHaveBeenLastCalledWith({ block: 'nearest' });
    expect(screen.getByText(/Extra \[3\]\./)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Citation 3/ })).not.toBeInTheDocument();
  });

  it('renders answer and snippet markup as literal text (R5)', async () => {
    setup([
      turn({
        answer: '<img src=x onerror=alert(1)> [1]',
        citations: [citation({ snippet: '<b>x</b>' })],
      }),
    ]);
    await renderChat();
    const log = screen.getByRole('log');
    expect(within(log).getByText('<img src=x onerror=alert(1)>', { exact: false })).toBeVisible();
    expect(within(log).getByText('<b>x</b>')).toBeVisible();
    expect(log.querySelector('img, b')).toBeNull();
  });

  it('shows page, version and an expandable snippet', async () => {
    const long = 'A long snippet. '.repeat(20).trim();
    setup([
      turn({
        answer: 'One [1] two [2].',
        citations: [
          citation({ n: 1, documentTitle: 'a.pdf', page: 14, versionNo: 3, snippet: long }),
          citation({ n: 2, documentTitle: 'b.md', page: null }),
        ],
      }),
    ]);
    await renderChat();
    expect(screen.getByText('[1] a.pdf · p. 14 · v3')).toBeInTheDocument();
    expect(screen.getByText('[2] b.md · v1')).toBeInTheDocument();
    const snippet = screen.getByText(long);
    expect(snippet).toHaveClass('line-clamp-2');
    await userEvent.setup().click(screen.getByRole('button', { name: 'Show more' }));
    expect(snippet).not.toHaveClass('line-clamp-2');
  });

  it('labels an answer based on an older version; Ask again only fills the box', async () => {
    const fetchMock = setup([
      turn({
        question: 'Notice period?',
        citations: [citation({ isOutdated: true, versionNo: 1 })],
      }),
    ]);
    const box = await renderChat();
    expect(screen.getByText('Based on an older version (v1)')).toBeInTheDocument();
    expect(
      screen.getByText('This answer is based on an older version of a document.'),
    ).toBeInTheDocument();
    await userEvent.setup().click(screen.getByRole('button', { name: 'Ask again' }));
    expect(box).toHaveValue('Notice period?');
    expect(posts(fetchMock)).toHaveLength(0);
  });

  it('styles an abstained turn apart, with the hint and no citations', async () => {
    setup([abstained()]);
    await renderChat();
    const article = screen.getByRole('article');
    expect(article).toHaveAttribute('data-outcome', 'abstained');
    expect(
      within(article).getByText("I couldn't find this in your documents."),
    ).toBeInTheDocument();
    expect(
      within(article).getByText('Try rephrasing, or check that the document is Ready.'),
    ).toBeInTheDocument();
    expect(within(article).queryByRole('list', { name: 'Sources' })).not.toBeInTheDocument();
  });

  it('shows "Searched for" only when the question was rewritten', async () => {
    setup([
      turn({ question: 'And the second?', searchedFor: 'second quarter revenue' }),
      turn({ question: 'Plain?' }),
    ]);
    await renderChat();
    expect(screen.getAllByText(/^Searched for:/)).toHaveLength(1);
    expect(screen.getByText('Searched for: second quarter revenue')).toBeInTheDocument();
  });
});

describe('chat page: empty state (C11)', () => {
  it('offers at most 3 suggested questions that only fill the box', async () => {
    const docs = [
      readyDocument({
        activeVersion: activeVersion({ suggestedQuestions: ['Q one?', 'Q two?'] }),
      }),
      readyDocument({
        activeVersion: activeVersion({ suggestedQuestions: ['Q three?', 'Q four?'] }),
      }),
    ];
    const fetchMock = setup([], {
      'GET /api/documents': () => json(200, { documents: docs, limits: LIMITS }),
    });
    const box = await renderChat();
    expect(await screen.findByRole('button', { name: 'Q one?' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Q three?' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Q four?' })).not.toBeInTheDocument();
    await userEvent.setup().click(screen.getByRole('button', { name: 'Q two?' }));
    expect(box).toHaveValue('Q two?');
    expect(posts(fetchMock)).toHaveLength(0);
  });

  it('points to Documents when the user has none', async () => {
    setup([], { 'GET /api/documents': () => json(200, { documents: [], limits: LIMITS }) });
    await renderChat();
    expect(await screen.findByRole('link', { name: 'Go to Documents' })).toHaveAttribute(
      'href',
      '/documents',
    );
  });

  it('falls back to a plain empty state when documents fail to load; asking still works', async () => {
    const answer = abstained({ question: 'Anything?' });
    const fetchMock = setup([], {
      'GET /api/documents': () => apiError(500, 'INTERNAL'),
      'POST /api/chat': () => json(200, { turn: answer }),
    });
    const box = await renderChat();
    expect(await screen.findByText('Answers cite their sources.')).toBeInTheDocument();
    await userEvent.setup().type(box, 'Anything?{Enter}');
    await waitFor(() => expect(posts(fetchMock)).toHaveLength(1));
    expect(await screen.findByRole('article')).toBeInTheDocument();
  });
});

describe('chat page: clear (C12)', () => {
  it('deletes the history after confirmation and shows the empty state', async () => {
    let turns = [turn()];
    const fetchMock = mockFetch({
      'GET /api/chat': () => json(200, { turns }),
      'GET /api/documents': () => json(200, { documents: [], limits: LIMITS }),
      'DELETE /api/chat': () => {
        turns = [];
        return new Response(null, { status: 204 });
      },
    });
    await renderChat();
    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: 'Clear chat' }));
    const dialog = screen.getByRole('dialog', { name: 'Clear chat?' });
    expect(dialog).toHaveTextContent(
      "Delete all your questions and answers? This can't be undone.",
    );
    await user.click(within(dialog).getByRole('button', { name: 'Clear chat' }));
    expect(await screen.findByText('Upload a document first')).toBeInTheDocument();
    expect(screen.queryByRole('article')).not.toBeInTheDocument();
    expect(fetchMock.mock.calls.some(([, init]) => init?.method === 'DELETE')).toBe(true);
  });

  it('Cancel sends nothing', async () => {
    const fetchMock = setup([turn()]);
    await renderChat();
    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: 'Clear chat' }));
    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Cancel' }));
    expect(fetchMock.mock.calls.some(([, init]) => init?.method === 'DELETE')).toBe(false);
    expect(screen.getByRole('article')).toBeInTheDocument();
  });
});
