# AI mistakes log

One entry per caught mistake: `date · what the AI did · how it was caught · the fix`.
The entry marked **README** is the one promoted to README → "Where the AI was wrong".

---

**2026-12-12 · ANN index chosen without checking scale or isolation** · **README**

- **What the AI did:** it put an HNSW (approximate nearest neighbour) index into the stack and the data model by
  default. While writing the data-model spec, it noticed that HNSW combined with a per-user filter can return too
  few results: other users' chunks crowd out the user's own nearest neighbours. Instead of questioning the index, it
  **added a workaround** (`hnsw.iterative_scan`), which forced a pgvector ≥ 0.8 version pin and an open question about
  the Docker image tag.
- **How it was caught:** the user asked directly, "Do you suggest KNN or ANN?". Working through it for this app showed
  that every search is limited to one user's active chunks, capped by the 20-document limit (worst case ≈ 18K chunks):
  - Exact KNN over that set takes tens of milliseconds, has 100% recall and is deterministic.
  - The ANN index only added approximation error, the filter problem, index maintenance on every insert, and a
    version dependency.
  - It also worked against the product's first rule: a missed chunk means a wrong abstention, or an answer from a
    worse passage.
- **The fix:** decision D11 (exact KNN scoped to the user, no ANN index):
  - removed the HNSW index and the version pin from `01-data-model`;
  - updated the `CLAUDE.md` stack line;
  - added a test that fails if any `hnsw`/`ivfflat` index appears on `chunks`;
  - recorded when ANN should come back (more than ~100K chunks per user, or retrieval p95 above ~100 ms).
- **Lesson:** an approximate index is a scaling tool. It should be justified by the data size, not added by default;
  and a workaround for your own design choice is a signal to question the choice.

---

**2026-12-12 · Hard-delete order left a silent R6 hole**

- **What the AI did:** in `01-data-model` it made `citations → documents` cascade on delete, and said 04 would
  delete the citing chat turns "in the same transaction". It did not notice that citations are the only link from a
  document to its turns. If the document is deleted first, the cascade removes that link, and the turns (with answers
  built from the deleted document) silently survive.
- **How it was caught:** the user asked "Are you sure about the schema?", which prompted a line-by-line re-review.
- **The fix:** 01 M14 now requires one statement (a data-modifying CTE) that deletes the citing turns and the document
  from the same snapshot. A delete-order test fails if the statement is ever split in the wrong order.

---

**2026-12-12 · Diagnosed slow test cleanup as lock contention; it was disk sync**

- **What the AI did:** six data-model tests timed out in `beforeEach` on `TRUNCATE … CASCADE`. The AI assumed another
  test file was holding a lock and started looking for a leaked transaction.
- **How it was caught:** sampling `pg_stat_activity` during a full run showed the TRUNCATE `active` on wait event
  `IO:DataFileImmediateSync` with no blocker: TRUNCATE fsyncs new relation files, and a parallel `docker compose build`
  was saturating the Docker Desktop disk.
- **The fix:** the harness clears tables with child-first `DELETE` (no new files, no fsync); the integration run went
  from 13 s to 5 s and no longer depends on disk load. Spec 01 carries an "As built" note.
- **Lesson:** measure before theorising: one look at the wait event named the cause.

---

**2026-12-12 · Post-commit test ran on the working tree, not the commit**

- **What the AI did:** to keep later work out of the T3 commit, it stashed unstaged files, committed and ran
  `git stash pop` in the same shell call. The Claude Code PostToolUse hook fires after the whole call, so its
  `pnpm test` ran on the restored working tree (59 tests), not the committed tree.
- **How it was caught:** the hook's report showed a test count larger than the commit could contain.
- **The fix:** the husky pre-commit `verify` had already run on the exact committed tree, so that commit was green;
  from then on, the commit and the `stash pop` run in separate calls.

---

**2026-12-12 · A flaky failure was rerun before its log was kept**

