# 07 — Chat UI

> **As built (T11):** the 50-turn window is `CHAT_HISTORY_LIMIT` in `@chat/shared`, used by the API's history read
> and the UI note (it was `HISTORY_PAGE` in `chatService`). Turns answered in this session are appended to the loaded
> history and the whole list is cut to the latest 50, matching what a reload shows. The `?q=` prefill is the
> `usePrefillQuestion` hook in `AskForm.tsx`: it reads the param once as the textarea's initial value (no state set in
> an effect) and removes it with `router.replace`; the page renders inside a Suspense boundary because of
> `useSearchParams`. Citation element ids come from `components/chat/citationId.ts`, shared by the marker buttons and
> the citation cards. The snippet "Show more" toggle appears for snippets over 160 characters. The log scrolls by
> calling `scrollIntoView({ block: 'end' })` on an empty element after the last turn.

**Goal:** one chat page where a user asks about their documents and sees, for each answer, exactly where it came
from: numbered citations with document, page and snippet. Abstentions, older-version answers and AI outages each
look clearly different from a normal answer.
**Rules served:** R1 (citations always visible; abstentions are visibly not answers), R3 ("based on an older
version" label), R5 (all text rendered as text; suggested questions only fill the input), R6 (clear chat).
**Tasks:** T11.
**Depends on:** 02 (shell, API client, primitives, `messageFor`), 06-rag (endpoints + `ChatTurn` / `Citation`
schemas), 04 (`GET /api/documents` for the empty state).

Frontend only: the API is 06-rag.

## Decisions

| # | Decision |
|---|---|
| C1 | **One page `/chat`:** the history log at the top (scrolls), the ask form pinned at the bottom. The latest 50 turns, oldest first; when 50 are shown, a note says "Showing your latest 50 questions". |
| C2 | **Ask form:** a `<textarea>`. Enter sends, Shift+Enter adds a newline. Send is disabled when the trimmed text is empty or over `MAX_QUESTION_CHARS` (shared constant); a counter appears from 900 characters on. Input is checked with the shared `AskBody` before sending. |
| C3 | **One question at a time.** While a question is pending, the log shows it as a pending turn with "Searching your documents…", and both send paths do nothing. |
| C4 | **On error the question is kept:** the pending turn is removed, the text goes back into the textarea, and an `ErrorBanner` explains what happened. Nothing is added to the log (06 Q13 stores nothing on errors). |
| C5 | **`?q=` prefill (02 W1):** fills the textarea (cut to `MAX_QUESTION_CHARS`) and focuses it, then clears the param with `router.replace`. **Never sends automatically.** |
| C6 | **Answer text is plain text** (02 W3). Citation markers `[n]` are found by a pure function that splits the string. A marker whose `n` matches a citation becomes a small button that scrolls to and focuses that citation. Any other `[n]` stays literal text. No HTML is ever built from the answer. |
| C7 | **Citations** under each answer: `[n] {documentTitle} · p. {page} · v{versionNo}`. "p." is left out when `page` is null (TXT/MD). The snippet shows 2 lines, with "Show more". |
| C8 | **Older version (R3):** a citation with `isOutdated` shows a badge "Based on an older version (v{n})". A turn with any outdated citation shows a line: "This answer is based on an older version of a document." with an **Ask again** button that fills the textarea with the same question (C5 rules: no automatic send). |
| C9 | **Abstained turns** look different: a neutral style, an info icon, the server's text, no citations, and the hint "Try rephrasing, or check that the document is Ready." |
| C10 | `searchedFor` (06 Q1), when non-null, shows under the question as "Searched for: …" in muted text, so the user can see how a follow-up was read. |
| C11 | **Empty state:** if the user has ready documents, it shows up to 3 suggested questions (from `GET /api/documents`, active versions only, newest documents first) as buttons that fill the input. With no documents: "Upload a document first" linking to `/documents`. If that fetch fails, the empty state shows just "Ask a question about your documents"; a failed list must not block the chat. |
| C12 | **Clear chat:** a header button → `ConfirmDialog` "Delete all your questions and answers? This can't be undone." → `DELETE /api/chat` → empty state. |
| C13 | **Accessibility:** the log is `role="log"` with `aria-live="polite"`, so new answers are announced; the pending turn uses `role="status"`; citation buttons have `aria-label="Citation {n}: {title}, page {page}"`. After an answer arrives, focus stays in the textarea. |
| C14 | **Scrolling:** after the history loads and after each new turn, the log scrolls to the bottom. Scrolling to a citation uses `scrollIntoView({ block: 'nearest' })`. |

## Frontend

### Modules

| Module | Responsibility |
|---|---|
| `app/(app)/chat/page.tsx` | composes the page; `useResource` for history, `useAction` for ask / clear |
| `lib/api/chat.ts` | `getHistory`, `ask`, `clearHistory`: one function per 06-rag endpoint, parsed with the shared schemas |
| `lib/chat/splitMarkers.ts` | answer text + citation numbers → `(string \| { marker: n })[]` (pure, C6) |
| `components/chat/ChatLog.tsx` | the list, the pending turn, the 50-turn note, scrolling (C1, C3, C14) |
| `components/chat/TurnView.tsx` | the question, `searchedFor`, then the answer or the abstained style, the outdated line (C8–C10) |
| `components/chat/AnswerText.tsx` | renders the `splitMarkers` output as text nodes + marker buttons |
| `components/chat/CitationList.tsx` | the citation cards, snippet expand, outdated badge (C7, C8) |
| `components/chat/AskForm.tsx` | textarea, keys, counter, prefill (C2, C5) |
| `components/chat/ChatEmptyState.tsx` | C11 |

### Error messages added to `messageFor` (02 W11)

| Code | Text |
|---|---|
| `LLM_BUSY` | "The AI service is busy right now. Try again in a minute." |
| `LLM_UNAVAILABLE` | "The AI service isn't responding. Try again shortly." |
| `SOURCES_CHANGED` | "Your documents changed while answering. Ask again." |
| `RATE_LIMITED` (override on this page) | "You're asking quickly. Wait a moment before the next question." |

## Tests

Web (Vitest + RTL, `fetch` mocked, `scrollIntoView` stubbed):

- **History:** `GET` returns 3 turns → rendered in order, the log scrolled to the bottom; the container has
  `role="log"`. 50 turns → the "latest 50" note; 49 → no note.
- **Prefill:** `/chat?q=What%20is%20the%20fee%3F` → textarea value `What is the fee?`, focused, **no POST**, param
  removed. A 1500-character `q` → 1000 characters in the textarea.
- **Keys:** Enter → one POST with `{ question }`; Shift+Enter → newline, no POST. Empty or whitespace-only → Send
  disabled, Enter does nothing. 1001 characters → Send disabled and the counter shows the overflow.
- **Pending:** while the POST is pending, the question and "Searching your documents…" are shown; a second Enter →
  still one POST.
- **Success:** the returned turn replaces the pending one; the textarea is cleared and keeps focus.
- **Errors (C4):** 503 `LLM_BUSY` → the busy text shown, the question back in the textarea, no new turn in the log.
  409 `SOURCES_CHANGED` → its text. 429 → the page's override text.
- **Markers (C6):** answer `Fee is 5% [1]. Term is 3 years [2].` with 2 citations → two marker buttons; clicking `[2]`
  focuses citation 2. `[3]` with only 2 citations → the literal text `[3]`, not a button.
- **Safety:** an answer `<img src=x onerror=alert(1)> [1]` and a snippet `<b>x</b>` → both shown literally; no `img`
  or `b` element in the log.
- **Citations (C7):** `page: 14` → `p. 14`; `page: null` → no `p.`; the snippet is clamped with "Show more", and expands.
- **Older version (C8):** a citation with `isOutdated: true, versionNo: 1` → the badge text and the turn-level line.
  Ask again → textarea = that question, no POST.
- **Abstained (C9):** an abstained turn → the server text and hint, no citation list, abstained styling (asserted
  through `data-outcome="abstained"`).
- **searchedFor (C10):** non-null → "Searched for: …"; null → absent.
- **Empty state (C11):** no turns + documents with suggested questions → at most 3 buttons; a click fills the textarea
  with no POST. No documents → a link to `/documents`. The documents fetch fails → the plain empty state, and the ask
  form still works.
- **Clear (C12):** confirm → `DELETE /api/chat` → empty state. Cancel → no request.

## Acceptance

- Upload a document, open Chat from one of its suggested questions, send → an answer with `[1]` markers that jump to
  citations showing title, page and snippet.
- Ask something that isn't in the documents → a clearly styled "couldn't find this" turn.
- Replace the cited document → the old answer shows "Based on an older version (v1)", and Ask again gets a v2 answer.
- Delete the cited document → its turns are gone from the chat after reload.
- With the API's LLM key wrong → asking shows the "isn't responding" message, and the question is still in the box.
- Keyboard only: type, send, move to a citation marker, activate it, clear the chat.

## Out of scope

Streaming; markdown; editing or regenerating answers; answer feedback (thumbs); copy buttons; multiple threads;
limiting a question to chosen documents; opening the original PDF at the cited page (originals are not stored, D7);
a Retry-After countdown.
