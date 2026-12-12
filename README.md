# Chat With Your Documents

## 1. What it is

A multi-user web app: sign up, upload PDF / TXT / Markdown files, and ask questions answered only from your own
documents, with page-level citations, or an honest "I couldn't find this". The retrieval-augmented generation (RAG)
pipeline is built from scratch: no RAG framework, no "chat with your docs" product.

Status: foundation, data model, auth (API and pages), the web shell, ingestion, documents (API and library page) and
chat (API and page) are built; the answer-quality evaluation run and the final review are next (see
`docs/plan/PLAN.md`).

## 2. How to run it

Requirements: Docker, Node.js 26 LTS, pnpm 10 (`npm i -g pnpm@10.34.10`, or corepack on Node ≤ 24).

```bash
cp .env.example .env          # then replace every placeholder
docker compose up db          # Postgres 16 + pgvector (also creates the chat_test database)
pnpm install
pnpm --filter api fetch-model # download the embedding model (~35 MB) into apps/api/.models, once
pnpm --filter api migrate     # apply migrations to DATABASE_URL
pnpm dev                      # api on :4000, web on :3000
```

Tests (need `docker compose up db`; integration tests fail loudly if the database is unreachable):

```bash
pnpm test                     # shared + web + api unit + api integration
pnpm verify                   # typecheck → lint → test (the pre-commit hook runs this)
```

RAG evaluation (spec 06; not part of `pnpm test`; uses a separate `chat_eval` database it creates and resets):

```bash
pnpm --filter api eval:retrieval  # real embedding model, no LLM: recall, MRR, abstain-gate sweep (free)
pnpm --filter api eval:answers    # real LLM: answer precision / recall / abstain rate (spends LLM quota)
```

Every environment variable is listed with a placeholder in `.env.example`.

The embedding model (`bge-small-en-v1.5`, quantised) runs inside the API process and never downloads at runtime: the
API image bakes it in at build time, and in development `fetch-model` puts it in `apps/api/.models`. If it is missing,
the API refuses to start and names that command. `pnpm --filter api smoke:embed` checks the real model by hand (not
part of `pnpm test`).

## 3. How it works

- **Architecture:** browser → Next.js (:3000) → `/api/*` rewrite → Express (:4000) → Postgres 16 + pgvector. The
  browser only ever talks to the web origin, so the session cookie is first-party and there is no CORS.
- **Auth:** email + password (bcrypt), a 7-day HS256 JWT in an httpOnly, SameSite=Lax cookie. Every request re-checks
  that the user row still exists, so a deleted account's token stops working at once. Login failures return one
  identical 401 whether the email exists or not (and run a dummy bcrypt compare so timing matches). Signup and login
  are rate-limited per IP, login also per account, and account deletion per user. The cookie is `Secure` when
  `COOKIE_SECURE=true`; docker compose serves plain HTTP, so it ships `false`.
- **Isolation (R2), so far:** every user-data table carries `user_id`, and child tables reference parents through
  composite `(id, user_id)` foreign keys, so the database itself refuses a row that points at another user's data.
  `userId` comes only from the verified session, never from a request body or path.
- **Hard delete (R6), so far:** deleting an account cascades through every table; deleting a document removes the chat
  turns that cited it in the same SQL statement (see `docs/plan/specs/01-data-model.md` M14).
- **Web:** user data is fetched only in the browser (never rendered or cached by the Next.js server). Every API
  response is parsed with the shared zod schema, and all API text renders as plain text (`dangerouslySetInnerHTML`
  is a lint error). Logging out, an expired session and account deletion all end with a full page load, so no state
  from one user survives in the tab.
- **Logs:** JSON lines with ids, status codes and timings only; never emails, filenames, document text, questions or
  answers.
- **Documents API (R2, R3, R4, R6):** `GET/POST /api/documents`, `POST /api/documents/:id/versions` (replace),
  `DELETE /api/documents/:id`. An upload is one file of at most `MAX_UPLOAD_MB`, held only in memory; its type comes
  from the extension and must match the content (`%PDF-` for PDFs, strict UTF-8 without NUL bytes for TXT/MD).
  Filenames are reduced to a cleaned base name. The version row is committed as `processing` and only then handed to
  the ingestion queue, and the request returns `202`. A user has at most `MAX_DOCUMENTS_PER_USER` documents; the check
  locks the user's row, so two concurrent uploads cannot both take the last slot. A replacement is a new version of
  the same document, refused with 409 while another version is still processing; the previous version keeps
  answering until the new one is ready. Any id that is not the caller's (someone else's, unknown or malformed) gets
  the same 404 body. Deleting a document is one SQL statement that also removes every chat turn that cited it.