- **What the AI did:** one `pnpm verify` run failed 10 integration tests (FK violations, duplicate emails: signs of
  one test's queries overlapping another's cleanup). The AI had filtered the output to error lines only, so the full
  log, which would show whether a test timed out first, was gone; eight reruns all passed.
- **How it was caught:** reconstructing the cause needed the missing log. The AI confirmed from Vitest's resolved
  config that integration files do run one at a time, leaving a timed-out test (slow WAL flushes on the Docker
  Desktop disk) as the most likely cause, but not a proven one.
- **The fix:** `chat_test` now runs with `synchronous_commit = off`, removing the disk wait every test commit paid.
  If it recurs, the full log is saved before any rerun.
- **Lesson:** on a flaky failure, save the complete output first; a rerun destroys the evidence.

---

**2026-12-12 · T7 ticked before its acceptance criteria were run**

- **What the AI did:** committed T7 and reported it done after unit, integration and RTL tests passed, without
  running the Acceptance lists in specs 02 and 03 against the real app. When it did, every page returned 404: `docker
  compose up -d --build` rebuilt the web image but restarted the old, stopped pre-T5 web container instead of
  recreating it. The AI then blamed a concurrent session for the newer image before checking timestamps, which
  showed the image was its own build.
- **How it was caught:** the user said to finish T7 first; reading the acceptance sections and running them
  surfaced the 404s.
- **The fix:** `docker compose up -d --force-recreate --no-deps web`, then every acceptance item from 02 and 03 was
  run in Chromium through Playwright (two isolated accounts, logout across tabs, reloads, keyboard-only header and
  dialog, 375 px, headers, account deletion). All passed; test accounts were deleted afterwards.
- **Lesson:** a task is done when its spec's Acceptance list has been run against the composed app, and the
  container's image ID matches the fresh build.

---

**2026-12-12 · Auth hardening gaps found by Checkpoint Review 1**

- **What the AI did:** in T3/T6 it set `trust proxy 1` and keyed the auth limiter on `req.ip`, assuming the Next.js
  rewrite overwrites `X-Forwarded-For`; Next only fills it when absent, so a forged header gave every request a fresh
  bucket. It also left `DELETE /api/auth/account` (a bcrypt password check) unlimited, tied the cookie's `Secure`
  flag to `NODE_ENV` while compose serves production over HTTP, published Postgres and the api on all interfaces,
  and let `pnpm test` drop the schema of whatever database `TEST_DATABASE_URL` named.
- **How it was caught:** the planned code review; the bypass was then reproduced on the running stack (12 logins
  with rotating `X-Forwarded-For`, no 429).
- **The fix:** per-account and per-user limiters, a required `COOKIE_SECURE`, loopback-only ports, a `*_test` guard
  in config, and a placeholder-secret check; each has a test.
- **Lesson:** a header that crosses a proxy is client input unless the proxy provably overwrites it; read the
  proxy's code before trusting it.
## 2026-12-12 · The post-commit hook tested the wrong checkout

- **What the AI did:** wrote `.claude/hooks/test-after-commit.mjs` to run `pnpm test` in `$CLAUDE_PROJECT_DIR`,
  assuming every commit is made in the project directory.
- **How it was caught:** the first commit made from a git worktree (ingestion work, run alongside the main checkout)
  reported failing tests that a rerun inside the worktree did not reproduce. The hook had tested the main checkout's
  working tree, against the shared `chat_test` database that another session was using at the same moment.
- **The fix:** the hook resolves the repo from the tool call's `cwd` (`git rev-parse --show-toplevel`), falling back
  to the project directory. Each worktree also points `TEST_DATABASE_URL` at its own database in its `.env`, because
  the test setup drops and rebuilds that database on every run.
- **Lesson:** a hook that verifies "the committed tree" must locate that tree from the event, not from the session.

## 2026-12-12 · Offline embedding model loaded without a tokenizer

- **What the AI did:** loaded `bge-small-en-v1.5` offline with `allowRemoteModels = false` plus the pipeline's
  `cache_dir` / `local_files_only` options, assuming the download cache is also where offline loads look.
