# 04 — Documents

> **As built (T9, API):** `SourceType` and the extension map live once in `@chat/shared` (`sourceTypeForFilename`,
> `UPLOAD_ACCEPT`), used by `inspectUpload`, ingestion and the web pre-check. The file type is checked before
> emptiness, so an empty `.docx` is 415. `lockUserAndCount` is **two statements** (lock the user row, then count):
> in READ COMMITTED a count inside the locking statement keeps the snapshot from before the lock wait and would miss
> an upload that committed meanwhile. `:id` is validated once, by `router.param`, before the upload body is parsed.
> Every multer error other than `LIMIT_FILE_SIZE` (including a malformed multipart body) is 400 `VALIDATION_ERROR`;
> `uploadedFile(req)` in `middleware/uploadFile.ts` throws `FILE_REQUIRED`. `createApp` takes the `ingestion` queue
> as a dependency: `server.ts` builds the real one, tests pass `test/helpers/recordingQueue.ts`. The service enqueues
> before it reads the response item, so a failed read cannot strand a version in `processing`. A row that breaks the
> `DocumentItem` contract is a 500, not a `ZodError` (which the error middleware maps to 400). Fixture versions that
> are not `processing` now get `completed_at`, as the pipeline sets it.
>
> **As built (T9, web):** a failed newer version reads "v{n} failed: {reason} Answers still use v{m}." without a
> doubled period, because every failure reason is already a sentence. `useAction`'s failure result now carries the
> error (`{ ok: false, error }`, `null` when the call was ignored as a double submit), so the delete dialog can tell a
> 404 apart. `ConfirmDialog` labels itself with `useId` instead of a fixed id, because this page has two dialogs.
> Status announcements compare each list with the previous one during render (no effect). The "Show more" toggle
> appears for summaries over 280 characters. The 24 MB upload through the web origin (Acceptance) has not been run yet.

**Goal:** a user can upload a PDF / TXT / Markdown file, watch it process, read its summary and suggested
questions, replace it with a newer version, and delete it permanently. A user never sees or touches
another user's documents.
**Rules served:** R2 (every query scoped by `userId`; another user's document → 404), R3 (replacement creates a
new version; the old one stays active until the new one is ready), R4 (upload validation; status display),
R5 (summary + suggested questions shown as untrusted text), R6 (hard delete, including citing chat turns).
**Tasks:** T9.
**Depends on:** 01 (tables), 02 (shell, API client, primitives), 03 (`requireAuth`), 05 (ingestion queue contract below).

## Decisions

