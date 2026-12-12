# PLAN — Chat With Your Documents

Index and the only task tracker. Each task links to the spec that holds its decisions, interfaces
and test behaviours. Read `CLAUDE.md` first; this file never restates it.

## How to use this plan

- Work tasks in order. Before a task, read only the spec(s) it links (+ `02-web-shell.md` for UI work).
- Specs contain **decisions, interfaces and test behaviours — not implementation code.** The only
  code allowed in a spec: agreed DDL, short request/response shape sketches, third-party contracts.
- Tests in specs are behaviours with concrete inputs, covering edge, refusal and security cases —
  never "add tests". No "TBD": an open question states exactly what it blocks.
- If the build deviates from a spec, add an **"As built"** note at the top of that spec in the same
  commit. The spec body is not rewritten.
- A task is done when: its spec's tests exist and pass · `pnpm verify` is green before **and** after
  the commit · README updated if affected · rulings logged in `docs/RULINGS.md` · box ticked here.

## Goal

Anyone can sign up, upload PDFs / text files, and get answers that are grounded in their own
documents with page-level citations — or an honest "not found" — with strict per-user isolation,
version replacement, and real deletion.

## Architecture

```
Browser ──► Next.js (web, :3000) ── rewrites /api/* ──► Express (api, :4000) ──► Postgres 16 + pgvector
                                                             │
                                          ┌──────────────────┼───────────────────┐
                                    unpdf parsing     bge-small-en-v1.5      gpt-oss via OpenAI-compatible API
                                    (in-process)      (in-process, ONNX)     (default: Groq; answers, summaries)
```

The browser talks only to the web origin; Next.js proxies `/api/*` to Express, so the session
cookie is first-party and no CORS is needed. Ingestion runs in-process after upload and records
status in Postgres. Retrieval is hybrid (exact pgvector cosine KNN + Postgres full-text), always scoped to
the user's active document versions, and gated by a score threshold before any LLM call.

## Specs

| Spec | Layers | Covers |
|---|---|---|
| [00-foundation](specs/00-foundation.md) | Backend + Frontend | Monorepo, tooling, docker compose, config, DB pool, migrations, app skeleton, test harness, hooks |
| [01-data-model](specs/01-data-model.md) | Backend | All tables, indexes, constraints, cascades |
| [02-web-shell](specs/02-web-shell.md) | Frontend | Layout, route guard, typed API client, UI primitives, loading/error patterns |
| [03-auth](specs/03-auth.md) | Backend + Frontend | Signup, login, logout, me, delete account |
| [04-documents](specs/04-documents.md) | Backend + Frontend | Upload, list, status, replace (versions), delete, library UI |
| [05-ingestion](specs/05-ingestion.md) | Backend | Parse, table rows, chunking, embeddings, summary, activation |
| [06-rag](specs/06-rag.md) | Backend | Query side of RAG: exact KNN + keyword retrieval, abstain gate, answer prompt, citation validation, chat API, evaluation harness + recall/precision targets |
| [07-chat-ui](specs/07-chat-ui.md) | Frontend | Chat page: history, ask, citations, "older version" label, abstain and busy states |

## Decisions

