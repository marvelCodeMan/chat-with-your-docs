# Rulings ledger

Judgement calls made inside agreed work, settled without stopping. Format:
`Ruling: <what> — <why> — <cost if wrong>`. They feed the README's "Decisions and trade-offs".

---

- Ruling: pin pnpm 10.34.10 through `packageManager` — corepack 0.33 cannot launch pnpm 12 (it ships a native
  binary) and Node 26 no longer bundles corepack; pnpm 10 is the newest line both can run — a contributor on pnpm 12
  gets a version warning and can still install.
- Ruling: TypeScript 6.0, not 7 — typescript-eslint and eslint-config-next both declare `typescript <6.1`, and type-aware
  lint must keep working — we miss TS 7's faster checker until the lint stack supports it.
- Ruling: ESLint 10 with a pnpm `peerDependencyRules` override — eslint-config-next 16.5 declares `eslint >=9` and
  wraps its older plugins with `fixupPluginRules`; ESLint 9 is end-of-life — a plugin API break would show up as a
  lint crash, and the fix is pinning ESLint 9.
- Ruling: one root `eslint.config.js` for all workspaces — one config cannot drift between api, web and shared — the
  Next preset is scoped to `apps/web/**` by hand, so a new web folder outside it would miss Next rules.
- Ruling: add each runtime dependency in the task that first uses it — keeps installs and the api image small until
  the code exists; the set was approved with spec 00 — none beyond a later `pnpm add`.
- Ruling: pgvector image pinned to `0.8.7-pg16`, not the four-day-old `1.0.0` — no ANN index means no feature of
  1.0 is needed, and 0.8.7 has a month of use — moving to 1.0 later is a one-line change.
- Ruling: Prettier ignores Markdown — docs and specs are hand-wrapped tables and prose that Prettier would reflow —
  Markdown formatting is checked only by review.
- Ruling: one process-wide pg pool in `db/pool.ts`, reached through `queryerFor()`, instead of a pool passed to
  `createApp` — the spec's `queryerFor(client?)` returns "the pool", so repositories need it without plumbing —
  a test cannot give one app a broken pool (the health 503 path is untested for that reason).
- Ruling: `chat_test` is dropped and rebuilt from the migrations on every test run — a test database must never drift
  from the migrations, and checksum checks would otherwise block editing a not-yet-committed migration — test runs
  pay ~100 ms of DDL.
- Ruling: errors are logged as class + SQL state + stack frames, without the message line — pg messages and
  thrown errors can embed row values (emails, document text), which R2 forbids in logs — a novel bug is harder to
  diagnose from logs alone.
- Ruling: `PAYLOAD_TOO_LARGE` (413) for JSON bodies over 100 kb — the body-parser error is a client error, not an
  `INTERNAL` 500 — one more code in the shared union.
- Ruling: `trust proxy = 1` — the Next.js rewrite is the single hop in front of the api, so `req.ip` (the auth rate
  limit key) is the browser's address — someone calling the api port directly can spoof `X-Forwarded-For`; that port
  is published for debugging only.
- Ruling: tests use a fixed, test-only `JWT_SECRET` and `BCRYPT_COST=4` set in the Vitest config — deterministic
  and fast; the database URLs still come from `.env` — none: the value never reaches a running server.
- Ruling: only `db` and `api` get `env_file: .env`; the web container gets none — it needs no secrets, and the JWT
  secret and LLM key should not sit in a process that does not use them — adding a web runtime variable later means
  listing it explicitly in compose.
- Ruling: compose runs the api with `NODE_ENV=production`, so the session cookie is `Secure` — browsers treat
  `http://localhost` as a secure context, so it works locally; serving the stack over plain http on another host would
  drop the cookie — run behind TLS or override `NODE_ENV` there.
- Ruling: tests clear tables with child-first `DELETE`, not `TRUNCATE … CASCADE` — TRUNCATE fsyncs new relation files
  per test; on Docker Desktop that was ~0.3 s a test and hit 10 s hook timeouts while the disk was busy (40 tests:
  13 s → 5 s) — a future table must be added to the ordered list; the "list = tables" test catches an omission.