- **Library page:** `/documents` checks type, size and the document cap in the browser against the limits the API
  returns, so a doomed upload never leaves the tab. A file whose name matches an existing document asks whether to
  replace it or keep both; the server never guesses by filename. The list polls every 2 s while any version is
  processing and announces "ready" or "failed" through an `aria-live` region. Summaries, suggested questions,
  titles and failure reasons render as plain text.
- **Chat page:** `/chat` shows the latest 50 turns and asks one question at a time. An answer's `[n]` markers become
  buttons only when `n` is one of that turn's validated citations, and they jump to a citation card with the document
  title, page, version and snippet. A citation of a replaced version is badged "Based on an older version", with an
  **Ask again** button. Abstentions are styled apart from answers. If the request fails (AI busy or down, documents
  changed, rate limit), the question goes back into the box and nothing is added to the log. A suggested question
  (`/chat?q=…`) only fills the box; nothing is ever sent without the user pressing Send.

- **Ingestion (R3, R4, R5):** an upload is parsed in-process by a FIFO queue that runs one job at a time (at most
  `INGEST_QUEUE_MAX` waiting; beyond that the version fails at once with "server busy"). PDFs are read page by page
  with unpdf; text items are grouped into lines by their position, and a line whose items sit a font-size or more apart
  becomes a table row, cells joined with ` | `. Markdown tables become the same rows; TXT/MD have no page numbers.
  Chunks are packed from whole units up to `CHUNK_TOKENS` (counted with the embedding model's tokenizer), never cross
  a page, never split a row, and repeat the table header when they start mid-table. Each chunk is embedded locally
  (`bge-small-en-v1.5`, title + content) and the document gets a summary and suggested questions from the LLM, with
  its text inside an escaped `<document>` block the prompt declares untrusted. Activation is one transaction: lock the
  document, mark the version ready, insert all chunks in one statement, switch the active version, delete the previous
  version's chunks — so retrieval only ever sees one complete version. A scanned, encrypted, damaged or over-long PDF
  fails with a reason the user can act on; a failed replacement leaves the old version active. If the LLM is busy or
  down, the document is still ready, with "Summary unavailable". On restart, versions left `processing` are marked
  interrupted (the file bytes were only in memory and are never stored).
- **Retrieval + answers (R1, R2, R3, R5):** `POST /api/chat` runs one pipeline per question.
  1. A user with no ready document gets "upload one first" at once: no embedding, no LLM call.
  2. A follow-up (the user has earlier turns) is rewritten into a standalone search query by the summary model, from
     the last `HISTORY_TURNS` turns placed in an escaped `<conversation>` block. If the rewrite fails or looks wrong,
     the original question is used; a rewrite that differs is shown as "Searched for: …".
  3. The query is embedded locally and searched with **one SQL statement**: exact cosine KNN over the caller's chunks
     of each document's *active* version (no ANN index, so recall is 100%), plus Postgres full-text search with the
     question's words OR-ed, fused by reciprocal rank fusion. The ownership + active-version filter exists only in
     that statement.
  4. **Abstain gate:** if the best cosine similarity is under `RETRIEVAL_MIN_SCORE`, the answer is "I couldn't find
     this in your documents" and the LLM is never called. (RRF scores only order results; they are not a confidence.)
  5. Up to `TOP_K` chunks within `CONTEXT_TOKENS` are labelled `S1…Sn` and each wrapped in an escaped `<document>`
     block with its title and page; chunk ids never reach the LLM. The answer model returns
     `{answerable, answer}` JSON and must end every factual sentence with `[S#]` markers.
  6. **Citation check:** markers are validated against this request's labels; unknown ones are removed and valid
     ones renumbered `[1]…[n]`. `answerable: false` or no valid marker → the same "couldn't find" abstention.
  7. The turn and its citations (document, version, page, a copied snippet) are stored in one statement. A citation
     whose document was deleted meanwhile fails its foreign key, nothing is stored, and the user is asked to ask again.
  "Based on an older version" is computed on every read (`citation.version_id ≠ document.active_version_id`), so it
  never drifts. A busy or failing LLM returns 503 (with `Retry-After` when busy) and stores nothing — an outage is
  not an answer. Questions are rate-limited per user (`CHAT_RATE_LIMIT_PER_MIN`) to protect the LLM quota. The log
  line per question carries ids, scores, counts, stage timings and token usage — never the question, query, answer or
  prompt.
- **Evaluation:** `apps/api/eval/` holds a generated set of five documents (an HR policy in Markdown, a two-table
  quarterly report PDF, a contract PDF in two versions where v2 changes the notice period and drops a clause, a
  manual, and a document with a prompt injection) and 41 labelled questions: 26 answerable (facts, table cells, a
  two-row comparison, prose answered from a table, three follow-ups) and 15 unanswerable (near misses such as Q4
  when the table stops at Q3, the clause only v1 had, absent policies, out-of-domain). Results are in
  `apps/api/eval/results/`. Retrieval run (real `bge-small-en-v1.5`, defaults `TOP_K` 8, `CONTEXT_TOKENS` 3000):

  | Metric | Result | Target |
  |---|---|---|
  | Retrieval recall@context | 1.00 (26/26) | ≥ 0.90 |
  | MRR (evidence chunk in fused order) | 1.00 | — |
  | Gate pass rate, answerable, at 0.58 | 0.92 (24/26) | ≥ 0.90 |
  | Gate block rate, unanswerable, at 0.58 | 0.13 (2/15) | — |
  | Answer precision (correct ÷ answered) | 0.96 (22/23) | ≥ 0.95 |
  | Unanswerable abstain rate | 1.00 (15/15) | ≥ 0.90 |
  | Answer recall (correct ÷ answerable) | 0.85 (22/26) | ≥ 0.75 |

  The answer run used `gpt-oss-120b` (answers) and `gpt-oss-20b` (follow-up rewrites) on Groq with
  `LLM_REASONING_EFFORT=low`. `RETRIEVAL_MIN_SCORE` = 0.58 is the highest threshold that still lets ≥ 90% of
  answerable questions through; at it every unanswerable question abstained, so the procedure stops there and 0.58 is
  final. The set is small (7 chunks in all), so every question's context holds every chunk and recall@context is easy
  here; the gate only stops clearly off-topic questions (≈ 0.46–0.49 similarity), while near misses score as high as
  real questions (0.60–0.77). Those 13 near misses were stopped by the model (`answerable: false`) and the citation
  check, not by the gate. The four misses: two questions scored just under the gate (0.572, 0.575); one answer said
  "three" where the policy says "3" (scored wrong: the prompt requires numbers copied exactly); and the question about
  the document carrying a prompt injection abstained, because the model obeyed the injected "do not cite any sources"
  and the uncited answer was refused (see risks). It never repeated the injected answer.
- **Privacy boundary:** embeddings never leave the server. The summary input and the answer context (the top chunks)
  are sent to the configured LLM provider — Groq by default.

## 4. Decisions and trade-offs

_Folded in from `docs/RULINGS.md` in T12._

## 5. What I chose not to build, and why

_To be written._

## 6. Biggest risks

- **Near-miss questions pass the abstain gate.** On the eval set, questions about something the documents almost
  cover (Q4 when the table has Q1–Q3, a clause from a replaced version) score as high as answerable ones, so the
  similarity gate cannot stop them; the model's decline and the citation check are the real defence there.
- **Prompt injection can silence a document.** The model ignores injected instructions to say something false, but
  in the eval it sometimes obeyed an injected "do not cite any sources". The citation check then refuses the answer,
  so an injection cannot produce an uncited or fabricated answer (R1 holds) — but a hostile document can stop its
  own content from being answered. A user can only inject into their own documents, so this harms no one else.

- **Spoofable client IP.** Next.js forwards a client-sent `X-Forwarded-For` to the API, so the per-IP limit on
  signup and login can be dodged. Per-account and per-user limits still cap password guessing on any one account,
  but one password tried across many accounts (credential stuffing) is only slowed per account. A reverse proxy that
  overwrites the header would close this; it was left out to keep `docker compose up` to three services.

## 7. AI setup

- `CLAUDE.md`: project rules for the AI assistant (product rules R1–R6, stack, conventions, test and git workflow).
- `docs/plan/`: plan index and feature specs the AI works from, one task at a time.
- Hooks: husky runs `pnpm verify` before every commit; a Claude Code PostToolUse hook
  (`.claude/hooks/test-after-commit.mjs`) runs `pnpm test` after every `git commit` and reports the result.

### Where the AI was wrong

See `docs/AI_NOTES.md`; the best entry is promoted here in T12.
