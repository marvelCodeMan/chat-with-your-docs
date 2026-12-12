# 01 — Data model

> **As built (T4):** `001_init.sql` is the DDL below, verbatim. 04's `documentsRepo.deleteWithCitingTurns` is built
> in T4, because the delete-order tests here run against it; 04 reuses it unchanged. The test harness clears tables
> with `DELETE` in child-first order, not `TRUNCATE … CASCADE`: TRUNCATE fsyncs new relation files on every test,
> which on Docker Desktop volumes took ~0.3 s per test and timed out when the disk was busy. The list check (harness
> list = actual tables) is unchanged. `EMBEDDING_DIM` lives in `src/providers/embedding/dimension.ts`.

**Goal:** one migration creates every table, constraint and index the app needs, so that tenant
isolation, versioning and hard deletion are enforced by the database as well as by the code.
**Rules served:** R1 (citations are stored with the answer), R2 (every row carries `user_id`; composite
FKs make cross-user links impossible), R3 (active-version pointer, superseded versions keep metadata
only), R4 (page per chunk, ingestion status), R5 (summary + suggested questions per version),
R6 (cascades; no file storage).
**Tasks:** T4.
**Depends on:** 00 (migration runner, test harness).

This is the only place the schema is written down. Other specs name tables and columns; they never
copy DDL.

## Decisions

| # | Decision |
|---|---|
| M1 | UUID primary keys (`gen_random_uuid()`, built into PG 16). Ids are not guessable, so a wrong id reveals nothing. |
| M2 | **Every user-data table has `user_id`.** Child tables link to parents with **composite FKs** `(parent_id, user_id) → parent(id, user_id)`. A row can never point at another user's row, even if the code has a bug. |
| M3 | A document is a stable identity (`documents`). Each upload or replacement is a row in `document_versions`. `documents.active_version_id` is the **only** marker of the active version. It is `NULL` until the first version is ready. |
| M4 | A composite FK `(active_version_id, id) → document_versions(id, document_id)` means the active version must belong to that same document. "The active version is `ready`" is enforced by the app (05 sets both in one transaction) and covered by a test. |
| M5 | At most one `processing` version per document (partial unique index). A second replacement while one is running fails at the DB, and 04 turns that into a 409. |
| M6 | Version status is exactly `processing` / `ready` / `failed` (R4). `failure_reason` is set **if and only if** status is `failed` (CHECK). "Superseded" is not a status: it means ready but not active. |
| M7 | When a version is superseded, its **row stays** (filename, version_no) but its chunks are deleted (R3, done by 05). The row is what lets old answers say "based on an older version". |
| M8 | A chunk has one `page` (chunks never cross a page boundary; 05). It is `NULL` for TXT/MD, which have no pages, so the UI shows no page instead of a fake "page 1". |
| M9 | `chunks.embedding vector(384)`. The app defines the dimension once, as `EMBEDDING_DIM` (05). The DDL literal must match it, and a test checks that it does. |
| M10 | Keyword search uses a generated, stored column `tsv = to_tsvector('english', content)` with a GIN index. English stemming only; other languages still get vector search. → ruling. |
| M11 | **No ANN index on `chunks.embedding`** (user decision D11). Vector search is **exact KNN** over the caller's active chunks only (06-rag). The worst case per user is about 18K chunks (20 docs × 300 pages), a scan of tens of ms. HNSW was rejected: across all users plus a per-user filter, it returns approximate, sometimes too few rows (other users' chunks crowd out the user's own), and it costs index maintenance on every insert. Bring it back if one user's chunk count passes ~100K or retrieval p95 passes ~100 ms. |
| M12 | Chat is **one thread per user**, stored as **turns**: each `chat_turns` row is one question and its answer (or abstention). Deleting a document deletes the whole turn that cited it, question included. No orphaned question is left with no answer. |
| M13 | Citations **copy the snippet and page** instead of pointing at the chunk. Superseded chunks are deleted (R3), but old answers must still show their source. The copy is document-derived data, so it cascades with the document (R6). |
| M14 | `citations → documents` is `ON DELETE CASCADE`. That alone deletes the citation rows, not the turns. **Order trap:** citations are the only link from a document to the turns that cited it. If the document is deleted first, the cascade removes that link and the turns silently survive, breaking R6. So 04 deletes the citing turns **and** the document in **one statement** (a data-modifying CTE). Both parts read the same snapshot from before the delete, so the citations are still visible, and the order cannot be reversed by a later edit. The document delete is the guarded write (`id` + `user_id`): no row returned → 404. Turns are matched only through the caller's own citations. A trigger was rejected because it would hide R6 logic outside the repositories. |
| M15 | No column stores the original file. There is no `bytea` anywhere in the schema (D7, R6). |
| M16 | Isolation is enforced by repository filters plus composite FKs, not Postgres row-level security. RLS would need a per-request `SET` on pooled connections, and getting that wrong fails open. → ruling. |
| M17 | `users.email` has `CHECK (email = lower(btrim(email)))`. This backs up 03's normalisation (A1), so `A@x.com` and `a@x.com` can never be two accounts. |