- Ruling: build 04's `deleteWithCitingTurns` in T4 — 01's delete-order guard tests are specified against it, and the
  R6 hole it closes is a schema property — 04 inherits a function it did not design (it matches 04's module table).
- Ruling: signup and login share one per-IP limiter (one budget of `AUTH_RATE_LIMIT_PER_MIN`) — an attacker cannot
  double the budget by alternating endpoints — a user who fails signup several times then waits up to a minute to log in.
- Ruling: the JWT `sub` must parse as a UUID before the user lookup — a forged or odd `sub` (only possible with the
  secret) would otherwise reach Postgres as an invalid uuid and become a 500 — none.
- Ruling: `chat_test` runs with `synchronous_commit = off` (set per database by test global setup) — every autocommit
  in a test waited for a WAL flush on a Docker Desktop disk; a test pushed past its timeout keeps running and collides
  with the next test's cleanup — a crash can lose the last commits of a database that is rebuilt every run anyway.
- Ruling: `/documents` and `/chat` ship as placeholder pages in T5 — the guard, nav and `safeNext` need real
  protected routes to land on; T9 and T11 replace them — none.
- Ruling: every full page load goes through `fullPageLoad()` — one place for W7's "session ends with a real page
  load", and the seam tests mock — none.
- Ruling: `useAction.run` resolves `{ ok: true, value } | { ok: false }` instead of `value | undefined` — delete and
  logout return nothing on success, so `undefined` could not tell success from failure — none; one call site per action.
- Ruling: login is also rate-limited per account (normalised email) and account deletion per user id, on top of the
  per-IP limit — Next.js passes a client-sent `X-Forwarded-For` through, so the IP key is forgeable; account and user
  keys are not — anyone can lock one account's logins for a minute by failing them; credential stuffing across many
  accounts is only slowed per account.
- Ruling: the cookie's `Secure` flag comes from a required `COOKIE_SECURE`, not `NODE_ENV` — compose runs production
  code over plain HTTP, where a Secure cookie is silently dropped outside localhost — someone deploying behind HTTPS
  must remember to set it to `true`.
- Ruling: in test, `TEST_DATABASE_URL` must name a `*_test` database different from `DATABASE_URL` — global setup drops
  its schema on every run, including from the pre-commit hook — a test database named otherwise must be renamed.
- Ruling: compose publishes Postgres and the api on 127.0.0.1 only; web stays on all interfaces — the database
  holds every tenant's data behind a placeholder-able password — reaching the api or db from another machine needs
  an SSH tunnel.
- Ruling: in PDF line building (05 I4), "line height" is 1.2 × the font size, so a new paragraph starts when the
  baseline gap exceeds 1.44 × the font size — pdf.js gives no line height, and 1.2 is the usual single-spaced
  leading — a PDF with looser leading reads every line as its own paragraph; units stay whole either way, so only
  chunk packing changes.
- Ruling: `SUMMARY_INPUT_TOKENS` is counted with the embedding tokenizer (the chunks' stored `token_count`), not the
  LLM's — it is the count ingestion already has, and both are WordPiece/BPE-sized within ~15% for English — a
  summary input can run ~15% over the intended LLM tokens; the 4000 budget leaves room under Groq's 8K/min.
- Ruling: only LLM busy / unavailable / invalid-output errors make a summary "unavailable" (05 I14); any other error
  from the summary step propagates and fails the version as `INTERNAL` — a bug must not hide behind "Summary
  unavailable" — a summary-path bug costs a failed upload instead of a missing summary.
- Ruling: every LLM HTTP error other than 429/503 (busy) and Groq's 400 `json_validate_failed` (invalid output) maps
  to `LlmUnavailableError`, including 401/404 — the caller's policy then degrades to "Summary unavailable" or a 503
  instead of a 500 — a wrong API key or model name looks like an outage to users; startup does not probe the LLM.
- Ruling: a 429/503 without a usable `retry-after` header is treated as `retry-after: 20` — 20 s is the summary wait
  cap (05 I14) and the chat `Retry-After` the specs test (06) — a provider that recovers faster is waited on longer.
- Ruling: `LLM_REASONING_EFFORT` (06 Q19) lands with the provider in T8, not T10 — summaries go through the same
  provider and gpt-oss spends output tokens on reasoning — none; 06 reuses it unchanged.
- Ruling: the `onnxruntime-node` install script stays unapproved in pnpm — the CPU binaries for linux/win32/darwin
  ship inside the package; the script only fetches optional GPU builds — none for CPU inference; pnpm prints an
  "ignored build scripts" notice on install.
- Ruling: a PDF that opens with 0 pages fails as `UNREADABLE`, not `NO_TEXT_LAYER` — pdf.js recovers some damaged
  files into an empty document, and "it looks scanned" would mislead — a genuinely empty PDF is called damaged.
- Ruling: a document that parses into zero chunks (e.g. a text file of only Markdown separator rows) fails as
  `UNREADABLE` — 04 already rejects blank files, so this is a damaged-content case — the message says "may be damaged"
  for a file that is merely empty of content.
- Ruling: a job that finds its version gone (document deleted, I17) ends with one info line, `outcome:
  DOCUMENT_GONE`, instead of no end line — every job then has exactly one start and one end line — none.
- Ruling: the API loads the embedding model at startup even though uploads (T9) are not wired yet — 05 I12 requires a
  missing model to fail startup, and T9 reuses the loaded instance for the queue — ~1 s more startup and ~100 MB RAM
  before any document exists.
- Ruling: the answer context skips a chunk that would overflow `CONTEXT_TOKENS` and keeps filling with later ones,
  instead of stopping at the first that does not fit — one oversized table row (05 I10) must not empty the context —
  a lower-ranked chunk can take the place of a higher-ranked oversized one.
- Ruling: an empty context (every candidate larger than the budget) abstains as `no_valid_citation` — nothing could be
  cited, and no fifth reason is needed — the logs cannot tell this rare case from a model that cited nothing valid.
- Ruling: bare `[n]` markers in the model's answer are removed before renumbering — the UI makes every `[n]` that matches
  a citation a link (07 C6), so a model-written `[2]` would point at a source it never cited (R1) — an answer that
  quotes a literal `[2]` (e.g. a reference list) loses it.
- Ruling: the turn and its citations are inserted by one SQL statement (data-modifying CTE), not BEGIN + two inserts —
  atomic with one round trip, and the 23503 from a deleted document still rolls back both — none.
- Ruling: the answered turn is read back after the insert, and a missing row also returns 409 `SOURCES_CHANGED` — the
  response must show the same title / version / `isOutdated` as `GET`, and a document deleted in that gap has already
  taken the turn with it (R6) — one extra indexed query per question.
- Ruling: `AskBody` refuses a NUL byte — Postgres text cannot store `\u0000`, so such a question would be a 500 —
  none for real questions.
- Ruling: LLM token usage reaches the logs through an optional `onUsage` callback on `ChatRequest`, not a new return
  type — `summarize` and every fake keep their signatures — usage is reported only when the provider sends it.
- Ruling: a rewrite that equals the question (ignoring case) is "used" but stores `searchedFor = NULL` — 06 Q1 shows
  "Searched for" only when it differs — none.
- Ruling: the rewrite falls back to the original question only on LLM errors (busy, unavailable, invalid); any other
  error fails the request — same rule as the summary (T8), so a bug cannot hide behind the fallback — a rewrite-path
  bug costs the user a 500 instead of a slightly worse search.
- Ruling: chat history for the rewrite is read in parallel with the ready-document check, even though a user with no
  documents never uses it — CLAUDE.md: independent reads run in parallel — one wasted indexed read per question from
  a user without documents.
- Ruling: the eval runs are Vitest projects (`vitest.eval.config.ts`) rather than `tsx` scripts — the config file
  injects env exactly as the test config does, so `process.env` is still read only in `src/config` and `chat_eval` is
  derived from `DATABASE_URL` instead of being a new variable — the reports print through Vitest (`silent: false`).
- Ruling: keyword-half ties are ordered by vector distance, then id — short chunks often share a `ts_rank_cd` score,
  and ordering ties by random UUIDs made two runs over the same text rank differently — none; the semantically closer
  chunk winning a tie is also the better order.
- Ruling: `RETRIEVAL_MIN_SCORE` defaults to 0.58, the step-1 result of the threshold procedure (highest threshold that
  still lets ≥ 0.90 of answerable eval questions through) — the gate must not cost recall — step 2 (`eval:answers`)
  may raise it; until it runs, precision rests on the model declining (the gate alone blocks 2 of 15 unanswerable).
- Ruling: `eval:answers` clears the chat before every question that is not a follow-up — otherwise every question
  after the first is rewritten against unrelated history, which spends quota and measures something users rarely do —
  rewrites are exercised only by the three follow-up pairs.
- Ruling: the document cap locks the user row and counts in a second statement — READ COMMITTED gives each statement
  a fresh snapshot, so only a separate count sees an upload that committed while this one waited for the lock — one
  extra round trip per upload.
- Ruling: a library row that fails the `DocumentItem` schema is a 500, not a 400 — a `ZodError` reaching the error
  middleware is reported as the client's `VALIDATION_ERROR`, which would blame the user for a server bug — none;
  `chatService` still parses with `ChatTurn.parse` and has the same 400 mislabel (reported, not fixed in T9).
- Ruling: every multer error except the size limit is 400 `VALIDATION_ERROR` — a wrong field name, a second file and a
  truncated multipart body are all the client's request — a genuine server-side stream failure would read as a 400.
- Ruling: the upload enqueues the job before reading the response item — if that read failed after commit with the
  job not yet queued, the version would sit in `processing` until the next restart — the response may already show
  `ready` or `failed` for a very fast job, which the UI handles.
- Ruling: `useAction` failures return the error with `{ ok: false }` — the delete dialog must close and reload on a
  404 but stay open on other errors, and the hook's `error` state is not readable right after `run` resolves —
  callers that only check `ok` are unaffected.
- Ruling: a failed-version line drops the template's period when the reason already ends a sentence — every
  `failureText` ends with one, so the spec's literal template would always print ".." — none.
- Ruling: the 50-turn history window moved to `@chat/shared` as `CHAT_HISTORY_LIMIT` — the UI's "latest 50" note
  must use the number the API applies, and a second literal would drift — none; the constant is additive.
- Ruling: turns answered on the chat page are appended locally instead of re-fetching the history — the POST already
  returns the stored turn, so a GET would only add a round trip — an `isOutdated` flag on an older turn can be stale
  until the next page load (it is computed on read).
- Ruling: `RETRIEVAL_MIN_SCORE` stays at 0.58 after `eval:answers` (step 2) — at 0.58 the unanswerable abstain rate
  is already 1.00 (precision 0.96, recall 0.85), so the procedure stops without raising it — two answerable
  questions (0.572, 0.575) are lost to the gate; lowering it would let more near misses reach the model.
- Ruling: the answer scored "three" against `mustContain: ["3"]` stays wrong — the answer prompt requires numbers
  copied exactly, and loosening the scorer to number words would hide that the model broke the rule — precision and
  recall read one answer lower than a human judge would.