| # | Decision |
|---|---|
| DO1 | **Replacing is explicit on the server.** `POST /api/documents/:id/versions` is the only way to add a version. The server never matches by filename. |
| DO2 | **Name match is in the browser** (user choice). Before an upload, if one or more existing documents have a title equal to the new filename (case-insensitive), a dialog asks: replace one of them, upload as a new document, or cancel. The server only does what was picked. |
| DO3 | **At most 20 documents per user** (user choice; config `MAX_DOCUMENTS_PER_USER`, default 20). A document counts whatever its status. Upload past the cap → 409 `DOCUMENT_LIMIT_REACHED`. The cap check runs after `SELECT … FOR UPDATE` on the user's row in the upload transaction, so two concurrent uploads cannot both pass at 19. |
| DO4 | **One file per upload request.** The UI uploads one file at a time; dropping several files shows "Upload one file at a time". |
| DO5 | **The file's type comes from its extension, checked against its content.** `.pdf` must start with `%PDF-`. `.txt` / `.md` / `.markdown` must decode as UTF-8 (strict), contain no NUL byte, and not be blank after trimming. The browser's MIME type is ignored. Corrupt, encrypted and scanned PDFs pass this check and fail in ingestion with a reason (05). |
| DO6 | **Filename cleaning.** Multer decodes filenames as latin1, so they are re-decoded as UTF-8. Then: keep only the base name (after the last `/` or `\`), strip control characters, collapse whitespace, trim, and cut to 255 characters keeping the extension. If nothing is left → `untitled.<ext>`. |
| DO7 | **The title is fixed at first upload** (the cleaned filename). Replacing keeps the title, and each version shows its own filename. The document stays one stable thing in the library and in citations. |
| DO8 | **Uploads return `202 Accepted`.** The version row is committed as `processing`, and only **after commit** are the bytes handed to the ingestion queue (05), so the job never looks for a row it cannot see yet. The bytes exist only in memory (D7). |
| DO9 | **Replacing while the latest version is `processing` → 409 `VERSION_IN_PROGRESS`** (backed by 01's partial unique index). Replacing after a failed version is allowed; it is how a user retries, since originals are not kept. |
| DO10 | **Deletion is one statement** that removes the citing turns and the document together (01 M14). It does not wait for running ingestion: the job's later writes find no rows or break a foreign key, and 05 treats that as "document deleted" and stops quietly. |
| DO11 | **Any id that is not the caller's is a 404 `NOT_FOUND`.** That covers another user's document, a nonexistent id and a malformed id (validated as a UUID before any SQL, so Postgres never raises `22P02`). All three return identical bodies. |
| DO12 | **The list shows each document's active version and latest attempt.** That is enough to show "Ready · updating to v3" or "Ready · v3 failed". There is no version-history endpoint or UI. |
| DO13 | **The list response includes the server's limits** (`maxDocuments`, `maxUploadMb`). The UI's pre-checks use the server's real config and never copy it. |
| DO14 | **Filenames and titles are never logged** (they can be sensitive, e.g. `divorce_settlement.pdf`). Logs carry `documentId`, `versionId`, `sourceType` and `sizeBytes` only. |

## Backend

### Data used (defined in 01)
`documents`, `document_versions` (read and insert), `chat_turns` + `citations` (delete only). Chunks are written by 05.

### Contract with 05

| Call | Contract |
|---|---|
| `ingestionQueue.enqueue({ versionId, documentId, userId, sourceType, bytes })` | returns synchronously and never throws for job failures. Every job ends with the version `ready` or `failed` (with a reason), or finds the document deleted and stops. |

Tests inject a fake queue that records jobs; flow tests that need a real outcome use 05's pipeline with fake providers.

### Shared schemas (`@chat/shared`)

| Schema | Shape |
|---|---|
| `VersionStatus` | `'processing' \| 'ready' \| 'failed'` |
| `SourceType` | `'pdf' \| 'txt' \| 'md'` |
| `ActiveVersion` | `{ versionId, versionNo, filename, sourceType, pageCount: number \| null, summary: string \| null, suggestedQuestions: string[], readyAt }` |
| `LatestVersion` | `{ versionId, versionNo, filename, status: VersionStatus, failureReason: string \| null, createdAt }` |
| `DocumentItem` | `{ id, title, createdAt, activeVersion: ActiveVersion \| null, latestVersion: LatestVersion }` |
| `DocumentsResponse` | `{ documents: DocumentItem[], limits: { maxDocuments: number, maxUploadMb: number } }` |
| `DocumentResponse` | `{ document: DocumentItem }` |

`summary` may be `null` on a ready version if 05 lets a document become ready without one. The UI handles both.

### Endpoints (all `requireAuth`; `userId` only from `req.user.id`)

| Method & path | Success | Errors |
|---|---|---|
| `GET /api/documents` | 200 `DocumentsResponse`, newest first, `LIMIT maxDocuments` | — |
| `POST /api/documents` (multipart `file`) | 202 `DocumentResponse` (v1 `processing`) | 400 `FILE_REQUIRED` / `EMPTY_FILE` / `VALIDATION_ERROR`, 409 `DOCUMENT_LIMIT_REACHED`, 413 `FILE_TOO_LARGE`, 415 `UNSUPPORTED_FILE_TYPE` |
| `POST /api/documents/:id/versions` (multipart `file`) | 202 `DocumentResponse` (new latest `processing`, active unchanged) | same upload errors, 404 `NOT_FOUND`, 409 `VERSION_IN_PROGRESS` |
| `DELETE /api/documents/:id` | 204 | 404 `NOT_FOUND` |

Multer: memory storage, single field `file`, `fileSize = MAX_UPLOAD_MB`, `files = 1`. `LIMIT_FILE_SIZE` → 413.
Unexpected field or a second file → 400 `VALIDATION_ERROR`. A non-multipart request → 400 `FILE_REQUIRED`.

### Modules

| Layer | Module | Responsibility |
|---|---|---|
| lib | `lib/uploads/inspectUpload.ts` | DO5: bytes + name → `{ sourceType, filename }` or `AppError` |
| lib | `lib/uploads/cleanFilename.ts` | DO6 |
| middleware | `middleware/uploadFile.ts` | multer config + multer error → `AppError` mapping |
| repository | `repositories/documentsRepo.ts` | `lockUserAndCount(userId)`; `insert(userId, title)`; `findItems(userId, { documentId? })`, the **one** query that builds `DocumentItem`s (a `LATERAL` join for the latest version), used by list, upload and replace responses; `exists(userId, id)`; `deleteWithCitingTurns(userId, id)` → deleted id or `null` (01 M14); the service runs it after `lockDocument` in one transaction, so a citing turn committed while the delete waited for the row is not missed |
| repository | `repositories/versionsRepo.ts` | `insertFirst(userId, documentId, meta)`; `insertNext(userId, documentId, meta)`: one statement that checks ownership (join on `documents.user_id`), requires that no version is `processing`, and sets `version_no = max + 1`. It returns the row, or `null` when the document is not owned **or** a version is processing (including a `23505` on the partial index during a race). |
| service | `services/documentsService.ts` | upload, replace, list, delete. Maps `null` to errors: `insertNext` null → `exists` ? 409 : 404. Enqueues after commit. |
| route | `routes/documents.ts` | validate `:id` as a UUID (malformed → 404), call the service, shape the response |

New config var: `MAX_DOCUMENTS_PER_USER` (int, default `20`), added to 00's config table and `.env.example`.

## Frontend

### `/documents`

| Area | Behaviour |
|---|---|
| Header row | "Documents", "N of 20", Upload button (hidden `<input type=file accept=".pdf,.txt,.md,.markdown">`) |
| Drop zone | The list area accepts a dropped file and highlights on drag-over. More than one file → inline error, no request. |
| Pre-checks (no request) | wrong extension → "Only PDF, TXT and Markdown files are supported"; size > `maxUploadMb` → "This file is larger than {n} MB"; at the cap → Upload disabled with "You've reached 20 documents. Delete one to upload another." |
| Name match (DO2) | One or more title matches → `ConfirmDialog` with one "Replace '<title>' (added <date>)" button per match (disabled with "updating…" if that document is processing), "Upload as a new document", and Cancel. |
| Uploading | the Upload button shows `loading` ("Uploading…"); on 202 the item appears at the top |
| Card | title; status badge; meta "v{n} · {filename} · {pages} pages"; failure reason; summary (up to 4 lines, "Show more"; `null` → "Summary unavailable", 05 I14); suggested questions as links to `/chat?q=<encoded>`; Replace (disabled while latest is `processing`); Delete |
| Delete | `ConfirmDialog`: "Delete '<title>'? All its versions, its summary and every chat answer that cited it will be permanently removed." |
| Polling | `useResource` with `pollMs: 2000`, `pollWhile`: any `latestVersion.status === 'processing'` |
| Announce | when a version goes processing → ready/failed, an `aria-live` region says "'<title>' is ready" / "'<title>' failed to process" |
| Empty state | "No documents yet. Upload a PDF, TXT or Markdown file to get started." |

Summary, suggested questions, titles, filenames and failure reasons are all rendered as text (02 W3).

### Status shown (one function, `documentState(item)`)

| `activeVersion` | `latestVersion.status` | Badge | Extra line |
|---|---|---|---|
| null | processing | Processing | "Reading and indexing…" |
| null | failed | Failed | the failure reason; Replace labelled "Upload again" |
| = latest | ready | Ready | — |
| set, ≠ latest | processing | Ready | "Updating to v{n}… answers use v{m} until it's ready" |
| set, ≠ latest | failed | Ready | "v{n} failed: {reason}. Answers still use v{m}." |

### Error messages added to `messageFor` (02 W11)

| Code | Text |
|---|---|
| `FILE_REQUIRED` | "Choose a file to upload." |
| `EMPTY_FILE` | "This file is empty." |
| `FILE_TOO_LARGE` | "This file is larger than the upload limit." |
| `UNSUPPORTED_FILE_TYPE` | "Only PDF, TXT and Markdown files are supported. Text files must be UTF-8." |
| `DOCUMENT_LIMIT_REACHED` | "You've reached the document limit. Delete one to upload another." |
| `VERSION_IN_PROGRESS` | "A new version of this document is still processing." |

## Tests

Unit (api):
- `inspectUpload`: `%PDF-1.7…` as `a.pdf` → `pdf`. PNG bytes as `a.pdf` → 415. `hello` as `a.txt` → `txt`.
  `# x` as `notes.MD` → `md`; `x.markdown` → `md`; `a.docx` → 415; UTF-16LE text as `a.txt` → 415;
  bytes with a NUL as `a.md` → 415; `"   \n"` as `a.txt` → `EMPTY_FILE`; 0 bytes → `EMPTY_FILE`;
  UTF-8 BOM + text → `txt`.
- `cleanFilename`: latin1-mangled `rÃ©sumÃ©.pdf` → `résumé.pdf`; `../../etc/passwd.txt` → `passwd.txt`;
  `C:\Users\x\a.pdf` → `a.pdf`; `a\u0000b.pdf` → `ab.pdf`; a 300-character name → 255 characters ending in
  `.pdf`; `   .pdf` → `untitled.pdf`.

API flow (Supertest, real DB, fake queue unless stated):
- **Upload:** POST a PDF → 202; `latestVersion` v1 `processing`, `activeVersion` null; the fake queue has exactly
  one job with that `versionId` and the same bytes; `GET` lists it.
- **Enqueue after commit:** inside `enqueue`, the fake queue reads the version through a **separate** pool
  connection → the row is visible.
- No file → 400 `FILE_REQUIRED`. 26 MB with `MAX_UPLOAD_MB=25` → 413 and no rows. `.docx` → 415 and no rows.
  PNG renamed `.pdf` → 415. None of these enqueue a job.
- **Cap (DO3):** a user with 20 documents → upload → 409 `DOCUMENT_LIMIT_REACHED`, no rows, no job.
  A user with 19 documents, two concurrent uploads → exactly one 202 and one 409; 20 documents in the DB.
- **Replace:** a ready v1 → POST versions → 202; latest v2 `processing`; active still v1. Replace again →
  409 `VERSION_IN_PROGRESS`. Mark v2 `failed` → replace → 202, v3.
- **End to end (real 05 pipeline, fake providers):** upload a TXT → poll `GET` → `activeVersion` v1 with
  summary and questions; replace → v2 ready → v1's chunks are gone and v2 is active.
- **Isolation (R2):** B's `GET` does not include A's document. B replaces A's document → 404, no version row, no
  job. B deletes A's document → 404 and the document is intact. A random UUID → 404; `not-a-uuid` → 404 (not 500).
  The 404 bodies for B-on-A's-document and for a random UUID are byte-identical.
- **Delete (R6):** A's document has active v2, superseded v1, chunks, a summary, two citing turns and one
  non-citing turn → 204. For that document, `documents` / `document_versions` / `chunks` / `citations`
  have 0 rows; both citing turns are gone; the non-citing turn remains. A second delete → 404.
- **Delete during ingestion:** upload, delete, then run the queued job (real pipeline, fake providers) → the job
  ends without throwing, and no rows exist for that document or version afterwards.
- **Account deletion (extends 03):** A has 2 documents with chunks and turns → delete account → every 01 table has
  0 rows for A; B's row counts unchanged.
- **Logging (DO14):** upload `secret-name.txt` containing `TOPSECRET` with the logger captured → no log line
  contains `secret-name` or `TOPSECRET`.
- The list response parses with `DocumentsResponse`, includes `limits: { maxDocuments: 20, maxUploadMb: 25 }`,
  and is ordered newest first.

Web (RTL):
- Choosing `a.docx` → inline error, no request. Dropping two files → "Upload one file at a time", no request.
- A file over `maxUploadMb` → inline error, no request.
- Uploading `report.pdf` when `Report.pdf` exists → dialog. "Replace" → `POST /api/documents/<id>/versions`;
  "Upload as a new document" → `POST /api/documents`; Cancel → no request.
- At 20 documents → Upload disabled and the limit message is shown.
- A processing document → the list is re-fetched every 2 s; when it turns ready → badge "Ready" and the live region
  announces it; polling stops.
- `documentState` gives the right badge and line for all five table rows.
- A failed version shows its reason; Replace reads "Upload again".
- Replace is disabled while the latest version is processing.
- Delete → confirm → `DELETE` called and the item removed. A 404 → "This item no longer exists." and the list reloads.
- A suggested question links to `/chat?q=` + the encoded question.
- A summary containing `<b>x</b>` shows the literal text.
- Empty list → empty state.

## Acceptance

- Upload a real multi-page PDF → Processing → Ready with a summary and 3–5 suggested questions.
- Upload a newer version with the same name → choose Replace → the card shows "Updating to v2…", then Ready v2.
- Upload a scanned PDF → Failed with a clear reason; "Upload again" works.
- Delete a document that has been chatted about → it and the answers citing it are gone from the chat.
- A second account sees none of this.
- A 24 MB PDF uploaded **through the web origin** (`:3000`, through the Next rewrite) reaches the API intact.
  Some Next versions cap proxied request bodies; if this fails, the fix (a Next config option, or a larger limit)
  is recorded here as an "As built" note.

## Out of scope

Multi-file upload; version history, or restoring an old version; renaming; folders and tags; downloading the original
(not stored, D7); duplicate-content detection; paging (the cap makes it unnecessary); sharing.