## Backend

### Migration `apps/api/migrations/001_init.sql`

```sql
CREATE EXTENSION IF NOT EXISTS vector;

CREATE TABLE users (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  email         text NOT NULL UNIQUE
                CHECK (email = lower(btrim(email)) AND length(email) BETWEEN 3 AND 254),
  password_hash text NOT NULL,
  created_at    timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE documents (
  id                uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id           uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  title             text NOT NULL CHECK (length(title) BETWEEN 1 AND 255),
  active_version_id uuid,
  created_at        timestamptz NOT NULL DEFAULT now(),
  UNIQUE (id, user_id)
);
CREATE INDEX documents_user_created_idx ON documents (user_id, created_at DESC);

CREATE TABLE document_versions (
  id                  uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  document_id         uuid NOT NULL,
  user_id             uuid NOT NULL,
  version_no          int  NOT NULL CHECK (version_no >= 1),
  filename            text NOT NULL CHECK (length(filename) BETWEEN 1 AND 255),
  source_type         text NOT NULL CHECK (source_type IN ('pdf', 'txt', 'md')),
  size_bytes          int  NOT NULL CHECK (size_bytes > 0),
  status              text NOT NULL DEFAULT 'processing'
                      CHECK (status IN ('processing', 'ready', 'failed')),
  failure_reason      text,
  page_count          int  CHECK (page_count >= 1),
  summary             text,
  suggested_questions text[] NOT NULL DEFAULT '{}',
  created_at          timestamptz NOT NULL DEFAULT now(),
  completed_at        timestamptz,
  UNIQUE (id, user_id),
  UNIQUE (id, document_id),
  UNIQUE (document_id, version_no),
  FOREIGN KEY (document_id, user_id) REFERENCES documents (id, user_id) ON DELETE CASCADE,
  CHECK ((status = 'failed') = (failure_reason IS NOT NULL))
);
CREATE UNIQUE INDEX document_versions_one_processing_idx
  ON document_versions (document_id) WHERE status = 'processing';

ALTER TABLE documents
  ADD CONSTRAINT documents_active_version_fk
  FOREIGN KEY (active_version_id, id) REFERENCES document_versions (id, document_id);

CREATE TABLE chunks (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  version_id  uuid NOT NULL,
  user_id     uuid NOT NULL,
  ordinal     int  NOT NULL CHECK (ordinal >= 0),
  page        int  CHECK (page >= 1),
  content     text NOT NULL CHECK (length(content) > 0),
  token_count int  NOT NULL CHECK (token_count > 0),
  embedding   vector(384) NOT NULL,
  tsv         tsvector GENERATED ALWAYS AS (to_tsvector('english', content)) STORED,
  UNIQUE (version_id, ordinal),
  FOREIGN KEY (version_id, user_id) REFERENCES document_versions (id, user_id) ON DELETE CASCADE
);
CREATE INDEX chunks_tsv_idx ON chunks USING gin (tsv);

CREATE TABLE chat_turns (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id      uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  question     text NOT NULL CHECK (length(question) > 0),
  search_query text,
  answer       text NOT NULL,
  outcome      text NOT NULL CHECK (outcome IN ('answered', 'abstained')),
  created_at   timestamptz NOT NULL DEFAULT now(),
  UNIQUE (id, user_id)
);
CREATE INDEX chat_turns_user_created_idx ON chat_turns (user_id, created_at DESC);

CREATE TABLE citations (
  turn_id     uuid NOT NULL,
  ordinal     smallint NOT NULL CHECK (ordinal >= 1),
  user_id     uuid NOT NULL,
  document_id uuid NOT NULL,
  version_id  uuid NOT NULL,
  page        int  CHECK (page >= 1),
  snippet     text NOT NULL CHECK (length(snippet) > 0),
  PRIMARY KEY (turn_id, ordinal),
  FOREIGN KEY (turn_id, user_id)        REFERENCES chat_turns (id, user_id)          ON DELETE CASCADE,
  FOREIGN KEY (document_id, user_id)    REFERENCES documents (id, user_id)           ON DELETE CASCADE,
  FOREIGN KEY (version_id, document_id) REFERENCES document_versions (id, document_id) ON DELETE CASCADE
);
CREATE INDEX citations_document_idx ON citations (document_id);
CREATE INDEX citations_version_idx ON citations (version_id);
```

`documents_active_version_fk` is `NO ACTION`, which Postgres checks at the end of the statement. So
one `DELETE FROM documents` deletes the document and, through the cascade, the version it points at,
without a constraint error.

