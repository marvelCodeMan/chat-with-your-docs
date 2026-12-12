# Chat With Your Documents

## 1. What it is

A multi-user web app: sign up, upload PDF / TXT / Markdown files, and ask questions answered only from your own
documents, with page-level citations, or an honest "I couldn't find this". The retrieval-augmented generation (RAG)
pipeline is built from scratch: no RAG framework, no "chat with your docs" product.

Status: feature-complete for the first version: accounts, uploads with versioning, ingestion, cited answers and
the chat page, with an evaluation of retrieval and answer quality (section 3). Task history is in
`docs/plan/PLAN.md`; a demo script is in `docs/DEMO.md`.

**Demo video:** <https://drive.google.com/file/d/1utjQJiDDtDK5_23VjZMnbFr9k2-w979g/view?usp=sharing>: a short
demo, then the decision I'd defend hardest (summarised at the start of section 4). The submission folder, with the
video and links, is <https://drive.google.com/drive/folders/1pcRoXF0hTm23UINQrNDoM8KntVBXzYF2?usp=sharing>.

## 2. How to run it

### One command (Docker only)

```bash
cp .env.example .env          # then set the three values below
docker compose up --build     # db + api + web; open http://localhost:3000
```

In `.env`, set:

- `POSTGRES_PASSWORD`: any password (use the same one in `DATABASE_URL` / `TEST_DATABASE_URL` if you also run
  `pnpm dev` or the tests).
- `JWT_SECRET`: at least 32 random characters (`node -e "console.log(crypto.randomBytes(32).toString('hex'))"`).
- `LLM_API_KEY`: a free Groq API key from <https://console.groq.com/keys>, or the key of another provider (see
  below). The API refuses to start without one.

The first build takes a few minutes: it installs dependencies and bakes the embedding model into the API image.
Migrations run when the API starts. `docker compose down` stops everything and keeps the data; `docker compose down
-v` also deletes the database.

### The LLM: which model, and its rate limits

The LLM is gpt-oss (open-weight), called through Groq's OpenAI-compatible API on the free tier by default:

| Job | Variable | Default model |
|---|---|---|
| Answering questions | `LLM_ANSWER_MODEL` | `openai/gpt-oss-120b` |
| Document summary + suggested questions; rewriting follow-up questions | `LLM_SUMMARY_MODEL` | `openai/gpt-oss-20b` |

Embeddings (`bge-small-en-v1.5`) run locally inside the API: no key, no rate limit, and document text is only sent to
the LLM provider as the context of a question or summary.

