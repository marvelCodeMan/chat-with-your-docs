# Chat With Your Documents

## 1. What it is

A multi-user web app: sign up, upload PDF / TXT / Markdown files, and ask questions answered only from your own
documents, with page-level citations, or an honest "I couldn't find this". The retrieval-augmented generation (RAG)
pipeline is built from scratch: no RAG framework, no "chat with your docs" product.

Status: foundation, data model and auth API are in progress; see `docs/plan/PLAN.md`.

## 2. How to run it

Requirements: Docker, Node.js 26 LTS, pnpm 10 (`npm i -g pnpm@10.34.10`, or corepack on Node ≤ 24).

```bash
cp .env.example .env          # then replace every placeholder
docker compose up db          # Postgres 16 + pgvector (also creates the chat_test database)
pnpm install
pnpm --filter api migrate     # apply migrations to DATABASE_URL
pnpm dev                      # api on :4000, web on :3000
```

Tests (need `docker compose up db`; integration tests fail loudly if the database is unreachable):

```bash
pnpm test                     # shared + web + api unit + api integration
pnpm verify                   # typecheck → lint → test (the pre-commit hook runs this)
```

Every environment variable is listed with a placeholder in `.env.example`.

## 3. How it works

_To be written as the pipeline is built._

## 4. Decisions and trade-offs

_Folded in from `docs/RULINGS.md` in T12._

## 5. What I chose not to build, and why

_To be written._

## 6. Biggest risks

_To be written._

## 7. AI setup

- `CLAUDE.md`: project rules for the AI assistant (product rules R1–R6, stack, conventions, test and git workflow).
- `docs/plan/`: plan index and feature specs the AI works from, one task at a time.
- Hooks: husky runs `pnpm verify` before every commit; a Claude Code PostToolUse hook
  (`.claude/hooks/test-after-commit.mjs`) runs `pnpm test` after every `git commit` and reports the result.

### Where the AI was wrong

See `docs/AI_NOTES.md`; the best entry is promoted here in T12.
