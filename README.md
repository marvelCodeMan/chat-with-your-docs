# Chat With Your Documents

## 1. What it is

A multi-user web app: sign up, upload PDF / TXT / Markdown files, and ask questions answered only from your own
documents, with page-level citations, or an honest "I couldn't find this". The retrieval-augmented generation (RAG)
pipeline is built from scratch: no RAG framework, no "chat with your docs" product.

Status: foundation, data model, auth (API and pages) and the web shell are built; the document, ingestion, RAG and chat tasks are next
(see `docs/plan/PLAN.md`).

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
- **Logs:** JSON lines with ids, status codes and timings only; never emails, document text, questions or answers.

_Ingestion, retrieval and the answer pipeline are described as they are built._

## 4. Decisions and trade-offs

_Folded in from `docs/RULINGS.md` in T12._

## 5. What I chose not to build, and why

_To be written._

## 6. Biggest risks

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