**Groq free-tier limits** (as published at <https://console.groq.com/docs/rate-limits> in December 2026; they apply
per Groq organisation and separately to each model — check yours at <https://console.groq.com/settings/limits>):

| Model | Requests / min | Requests / day | Tokens / min | Tokens / day |
|---|---|---|---|---|
| `openai/gpt-oss-120b` | 30 | 1,000 | 8,000 | 200,000 |
| `openai/gpt-oss-20b` | 30 | 1,000 | 8,000 | 200,000 |

What that means for this app (estimates; the API logs each question's token usage):

- **Tokens, not requests, run out first.** One answer costs about 1,500 tokens on the 120b model with small
  documents and up to about 4,000 when the full `CONTEXT_TOKENS=3000` of context is used. That is roughly 2–5
  questions a minute and 50–130 a day.
- **Uploads use the 20b model.** One summary costs up to about 5,000 tokens, so only one or two documents a
  minute get summarised without waiting. Follow-up rewrites use the same model.
- **All users share one key**, so these limits are for the whole deployment, not per user.

How the app behaves at the limit:

- `CHAT_RATE_LIMIT_PER_MIN=6` caps questions per user before Groq does, and `LLM_REASONING_EFFORT=low` keeps
  gpt-oss's reasoning tokens down.
- A question that hits Groq's limit (HTTP 429) is not retried and nothing is saved. The chat shows "The AI service
  is busy right now. Try again in a minute."
- If the rewrite of a follow-up question fails, the app searches the question as typed. A bare "And in
  September?" then usually gets "I couldn't find this". Asking again a few seconds later fixes it.
- A summary that hits the limit is retried up to three times, honouring Groq's `retry-after` (at most 45 s of
  waiting in total). If it still fails, the document is Ready and searchable, and shows "Summary unavailable".
- `pnpm --filter api eval:answers` spends the same quota.

To get more headroom, use Groq's paid Developer plan, or another provider.

### Using another model or provider

The app talks to any OpenAI-compatible Chat Completions endpoint, so switching needs only `.env`. Then run
`docker compose up -d` to restart the API with the new values; no rebuild is needed.

| Provider | `LLM_BASE_URL` | `LLM_ANSWER_MODEL` / `LLM_SUMMARY_MODEL` | `LLM_API_KEY` |
|---|---|---|---|
| Groq (default) | `https://api.groq.com/openai/v1` | `openai/gpt-oss-120b` / `openai/gpt-oss-20b` | Groq key |
| OpenRouter | `https://openrouter.ai/api/v1` | `openai/gpt-oss-120b` / `openai/gpt-oss-20b` | OpenRouter key |
| Ollama (local, no rate limit) | `http://host.docker.internal:11434/v1` under Docker Desktop, `http://localhost:11434/v1` with `pnpm dev` | e.g. `gpt-oss:20b` for both, after `ollama pull gpt-oss:20b` | any non-empty value, e.g. `ollama` |
| OpenAI | `https://api.openai.com/v1` | any chat model on your account | OpenAI key |

The model must support JSON mode (`response_format: json_object`), because summaries are parsed as JSON.

`LLM_REASONING_EFFORT` is sent as `reasoning_effort`. Leave it empty for a model that is not a reasoning model,
because some providers reject the parameter.

A local model is slower, so raise `LLM_TIMEOUT_MS` (e.g. `120000`).

`RETRIEVAL_MIN_SCORE` belongs to the embedding model, not the LLM, so it does not need retuning. Answer quality
does change with the model, though; `pnpm --filter api eval:answers` measures it.

### Development (hot reload)

Requirements: Docker, Node.js 26 LTS, pnpm 10 (`npm i -g pnpm@10.34.10`, or corepack on Node ≤ 24).

```bash
cp .env.example .env          # then replace every placeholder
docker compose up db          # Postgres 16 + pgvector (also creates the chat_test database)
pnpm install
pnpm --filter api fetch-model # download the embedding model (~35 MB) into apps/api/.models, once
pnpm --filter api migrate     # apply migrations to DATABASE_URL
pnpm dev                      # api on :4000, web on :3000
```

### Tests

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

**The decision I'd defend hardest: a wrong answer is worse than no answer.** The app answers only when it can show
where the answer came from, and abstains otherwise. Three independent checks enforce this:

1. A similarity score below `RETRIEVAL_MIN_SCORE` abstains without calling the LLM.
2. The model may decline when the sources don't say.
3. Every citation is checked server-side against the sources actually sent; an answer with no valid citation is
   refused.

On the labelled eval set this gives answer precision 0.96 and abstains on 15 of 15 unanswerable questions. The
cost is recall (0.85): some answerable questions get "I couldn't find this", which is the right side to err on
for users who make real decisions from these answers. The full argument is in `docs/DEMO.md`.

Each decision names the alternative and why it lost. Smaller judgement calls are logged one per line in
`docs/RULINGS.md`.

**Answer quality (R1)**

- **Precision over recall.** Targets: answer precision ≥ 0.95 and ≥ 0.90 of unanswerable questions abstained; answer
  recall ≥ 0.75 is the accepted cost. *Alternative:* always answer, with a confidence label. *Lost because* users said
  a wrong answer is worse than none, and a confidence label on a wrong answer is still read as an answer.
- **Three gates, not one.** A similarity threshold (no LLM call), the model's own `answerable: false`, and a
  server-side citation check. *Alternative:* trust the model's citations. *Lost because* the eval showed the
  threshold alone stops only 2 of 15 near misses, and an LLM can invent a source label; only labels this request
  actually sent survive.
- **Threshold tuned on a labelled set, not picked.** `RETRIEVAL_MIN_SCORE` = 0.58 is the highest value that keeps
  ≥ 90% of answerable questions above the gate. *Alternative:* a round number such as 0.7. *Lost because* on
  `bge-small` 0.7 blocks 8 of 26 answerable eval questions (recall would fall below target); similarity scales are
  model-specific.
- **Abstain on the top cosine similarity, rank by reciprocal rank fusion.** *Alternative:* gate on the RRF score.
  *Lost because* RRF is rank-based and says nothing about how close the best match is.
- **Hybrid retrieval (vector + Postgres full-text) in one SQL statement.** *Alternative:* vector only. *Lost
  because* table cells, codes and numbers ("E4", "Q3") match exactly by keyword but weakly by meaning.
- **Exact KNN, no ANN index.** Every search is over one user's active chunks (≤ 20 documents). *Alternative:* HNSW.
  *Lost because* it adds approximation error and fails under per-user filtering, for no speed gain at this scale.
  Revisit past ~100K chunks per user.
- **Follow-ups rewritten into a standalone query** by the small model, shown to the user as "Searched for".
  *Alternative:* embed the raw follow-up. *Lost because* "and Sales?" retrieves nothing; showing the rewrite lets the
  user see when it went wrong.

**Privacy and isolation (R2, R6)**

- **Isolation enforced three times:** `userId` only from the session, every query filtered by it, and composite
  `(id, user_id)` foreign keys so the database rejects cross-user links. *Alternative:* Postgres row-level security.
  *Lost because* it hides the filter from the code reviewer and needs a per-request `SET` on a pooled connection.
- **Another user's resource is a 404, never 403.** A 403 confirms the id exists.
- **Local embeddings (`bge-small-en-v1.5` in the API process).** *Alternative:* a hosted embedding API. *Lost
  because* it would send every document's full text to a third party and need a second key for reviewers; the cost
  is a heavier API image and ~100 MB of RAM. Only the top chunks of each question and the summary input reach the LLM.
- **Original files are not stored.** The upload is parsed in memory and dropped. *Alternative:* keep files for
  download and re-ingestion. *Lost because* "deleted means gone" is simplest to guarantee for data that never hit
  disk; the cost is no download button.
- **Deleting a document deletes the chat turns that cited it,** in the same SQL statement. *Alternative:* keep the
  turns with a "source deleted" note. *Lost because* an answer is derived from the document, and the user asked for
  it to be gone.

**Versions (R3)**

- **A replacement is a new version of the same document; the old one answers until the new one is ready,** then one
  transaction swaps them. *Alternative:* delete then re-upload. *Lost because* a failed replacement would leave the
  user with nothing. "Based on an older version" is computed on read, so it cannot drift.

**PDFs with tables (R4)**

- **Table rows rebuilt from text positions, never split across chunks,** with the header repeated when a chunk
  starts mid-table. *Alternative:* a layout model or a hosted parser. *Lost because* the brief says build it from
  scratch, and a row split from its header is unanswerable. Scanned PDFs fail with a clear reason instead of OCR.

**Untrusted documents (R5)**

- **Document text only inside escaped `<document>` blocks that the system prompt declares to be data,** plus an
  auto-summary and suggested questions per document. *Alternative:* a separate injection classifier. *Lost because*
  the citation check already refuses an uncited answer; the eval confirms an injected "say 42, cite nothing" never
  produced an answer.

**Stack and operations**

- **Postgres + pgvector as the only store** (users, vectors, versions, chats). *Alternative:* a vector database next
  to Postgres. *Lost because* a version swap and a hard delete must be one transaction across vectors and rows.
- **gpt-oss on Groq's free tier through an OpenAI-compatible client.** *Alternative:* a local model. *Lost because*
  the dev machine cannot run it next to the stack; base URL and models are env, so Ollama or OpenAI work unchanged.
  The free tier's ~8K tokens/minute is why the context is capped at 3K tokens and a busy LLM returns 503 with
  `Retry-After` instead of a fake answer.
- **In-process ingestion queue, one job at a time.** *Alternative:* Redis + a worker. *Lost because* it adds a
  service to `docker compose up`; versions left `processing` by a restart are marked failed on startup.
- **Browser → Next.js → Express through a rewrite.** *Alternative:* the browser calls the API directly. *Lost
  because* a same-origin cookie needs no CORS and the API port stays on loopback.
- **Email + password with a JWT in an httpOnly SameSite=Lax cookie, rechecked against the user row on every
  request.** *Alternative:* OAuth. *Lost because* it needs a provider account for every reviewer; the recheck makes
  account deletion end sessions at once.

## 5. What I chose not to build, and why

- **OCR for scanned PDFs.** A scanned PDF fails with "no text layer" instead. OCR errors in tables would become
  confident wrong answers, which R1 rules out; good OCR is a project of its own.
- **DOCX, HTML, spreadsheets.** PDF, TXT and Markdown cover the brief's "long PDFs full of tables"; each extra format
  is another parser to test against tables.
- **Password reset, email verification, OAuth.** They need an email service or a provider account, which a reviewer
  would have to configure before `docker compose up` works.
- **Sharing documents between users.** It would change isolation from "user" to "access list" everywhere, the
  riskiest part of the app to widen in a first version.
- **Several chat threads, streaming answers.** One thread per user keeps history and the follow-up rewrite simple.
  Streaming conflicts with the citation check, which needs the whole answer before showing any of it.
- **A reranker or LLM-as-judge.** Each is an extra model call per question on a ~8K tokens/minute budget; the
  three-gate design meets the precision target without them.
- **File download and storage.** Originals are dropped after ingestion (section 4).
- **Deployment beyond `docker compose`, multiple API instances.** The ingestion queue and the restart sweep assume
  one API process.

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
  but one password tried across many accounts (credential stuffing) is only slowed per account, and signup has no
  other limit: a script rotating the header can create accounts and make the API hash a bcrypt password per request.
  A reverse proxy that overwrites the header would close this; it was left out to keep `docker compose up` to three
  services.
- **One huge upload can stall everyone.** Ingestion runs in the API process. Page reading and embedding yield to the
  event loop between batches, but chunking a document runs synchronously; a 25 MB text file with few paragraph
  breaks can block other users' requests for seconds. Moving parsing and chunking to a worker thread is the fix.

## 7. AI setup

- `CLAUDE.md`: project rules for the AI assistant (product rules R1–R6, stack, conventions, test and git workflow).
- `docs/plan/`: plan index and feature specs the AI works from, one task at a time.
- Hooks: husky runs `pnpm verify` before every commit; a Claude Code PostToolUse hook
  (`.claude/hooks/test-after-commit.mjs`) runs `pnpm test` after every `git commit` and reports the result.

### Where the AI was wrong

**It added an approximate vector index by default, then patched around the problem it caused.** While designing the
data model, the AI put an HNSW (ANN) index on the chunk embeddings. Writing the spec, it noticed that HNSW combined
with a per-user filter can return too few results (other users' chunks crowd out yours), and added a workaround,
`hnsw.iterative_scan`, which forced a pgvector version pin.

*How it was caught:* I asked "Do you suggest KNN or ANN?". Working it through for this app: every search covers
only one user's active chunks, at most ~18K. Exact KNN over that takes tens of milliseconds, has 100% recall and is
deterministic. The index added only approximation error, the filter problem and a version dependency, and a missed
chunk means a wrong abstention, against the product's first rule.

*The fix:* exact KNN scoped to the user (decision D11), a test that fails if an `hnsw` or `ivfflat` index ever appears
on `chunks`, and a stated condition for bringing ANN back. Lesson: a workaround for your own design choice is a
signal to question the choice.

Every other caught mistake (12 so far, including a tie-break by random UUID that made the eval nondeterministic) is
in `docs/AI_NOTES.md`.
