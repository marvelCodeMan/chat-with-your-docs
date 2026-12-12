# 00 — Foundation

> **As built (T1):** Node **26 LTS** (D15), not 22. pnpm **10.34.10** pinned via `packageManager`: corepack 0.33
> cannot start pnpm 12's native binary, and Node 26 ships without corepack. **TypeScript 6.0**, not 7:
> typescript-eslint and eslint-config-next accept `<6.1`. **ESLint 10** with a pnpm peer override; eslint-config-next
> 16.5 patches its older plugins for ESLint 10 (`fixupPluginRules`). One root `eslint.config.js` lints every workspace,
> so eslint-config-next is a root dev dependency. Prettier skips Markdown (docs are hand-wrapped). The api/web runtime
> dependencies of later specs (multer, unpdf, transformers, openai) are added by the task that first uses them.
> `next-env.d.ts` is generated, so it is gitignored. The PostToolUse hook is the script
> `.claude/hooks/test-after-commit.mjs`.
>
> **As built (T2):** `createApp(deps)` takes `{ config, mountExtra? }`. The pg pool is the one process-wide pool in
> `db/pool.ts`, which `queryerFor()` returns, so it is not passed as a dependency. `mountExtra` mounts extra routes
> before the 404 handler and is used only by tests (for example, a route that throws). In `test`, `config.databaseUrl`
> is `TEST_DATABASE_URL`. The error-code union adds `PAYLOAD_TOO_LARGE` (413, for a JSON body over 100 kb). A
> `VALIDATION_ERROR` message lists the invalid field paths. Errors are logged as class, SQL state and stack frames; the
> message line is dropped because it can carry row values. Test global setup drops and re-creates the `public` schema
> of `chat_test` and then migrates. The compose `db` service and `.env.example` land with T2 because the integration
> tests need them; T3 adds the api and web services.
>
> **As built (T3):** the Dockerfiles live in `docker/` (`api.Dockerfile`, `web.Dockerfile`; the build context is the
> repo root). Base image `node:26.15.0-slim` (Debian). The api runtime is `pnpm deploy --prod` output plus `dist/` and
> `migrations/`, run as the `node` user. `API_INTERNAL_URL` is a web **build argument**, because Next.js resolves
> rewrite destinations at build time. Only `db` and `api` read `.env`: the web container needs no secrets, so it does
> not get the JWT secret or the LLM key. In compose the api runs with `NODE_ENV=production` and has a healthcheck
> (`/api/health`); web waits until the api is healthy.

**Goal:** a clean clone runs with one command, every workspace typechecks, lints and tests, and
every later spec has a config, DB, error and test harness to build on.
**Rules served:** R2 (secrets & config hygiene, privacy-safe logging), R6 (transactions via `queryerFor`).
**Tasks:** T1 (§Repo, §Tooling), T2 (§Backend), T3 (§Docker), T5 (§Frontend, with 02).

## Repo

```
apps/api/        @chat/api      Express 5, ESM, built with tsup
apps/web/        @chat/web      Next.js App Router + Tailwind
packages/shared/ @chat/shared   zod schemas + inferred types, consumed as TS source
docker/db/init.sql              creates chat_test database
docs/plan/ · docs/RULINGS.md · docs/AI_NOTES.md · README.md (7 section headings, CLAUDE.md order)
.env.example · .gitignore · .gitattributes · .dockerignore · docker-compose.yml
```

Decisions:
- pnpm workspaces, Node 22 LTS (`engines` + `.nvmrc`), `"type": "module"` everywhere.
- One `tsconfig.base.json` (`strict`, `noUncheckedIndexedAccess`, `exactOptionalPropertyTypes` off);
  each workspace extends it.
- `@chat/shared` is not built: the api bundles it via tsup, the web compiles it via `transpilePackages`.
- `.gitattributes`: `* text=auto eol=lf` (Windows dev machine; keeps diffs and shell scripts sane).
- `.gitignore` before the first commit: `node_modules`, `.env`, `.env.*` except `.env.example`,
  `dist`, `.next`, `coverage`, model cache dir.

### Dependencies (approved as a set with this spec)

