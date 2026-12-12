# CLAUDE.md — ViralLens "Chat With Your Documents"

Multi-user web app: users sign up, upload their own documents, and ask questions answered by a
retrieval-augmented generation (RAG) pipeline **built from scratch** — no "chat with your docs"
product, template, or RAG framework (no LangChain / LlamaIndex). Plain libraries are fine.

## Where things live

- Brief: `ViralLens_Take-Home__Chat_With_Your_Documents.pdf` (local only, gitignored; the specs restate its requirements)
- Plan index + ordered task checklist: `docs/plan/PLAN.md` — the only place task status is tracked; tick tasks off when done
- Feature specs: `docs/plan/specs/NN-<feature>.md` — read only the spec(s) the current task links to, plus `02-web-shell.md` for any UI work. A spec has a Backend and/or Frontend section only where that layer has work: backend-only specs (e.g. `01-data-model`, `05-ingestion`) and frontend-only specs (`02-web-shell`) omit the other section entirely — no empty or placeholder sections. The schema lives only in `01-data-model.md`; other specs reference it, never copy it
- If implementation has to deviate from a spec, update the spec in the same commit
- Decisions, trade-offs, rationale: `README.md` → "Decisions and trade-offs" (rules here, reasons there)
- AI mistakes log: `docs/AI_NOTES.md` · judgement-call ledger: `docs/RULINGS.md`

## Product rules (R1–R6) — never weaken these

| # | Rule |
|---|---|
| R1 | **Abstain** when top retrieval score < `RETRIEVAL_MIN_SCORE` — return the abstain message without calling the LLM. Every answer carries **citations** (document, page, snippet). Cited chunk IDs are validated server-side against the retrieved set; no valid citation → abstain. |
| R2 | **Tenant isolation.** Every user-data table has `user_id`; every repository function takes `userId` and filters by it, including vector search. Another user's resource → **404**. Never log document text, chunks, questions or answers. No cross-user caching. |
| R3 | **Versioning.** A replacement ingests in the background; on success, one transaction activates it and deletes the previous version's chunks. Retrieval reads only the active version. Answers that cited a superseded version are labelled "based on an older version". |
| R4 | **PDFs with tables.** Parse page by page; every chunk keeps its page number; table rows are rebuilt from text positions (cells joined with ` \| `) and never split across chunks. Ingestion status: `processing` / `ready` / `failed`. No text layer (scanned PDF) → `failed` with a clear reason. |
| R5 | **Unknown / untrusted content.** Each document gets an auto-summary + suggested questions. Document text goes inside delimited `<document>` blocks; the system prompt treats it as data, never instructions. |
| R6 | **Hard delete.** Deleting a document removes all versions, chunks, embeddings, its summary, and every chat message that cited it — one transaction. Original files are not persisted after ingestion. Deleting an account removes all of that user's data. |

## Tech stack

- TypeScript `strict` everywhere · Node.js 26 LTS · pnpm workspaces (pnpm 10, pinned via `packageManager`)
- **Web:** Next.js (App Router) + Tailwind CSS; the browser calls only the web origin — Next rewrites `/api/*` to Express (same-origin cookie, no CORS)
- **API:** Express 5 · `zod` for all input, env and LLM-JSON validation · `helmet`, `cookie-parser`, `express-rate-limit` (auth + chat) · built with `tsup`
- **DB:** PostgreSQL 16 + pgvector (`pgvector/pgvector`, pg16), exact KNN scoped to the user (no ANN index); Postgres full-text search for the keyword half of hybrid retrieval · `pg` with hand-written SQL · numbered `.sql` migrations in `apps/api/migrations`
- **Auth:** email + password, `bcryptjs`, JWT in an httpOnly SameSite=Lax cookie. No OAuth / refresh tokens / reset.
- **Uploads:** `multer` memory storage, 25 MB max, PDF / TXT / MD only · **PDF parsing:** `unpdf`
- **LLM:** gpt-oss (open-weight) via any OpenAI-compatible endpoint, using the `openai` SDK with a configurable `LLM_BASE_URL` behind `LlmProvider`. Default: Groq free tier — `openai/gpt-oss-120b` (answers), `openai/gpt-oss-20b` (summaries; separate per-model quota). Swappable to Ollama / OpenRouter / OpenAI by env only
- **Embeddings:** `bge-small-en-v1.5` (384 dims) run locally via `@huggingface/transformers` behind `EmbeddingProvider` — no API key, document text never leaves the server; dimension defined once
- **Tests:** Vitest (api + web), Supertest, React Testing Library · **Lint:** ESLint + Prettier
- **Run:** `docker compose up` (db + api + web)

## Layout

```
apps/api/src/{config,routes,services,repositories,rag,providers,middleware}
apps/api/{migrations,test}      # test/ holds integration + flow tests and fixture docs
apps/web/                       # Next.js
packages/shared/                # zod schemas + types = API contract for api and web
docs/plan/PLAN.md               # index + task checklist
docs/plan/specs/                # 00-foundation, 01-data-model, 02-web-shell, 03-auth,
                                # 04-documents, 05-ingestion, 06-rag, 07-chat-ui
docs/AI_NOTES.md                # AI mistakes log
```

## Commands

```
docker compose up               # everything
pnpm dev                        # api + web watch mode (db: docker compose up db)
pnpm test                       # all tests (unit + integration + flow)
pnpm typecheck && pnpm lint
pnpm verify                     # typecheck → lint → test (the pre-commit hook runs this)
pnpm --filter api migrate
pnpm --filter api fetch-model   # embedding model into apps/api/.models (once; the Docker image bakes it in)
pnpm --filter api smoke:embed   # manual check of the real embedding model
pnpm --filter api eval:retrieval # RAG eval, real embedder, no LLM (chat_eval DB; not in pnpm test)
pnpm --filter api eval:answers  # RAG eval with the real LLM; by hand, spends LLM quota
```
Keep this list in sync with the real `package.json` scripts.