- **How it was caught:** the unit tests passed (they only cover the missing-model error); the manual
  `smoke:embed` against the real model failed with `this.tokenizer is not a function`. Probes showed the ONNX model
  loaded but the tokenizer came back as an empty object once remote models were off.
- **The fix:** offline loading goes through `env.localModelPath` (the library's documented offline mode), which reads
  the same `<dir>/<model id>/` tree the download writes. `smoke:embed` now reports dim 384, related 0.72 vs
  unrelated 0.24.
- **Lesson:** a provider behind a fake is only verified by running the real thing once; keep the manual smoke check.

## 2026-12-12 · Retrieval ties broken by random ids, called "deterministic"

- **What the AI did:** ordered equal full-text scores by chunk id in the retrieval SQL and described the retrieval
  eval as deterministic. Chunk ids are random UUIDs, created again on every ingestion.
- **How it was caught:** two `eval:retrieval` runs over identical documents reported different MRR (0.981, then
  0.962): one evidence chunk swapped keyword rank with a tied neighbour.
- **The fix:** keyword ties are ordered by vector distance (then id), and a test with four equal-score chunks checks
  the order follows similarity. Two consecutive runs now give identical results.

## 2026-12-12 · Eval evidence written with a straight apostrophe

- **What the AI did:** labelled the notice-period evidence as `60 days' written notice`, copied from the generator's
  source text.
- **How it was caught:** the first retrieval run reported that one answerable question's evidence was in no chunk.
  The stored chunk read `60 days’ written notice`: pdf.js decodes the base-14 font's quote as a typographic `’`.
- **The fix:** the evidence string is `60 days`; evidence strings avoid quotes. Retrieval itself had found the right
  chunk; only the label was wrong.

## 2026-12-12 · A server-side schema failure reported as the user's bad request

- **What the AI did:** shaped API responses with `Schema.parse(...)` in services (first in `chatService`). A row that
  breaks the contract throws a `ZodError`, which the error middleware maps to 400 `VALIDATION_ERROR`.
- **How it was caught:** a T9 test fixture left `completed_at` NULL on a ready version, and replacing a document
  answered 400 "Invalid fields: activeVersion.readyAt" to a request that was perfectly valid.
- **The fix:** both services shape responses through one helper, `lib/shapeResponse.ts`, which uses `safeParse`
  and throws a plain error (500). The fixture now sets `completed_at` as the pipeline does.

## 2026-12-12 · `.env.example` broke the one-command run it documents

- **What the AI did:** listed `EMBEDDING_CACHE_DIR=./.models` in `.env.example` for local development, while compose
  loads the same `.env` into the API container with `env_file`. That value overrides the image's
  `EMBEDDING_CACHE_DIR=/app/models`, so a reviewer following the README (`cp .env.example .env`) would get an API
  that exits at startup with "embedding model not found", and a web service that never starts.
- **How it was caught:** the final code review traced the variable through `env_file`; the author's own `.env` had
  no such line, so `docker compose up` always worked locally.
- **The fix:** compose sets `EMBEDDING_CACHE_DIR: /app/models` under the API's `environment:`, which wins over
  `env_file`.
- **Lesson:** test the run instructions with the example file, not with your own `.env`.

## 2026-12-12 · Hard delete raced a chat answer

- **What the AI did:** treated 01 M14's single delete statement as atomic against concurrent chat inserts. The
  statement's CTE picks the citing turns from its start snapshot, then waits for the document row; a turn committed
  during that wait survived with its citations cascaded away (R6, and an answer without citations, R1).
- **How it was caught:** noticed while building the chat insert (T10), reported, then confirmed by the final review.
- **The fix:** the service locks the document row (`SELECT … FOR UPDATE`) first, then runs the same statement in the
  same transaction, so its snapshot starts after every citing turn has committed or blocked. A test holds a chat
  insert open, starts the delete, commits, and checks the turn is gone.