| # | Decision | By |
|---|---|---|
| D1 | Postgres + pgvector is the only data store (vectors, versions, chats) | user, 2026-12-12 |
| D2 | Email + password with JWT in an httpOnly cookie; no OAuth | user, 2026-12-12 |
| D3 | Vitest for all tests; Supertest for API flows; RTL for UI | user, 2026-12-12 |
| D4 | Embeddings: `bge-small-en-v1.5` (384 dims) run locally via Transformers.js — no embedding API key | user, 2026-12-12 |
| D5 | Plan split by feature into specs; status tracked only here | user, 2026-12-12 |
| D6 | Browser → Next.js → Express via rewrites (same-origin cookie, no CORS) | mine, 2026-12-12 |
| D7 | Original files are not stored after ingestion | mine, 2026-12-12 |
| D8 | Another user's resource returns 404, never 403 | mine, 2026-12-12 |
| D9 | Deleting a document deletes chat messages that cited it | mine, 2026-12-12 |
| D10 | LLM: open-weight gpt-oss as default (user). Hosted on Groq's free tier via the OpenAI-compatible API — `gpt-oss-120b` for answers, `gpt-oss-20b` for summaries — because the dev machine (15.4 GB RAM, 4 GB VRAM) cannot run gpt-oss-20b locally alongside the stack (mine). Base URL + models are env, so Ollama/OpenRouter/OpenAI work unchanged | user + mine, 2026-12-12 |
| D11 | Vector search is exact KNN scoped to the user's active chunks; no ANN (HNSW) index. At ≤ 20 docs/user it is fast enough, it has 100% recall and it is deterministic | user, 2026-12-12 |
| D12 | Precision over recall: answer precision ≥ 0.95 and abstain rate on unanswerable questions ≥ 0.90 come first; answer recall ≥ 0.75 is the accepted cost. `RETRIEVAL_MIN_SCORE` is tuned on a labelled evaluation set to meet them | user + mine, 2026-12-12 |
| D13 | RAG has its own specs: 05 (indexing side), 06-rag (query side); the chat UI is 07 | user, 2026-12-12 |
| D14 | On API start, every `processing` version is marked failed `INTERRUPTED` by one sweep not scoped by user (05 I2); assumes a single API instance | user, 2026-12-12 |
| D15 | Node.js 26 LTS (latest LTS on 2026-12-12) instead of 22 LTS; lets the stack use current majors (Vitest 5, jsdom 31, tsup 9) that need Node ≥ 22.22 | user, 2026-12-12 |

**Constraint from D10:** Groq free tier is ~8K tokens/min and ~200K tokens/day per model. Specs 05
and 06 must cap prompt size (answer context ≈ 3K tokens, summary input ≈ 4K), honour `retry-after`
on 429, and surface "the AI service is busy, try again in a minute" instead of a generic failure.

## Tasks

Budget ≈ 6h40m. Times are targets; if a task overruns by 50%, stop and re-scope with the user.

- [x] **T1 — Repo & tooling** (0:25) → [00](specs/00-foundation.md) §Repo, §Tooling
- [x] **T2 — Config, DB, migrations, app skeleton, test harness** (0:35) → [00](specs/00-foundation.md) §Backend
- [x] **T3 — Docker compose one-command run** (0:20) → [00](specs/00-foundation.md) §Docker
- [x] **T4 — Schema migration 001** (0:15) → [01](specs/01-data-model.md)
- [x] **T5 — Web shell** (0:30) → [00](specs/00-foundation.md) §Frontend, [02](specs/02-web-shell.md)
- [x] **T6 — Auth API** (0:30) → [03](specs/03-auth.md) §Backend
- [x] **T7 — Auth UI** (0:20) → [03](specs/03-auth.md) §Frontend
- [x] **CHECKPOINT REVIEW 1** (0:10) — `code-review` over the diff so far. Sits here because schema,
  config, auth middleware and the DB helpers are what every later task builds on. Fix all findings
  in one wave; if ≥7 major findings, review again after the fixes.
- [x] **T8 — Ingestion pipeline** (0:50) → [05](specs/05-ingestion.md)
- [ ] **T9 — Documents API + library UI** (0:40) → [04](specs/04-documents.md)
- [x] **T10 — Retrieval + answer API** (0:45) → [06](specs/06-rag.md)
- [ ] **T10b — RAG evaluation + threshold tuning** (0:25) → [06](specs/06-rag.md) §Evaluation
- [ ] **T11 — Chat UI** (0:30) → [07](specs/07-chat-ui.md)
- [ ] **FINAL REVIEW** (0:15) — `code-review` over the whole diff (same fix loop), then one
  `security-review` focused on R2 isolation, R6 deletion and prompt injection (R5).
- [ ] **T12 — Deliverables** (0:30) — README complete (all 7 sections), best AI-mistake entry
  promoted, rulings folded into "Decisions and trade-offs", clean-clone `docker compose up` check,
  demo script (short demo + the one decision to defend).

## Out of scope / follow-ups

See `CLAUDE.md` → "Out of scope". Findings in code outside the current task are reported, not fixed.