| Workspace | Runtime | Dev |
|---|---|---|
| root | — | typescript, eslint (+ typescript-eslint, eslint-config-next for web), prettier, husky, vitest |
| api | express@5, pg, zod, helmet, express-rate-limit, cookie-parser, jsonwebtoken, bcryptjs, multer, unpdf, @huggingface/transformers, openai (SDK for any OpenAI-compatible endpoint) | tsup, tsx, supertest, @types/* |
| web | next, react, react-dom, zod, tailwindcss | @testing-library/react, @testing-library/user-event, @testing-library/jest-dom, jsdom, @vitejs/plugin-react |
| shared | zod | — |

UI primitive libraries (shadcn/Radix) are decided in 02. Anything else → ask first.

## Tooling

Root scripts (the names `CLAUDE.md` refers to):

| Script | Does |
|---|---|
| `dev` | api (tsx watch) + web (next dev) in parallel; db from `docker compose up db` |
| `build` | all workspaces |
| `test` | all Vitest projects: api unit, api integration, web, shared |
| `typecheck` | `tsc --noEmit` in every workspace |
| `lint` | eslint (flat config) + prettier check |
| `verify` | typecheck → lint → test; stops at first failure |
| `--filter api migrate` | apply migrations to `DATABASE_URL` |

Hooks:
- **husky pre-commit:** `pnpm verify`. A red commit is impossible without `--no-verify`, which is forbidden.
- **Claude Code PostToolUse hook** (project `.claude/settings.json`, set up with the `update-config`
  skill): after a Bash call that ran `git commit`, run `pnpm test` and surface the result.

## Backend

### Config — `src/config/env.ts`
Only module that reads `process.env`. zod-parsed once at startup into a frozen, typed `config`.

| Var | Rule | Default |
|---|---|---|
| `NODE_ENV` | `development` \| `test` \| `production` | `development` |
| `API_PORT` | int | `4000` |
| `DATABASE_URL` | postgres URL, required | — |
| `TEST_DATABASE_URL` | required when `NODE_ENV=test`; must name a database ending in `_test`, different from `DATABASE_URL` (global test setup drops its schema) | — |
| `JWT_SECRET` | required, ≥ 32 chars, not the `replace-with…` placeholder | — |
| `COOKIE_SECURE` | required, `true` \| `false`: session cookie `Secure` flag (true only behind HTTPS) | — |
| `LLM_API_KEY` | required except in `test` (Ollama: any non-empty value) | — |
| `LLM_BASE_URL` | URL | `https://api.groq.com/openai/v1` |
| `LLM_ANSWER_MODEL` | string | `openai/gpt-oss-120b` |
| `LLM_SUMMARY_MODEL` | string | `openai/gpt-oss-20b` |
| `BCRYPT_COST` | int 4–14 | `12` (tests set 4) |
| `AUTH_RATE_LIMIT_PER_MIN` | int | `10` |
| `MAX_UPLOAD_MB` | int | `25` |
| `MAX_DOCUMENTS_PER_USER` | int ≥ 1 (04 DO3) | `20` |
| `CHUNK_TOKENS`, `CHUNK_OVERLAP_TOKENS`, `MAX_PDF_PAGES`, `INGEST_QUEUE_MAX`, `SUMMARY_INPUT_TOKENS`, `LLM_TIMEOUT_MS`, `EMBEDDING_CACHE_DIR` | defined in 05 §Config | see 05 |
| `RETRIEVAL_MIN_SCORE`, `TOP_K`, `VECTOR_K`, `KEYWORD_K`, `CONTEXT_TOKENS`, `HISTORY_TURNS`, `CHAT_RATE_LIMIT_PER_MIN`, `LLM_REASONING_EFFORT` | defined in 06-rag §Config | see 06 |

Failure: process exits non-zero, printing **names** of missing/invalid vars, never values.

### DB — `src/db/`
- `pool.ts`: one `pg.Pool` per process.
- `queryerFor(client?)`: returns the client if given, else the pool — so repository functions run
  inside or outside a transaction unchanged.
- `withTransaction(fn)`: BEGIN / COMMIT / ROLLBACK-on-throw, always releases the client.

### Migrations — `src/db/migrate.ts`
- Files: `apps/api/migrations/NNN_name.sql`, applied in numeric order.
- Tracking table `schema_migrations(id text primary key, checksum text, applied_at timestamptz)`.
- Each file runs in its own transaction with its tracking row; failure rolls back both.
- An applied file whose checksum changed → abort with an error naming the file.
- Run on api container start before listening; `pnpm --filter api migrate` for dev; test global setup for tests.

### App skeleton
- `createApp(deps)` builds the Express app with injected dependencies (db, providers, config) so
  Supertest can create it with fakes; `server.ts` only wires real deps and listens.
- Middleware order: request-id → helmet → `express.json({ limit: '100kb' })` → cookie-parser →
  routes under `/api` → 404 handler → error handler.
- No CORS middleware (D6: same-origin via Next rewrites).
- `GET /api/health` → `200 { status: "ok", db: "ok" }`; DB unreachable → `503 { status: "degraded", db: "down" }`.

### Errors
- `AppError(status, code, message)`; codes are a const union in `@chat/shared` (`ERROR_CODES`).
- Error response shape (shared schema `ErrorResponse`): `{ error: { code, message } }`.
- Error handler: `AppError` → its status/code/message. zod error → 400 `VALIDATION_ERROR` with
  field paths only. Malformed JSON → 400 `INVALID_JSON`. Anything else → 500 `INTERNAL` with a
  generic message; the real error is logged with request id, never returned.

### Logging
- `src/lib/logger.ts`: JSON lines to stdout — `level, msg, requestId, userId?, durationMs?, code?`.
- Never logs request bodies, document text, chunks, questions, answers, cookies or tokens.

## Docker

- `db`: `pgvector/pgvector:pg16`, named volume, healthcheck `pg_isready`, mounts `docker/db/init.sql`
  (creates `chat_test`). Port 5432 published on 127.0.0.1 only, for local dev/tests.
- `api`: multi-stage build (pnpm install → tsup build → slim runtime). `depends_on: db (healthy)`.
  Entrypoint: migrate, then start. Port 4000 published on 127.0.0.1 only (debugging); the browser reaches it through web.
- `web`: multi-stage Next build (standalone output). Env `API_INTERNAL_URL=http://api:4000`. Port 3000.
- All services read `.env`. 05 extends the api image with the embedding model download.

## Frontend

Scaffold only — layout and components are 02.
- Next.js App Router + Tailwind; `next.config` rewrites `/api/:path*` → `${API_INTERNAL_URL}/api/:path*`;
  `transpilePackages: ['@chat/shared']`; `output: 'standalone'`.
- Vitest (jsdom) + RTL + jest-dom setup file; `@/` path alias.

## Tests

Unit (`apps/api/src/**/*.test.ts`):
- env: missing `JWT_SECRET` → throws, message contains `JWT_SECRET` and not any value.
- env: `JWT_SECRET` of 31 chars → rejected; 32 → accepted; the `.env.example` placeholder → rejected.
- env: `COOKIE_SECURE` missing or not `true`/`false` → rejected.
- env: in test, a `TEST_DATABASE_URL` equal to `DATABASE_URL` or not ending in `_test` → rejected.
- env: `NODE_ENV=test` without `LLM_API_KEY` → valid; `production` without it → rejected.
- env: no `LLM_BASE_URL` / model vars → Groq URL and gpt-oss defaults applied; `LLM_BASE_URL=not-a-url` → rejected.
- env: valid minimal env → defaults applied (`API_PORT` 4000, `BCRYPT_COST` 12, `MAX_UPLOAD_MB` 25).
- `queryerFor(client)` returns the client; `queryerFor()` returns the pool.

Integration (`apps/api/test/**`, real `chat_test` DB, run serially):
- Migrations: fresh DB → all applied in order; second run → applies none; changed checksum on an
  applied file → aborts naming it; a file with invalid SQL → not recorded and no partial schema left.
- `withTransaction`: throw inside → no rows persisted; success → committed.
- `GET /api/health` → 200 `{status:"ok",db:"ok"}`.
- `GET /api/nope` → 404 `{error:{code:"NOT_FOUND"}}`.
- Route throwing `new Error("secret-detail")` → 500, body has code `INTERNAL`, body does not contain `secret-detail`.
- Body `{bad json` with JSON content type → 400 `INVALID_JSON`.
- Response headers include helmet defaults (e.g. `x-content-type-options: nosniff`).

Harness: global setup migrates `chat_test` once; `beforeEach` truncates all app tables (`TRUNCATE … CASCADE`).
If the test DB is unreachable, integration tests **fail** with a message telling you to run
`docker compose up db` — they never silently skip.

Web: root page renders without crashing (smoke).

## Acceptance

- Clean clone + `.env` copied from `.env.example` with real secrets → `docker compose up` serves the
  web app on :3000 and `/api/health` returns ok through the web origin.
- `pnpm verify` green; a commit with a failing test is blocked by the pre-commit hook.
- `git log -p` shows no secrets; `.env.example` lists every var in the config table.