### Ownership map (who writes what)

| Table | Written by | Read by |
|---|---|---|
| `users` | 03 | 03, `requireAuth` |
| `documents` | 04 (create, delete), 05 (`active_version_id` on activation) | 04, 06 |
| `document_versions` | 04 (insert `processing`), 05 (status, page_count, summary, questions) | 04, 06 |
| `chunks` | 05 (bulk insert; delete the superseded version's chunks) | 06 |
| `chat_turns`, `citations` | 06 (insert), 04 (delete turns citing a document) | 06 |

### Invariants the app owns (not expressible as constraints)

These are enforced in the named spec and tested there:
- `active_version_id` points only at a `ready` version (05, activation transaction).
- After activation, the document has no chunks except the active version's (05).
- An `answered` turn has ≥ 1 citation; an `abstained` turn has none (06).
- Deleting a document deletes the turns that cited it in the same statement as the document (M14, 04).
- Retrieval reads chunks only through `documents.active_version_id` with `documents.user_id = $userId`.
  That filter is defined once, in 06's retrieval repository.

### Test-harness table list
`beforeEach` truncates: `users, documents, document_versions, chunks, chat_turns, citations`
(`TRUNCATE … CASCADE`). A test checks that this list equals the set of tables in `public`
other than `schema_migrations`, so a new table cannot be missed.

## Tests

All integration tests run on the real `chat_test` DB, with raw SQL fixtures: two users **A** and **B**.

Schema shape:
- `pg_extension` has `vector`.
- The `chunks.embedding` type is `vector(384)`, and `384 === EMBEDDING_DIM` from the embedding module.
- No column in schema `public` has type `bytea` (M15).
- Index `chunks_tsv_idx` exists (method `gin`). No index on `chunks` uses method `hnsw` or `ivfflat` (M11).
- The truncate list equals the actual table set (see harness).

Isolation constraints (R2), each expected to fail with SQLSTATE `23503`:
- A version with `user_id = B` for A's document.
- A chunk with `user_id = B` for A's version.
- A citation with `user_id = A` that references B's document.
- A citation whose `version_id` belongs to a different document than its `document_id`.
- Setting A's `documents.active_version_id` to a version of A's **other** document.

Value constraints:
- Insert user email `Alice@x.com` → `23514` (check violation); `alice@x.com` → ok; inserting it again → `23505`.
- Version `status = 'done'` → `23514`.
- `status = 'failed'` with `failure_reason NULL` → `23514`; `status = 'ready'` with a reason → `23514`.
- Two `processing` versions for one document → `23505`; one `processing` + one `failed` → ok.
- Two versions of one document with the same `version_no` → `23505`.
- A chunk embedding of 383 dimensions → error; 384 → ok.
- A chunk with `page = 0` → `23514`; `page NULL` → ok.

Full-text column:
- Chunk content `"The termination notice period is 30 days"` matches
  `tsv @@ plainto_tsquery('english', 'terminate notice')`. `tsv` is filled without any app code.

Cascades (R6):
- Delete A's document (it has an active version, a superseded version, chunks, and one turn citing it):
  versions, chunks and citations for that document → 0 rows. The turn row still exists (M14: 04 removes it).
  B's rows are unchanged.
- Delete a document whose `active_version_id` is set → succeeds in one statement (no FK error).
- Delete user A → `documents`, `document_versions`, `chunks`, `chat_turns`, `citations` have 0 rows
  with `user_id = A`. Every row count for B is unchanged.
- Delete a `chat_turns` row → its citations are gone.

Delete-order guard (M14, R6). These run against 04's document-delete repository function, and are listed
here because they protect a schema property:
- Fixture: A has documents D1 and D2. Turn T1 cites D1 only; T2 cites D1 and D2; T3 cites D2 only;
  T4 is abstained. B has a turn citing B's own document.
- Delete D1 as A → T1 and T2 are gone, along with all their citations (including T2's citation of D2).
  T3, T4, D2 and every B row are unchanged.
- Delete D1 as **B** → 0 rows deleted, every table unchanged (the service maps this to 404).
- Delete a document no turn cites → the document is gone and all turns are unchanged.

## Acceptance

- `pnpm --filter api migrate` on an empty DB creates the schema; running it again applies nothing.
- Every test above passes against the `pgvector/pgvector` image used by compose.

Image tag: with no ANN index, no particular pgvector version is required. For reproducible builds, T3 pins compose
to a specific `pgvector/pgvector:<version>-pg16` tag, checked on Docker Hub at that time, instead of the moving `pg16`.

## Out of scope

Soft delete or an undo window; an audit log; storing original files; multiple chat threads; per-chunk
metadata beyond page (headings, bounding boxes); row-level security (M16); non-English full-text configs;
an ANN vector index (M11).