## Code conventions

- Layering is one-way: routes (validate → call service → shape response) → services (logic, no SQL) → repositories (all SQL) / rag / providers.
- **Repositories return, services throw.** A repository returns a row, rows or `null` — it never throws `AppError` or decides that `null` means 404. The service owns that decision.
- Repository functions take an optional DB client (one `queryerFor(client)` helper picks pool vs. transaction client), so the same function works inside and outside a transaction — no `if (client)` branches.
- **One file, one purpose.** A file that needs "and" to describe it is two files.
- **One definition per concept.** Search before writing a helper, predicate, type or fetch pattern; extend or parameterise an existing one. A third copy is a hard stop: extract it. Above all, the ownership / active-version filter is defined once and reused — duplicated security predicates drift.
- Types come from zod schemas (`z.infer`) in `packages/shared`; no `any`, no `@ts-ignore`. The web client parses every API response with the shared schema — never an `as` cast.
- Zero comments by default. Only a one- or two-line *why* the code cannot express (a load-bearing ordering, a race); never describe what the code does.
- `process.env` is read only in `apps/api/src/config`; missing config fails startup. No fallback secrets.
- LLM and embeddings are reached only through provider interfaces; tests use deterministic fakes.
- Errors: throw `AppError(status, code, message)`; one error middleware maps to JSON; never leak stacks or SQL errors. Ingestion failures set `status = 'failed'` with a user-safe reason — never swallow.
- Multi-step writes (version swap, delete, ingestion completion) run in one transaction.
- Tunables (`RETRIEVAL_MIN_SCORE`, `TOP_K`, chunk size/overlap, upload limit) live in config.
- Secrets only in `.env` (gitignored); every variable listed in `.env.example` with placeholders.

## SQL

- **Guarded writes:** ownership check and mutation are one statement — `UPDATE/DELETE … WHERE id = $1 AND user_id = $2 RETURNING …`; no rows returned → 404. Never read-then-write for authorization.
- **Never loop a query.** Read sets with `= ANY($1)`; bulk-insert chunks/embeddings with multi-row `unnest`, not one `INSERT` per chunk.
- Filter, join, sort and aggregate in SQL, not in JS. Name columns — no `SELECT *`. Use `EXISTS` for booleans.
- Every list query has a `LIMIT`. Independent reads run in parallel (`Promise.all`); sequential `await`s must actually depend on each other.
- Schema changes are a new numbered migration in the same commit as the code that needs them — never edit an applied migration.

## Testing

**No tests = not done.** Prefer TDD.

- **Add or modify tests whenever new code is added or changed** — unit tests (Vitest) for the module, in the same commit.
- **Whenever a new flow is added, add a test for the complete flow** — API flows end to end with Supertest against a real Postgres test DB; UI flows with React Testing Library.
- Each of R1–R6 must be covered by at least one test.
- LLM and embeddings use deterministic fakes; no real network calls in tests.
- Never skip, delete or weaken a test to get green — fix the code or ask.
- **"Verified" means it ran.** When reporting, name which suites actually ran (unit / integration / web). If one did not run (e.g. no test DB), say so explicitly — never imply it passed.

## Git workflow — run tests around every commit

- **Before each commit:** `pnpm typecheck && pnpm lint && pnpm test` must pass. Never commit red.
- **After each commit:** run `pnpm test` again on the committed tree and report the result. If anything fails, fixing it is the next commit — no new work until green.
- Small commits, one logical change each, conventional messages (`feat(api): …`, `test(rag): …`, `docs(readme): …`). Subject ~50 characters, short body; caveats go in chat, not the message. History is graded.
- Before committing, scan the staged diff for secrets. Never commit `.env`, build output or `node_modules`.

## README.md — keep current

Graded deliverable. Update it **in the same commit** as any change it describes. Required sections, in order:
1. What it is
2. How to run it (one command, env vars, running tests)
3. How it works (architecture, ingestion pipeline, retrieval + answer pipeline, how R1–R6 are enforced)
4. Decisions and trade-offs (each with the alternative and why it lost)
5. What I chose not to build, and why
6. Biggest risks
7. AI setup (this file, main prompts in `apps/api/src/rag/prompts.ts`) + "Where the AI was wrong"

## AI mistakes log

When the AI's output is caught being wrong (bug, bad assumption, unsafe query, misread of the brief),
append to `docs/AI_NOTES.md`: `date · what the AI did · how it was caught · the fix`. Promote the best
one to the README.

## Rulings ledger

Judgement calls made inside agreed work are settled without stopping, then appended to
`docs/RULINGS.md` as `Ruling: <what> — <why> — <cost if wrong>`. They feed the README's
"Decisions and trade-offs".

## Ask before

Propose options with a recommendation and wait for agreement before: adding a dependency not in
the stack above · any schema change beyond `01-data-model.md` · changing an API contract in
`packages/shared` · changing how any of R1–R6 is enforced · widening a refactor beyond the task.
If an ambiguity appears mid-task, finish everything that doesn't depend on it first, then ask.

## Out of scope (ask before touching)

OAuth, password reset, email verification, OCR, DOCX, sharing, multiple chat threads, streaming,
LLM-as-judge checks, deployment beyond docker compose.
