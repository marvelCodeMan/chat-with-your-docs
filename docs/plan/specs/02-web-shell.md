# 02 — Web shell

> **As built (T5):** full page loads (W7) go through one module, `lib/navigation/fullPageLoad.ts`, which tests mock
> (jsdom cannot navigate). The public-layout redirect is the client component `RedirectIfSignedIn`, rendered inside a
> Suspense boundary together with `Notice` (Next.js requires that for `useSearchParams` on static pages). The guard's
> `me` 401 redirect uses `router.replace`; the full-page 401 handler is registered only once `me` has succeeded, so the
> guard's own 401 never triggers it. `/documents` and `/chat` are placeholder pages until T9 and T11. `messageFor` also
> maps `UNAUTHENTICATED`. The lint test runs ESLint in a child process (loading ESLint inside Vitest took ~50 s). The
> web ESLint block pins `react.version`, because eslint-plugin-react cannot detect React from the repo root.

**Goal:** every page is built from one layout, one route guard, one typed API client, and one set of UI
primitives and loading/error patterns. Feature specs (03, 04, 07) add pages and never re-solve any of these.
**Rules served:** R2 (no user data cached across sessions or rendered on the server; untrusted text is never
treated as HTML), R5 (document-derived text is shown as plain text only), R1 (citations and abstentions
render through the same safe text path).
**Tasks:** T5 (with 00 §Frontend).
**Depends on:** 00 (Next.js scaffold, rewrites, Vitest + RTL setup), shared schemas from `@chat/shared`.

Frontend only: this spec has no backend work.

## Decisions

| # | Decision |
|---|---|
| W1 | **Separate pages** with a top nav: Documents · Chat · Account (user choice). A suggested question on Documents opens `/chat?q=…`. That prefills the input; it **never sends automatically**. |
| W2 | **Plain Tailwind, no component library** (user choice). We write a small set of primitives (below). Dialogs use the native `<dialog>` with `showModal()`, which gives focus trapping, Esc to close and a backdrop for free. No new dependencies. |
| W3 | **All text from the API is rendered as text.** `dangerouslySetInnerHTML` is banned (ESLint `react/no-danger: error`). An API string is never put into `href`/`src`. Chat answers are plain text with `whitespace-pre-wrap` (user choice; 06's prompt asks for plain text). Table rows show as `cell \| cell` lines. |
| W4 | **User data is fetched only in the browser.** Pages under `(app)` are client components. No server component or route handler fetches user data. The Next.js server never holds a user's cookie, and its data cache never stores user data (R2). |
| W5 | **One route-guard mechanism:** `AuthProvider` in the `(app)` layout calls `GET /api/auth/me`. While that is pending: a full-page spinner, and children are **not mounted**. `401` → `router.replace('/login?next=<path>')`. No Next middleware: it can only see whether a cookie exists, not whether it is valid, and two guards would drift. |
| W6 | `next` is redirect input from the URL, so it is sanitised (no open redirect). It is kept only if its path is `/documents`, `/chat` or `/account`, or starts with one of those followed by `/` or `?`. Anything else → `/documents`. |
| W7 | **A session ends with a full page load.** Logout, an expired session (401) and account deletion use `window.location.assign`, not client routing, so none of the previous user's React state survives in the tab (R2: no cross-user caching). |
| W8 | **One API client** (`apiFetch`): relative `/api/...` paths only, `cache: 'no-store'`, `credentials: 'same-origin'`. A success body is `safeParse`d with the caller's shared schema; a mismatch is an error, never a cast. An error body is parsed with `ErrorResponse`. |
| W9 | Client-only error codes `NETWORK_ERROR` (fetch rejected) and `BAD_RESPONSE` (schema mismatch, or a non-JSON body such as the proxy's 502 page) live in the web app and extend the shared `ErrorCode` union. The server never sends them. |
| W10 | **401 handling is keyed by code, not status.** Only `UNAUTHENTICATED` triggers the session-expired handler. `INVALID_CREDENTIALS` (a wrong password at login or account deletion) is also a 401, but it is a form error. The handler is registered only inside `(app)`, so public pages never redirect themselves. |
| W11 | **One message map** `messageFor(code)` turns error codes into user text; unknown codes fall back to "Something went wrong. Please try again." Feature specs add their codes to it (03: auth codes; 04: upload codes; 07: chat codes such as `LLM_BUSY` from 06-rag). Forms may override a code locally. Server `message` strings are never shown, so wording stays ours and nothing internal leaks. |
| W12 | **No data library** (no React Query/SWR). `useResource` handles reads (state + optional polling) and `useAction` handles mutations (pending/error). These are the only two fetch patterns. |
| W13 | **Every data view has explicit loading, error and empty states.** Errors appear inline with a Retry button. There are no toasts. Form errors use `role="alert"`; status changes (e.g. ingestion done) use `aria-live="polite"`. |
| W14 | Notices that survive a redirect (e.g. "account deleted") use `?notice=<key>` with a fixed key → text map. Unknown keys are ignored, and the text never comes from the URL. After the notice is shown, the param is removed with `router.replace`. |
| W15 | Security headers on every page, via `next.config` `headers()`: `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy: same-origin`. **No CSP**: Next's inline scripts need nonce plumbing, and W3 is the XSS defence. → ruling. |
| W16 | Look: Tailwind defaults, system font stack (no `next/font/google`, so the Docker build needs no network for fonts), neutral greys + one accent, light theme only. Usable at 375 px width; visible focus rings on everything interactive. |
| W17 | `app/error.tsx` shows a generic message and a Reload button, never the error text. `app/not-found.tsx` links back to Documents. |
| W18 | If logout fails, the user stays on the page and sees an inline error. Redirecting would bounce straight back, because the cookie would still be valid. |

## Frontend

### Routes

| Path | Group | Access | Owner |
|---|---|---|---|
| `/` | — | server `redirect('/documents')` | 02 |
| `/login`, `/signup` | `(public)` | public; if `me` → 200, replace to sanitised `next` or `/documents` | 03 |
| `/documents` | `(app)` | protected | 04 |
| `/chat` | `(app)` | protected; optional `?q=` prefill (W1) | 07 |
| `/account` | `(app)` | protected | 03 |

### Layout
- **`(app)` layout:** `AuthProvider` → header → `<main>` (centred, `max-w-5xl`, padded).
- **Header:** app name "Chat With Your Documents" (links to `/documents`); nav Documents · Chat with
  `aria-current="page"` on the active link; on the right: the user's email, an Account link, and a Log out button.
  Below `sm` the email is hidden and the nav stays on one row.
- **`(public)` layout:** a centred card, app name, no nav.

### Modules

| Module | Responsibility |
|---|---|
| `lib/api/client.ts` | `apiFetch(path, schema, init?)`: W8 rules. JSON bodies are serialised with `Content-Type: application/json`. A `FormData` body is passed as is, with **no** manual `Content-Type`, so the browser sets the boundary. `204` → `undefined`. |
| `lib/api/errors.ts` | `ApiError(status, code, message)`; client codes (W9); `onUnauthenticated` handler registration (W10) |
| `lib/api/messages.ts` | `messageFor(code)` (W11) |
| `lib/auth/AuthProvider.tsx` | guard (W5), `useAuth() → { user, logout }`, registers the 401 handler while mounted |
| `lib/auth/safeNext.ts` | sanitise `next` (W6) |
| `lib/hooks/useResource.ts` | `useResource(load, { pollMs?, pollWhile? })` → `{ data, error, loading, reload }` |
| `lib/hooks/useAction.ts` | `useAction(fn)` → `{ run, pending, error, clearError }`; `run` resolves `{ ok: true, value }` or `{ ok: false }` and is ignored while pending (no double submit) |
| `lib/notice.ts` | notice key → text map (W14) |
| `components/ui/` | `Button`, `TextField`, `ConfirmDialog`, `Spinner`, `ErrorBanner`, `EmptyState`, `Notice` |
| `components/layout/AppHeader.tsx` | header (above) |

Feature specs add thin endpoint wrappers (`lib/api/auth.ts`, `documents.ts`, `chat.ts`): one function per
endpoint, binding its path and response schema. Pages never call `fetch` directly.

### Primitives

| Component | Contract |
|---|---|
| `Button` | variants `primary` / `secondary` / `danger`; `loading` → disabled + `aria-busy` + spinner; `type="button"` by default |
| `TextField` | `<label>` always rendered and tied to the input; `error` → text below plus `aria-invalid` + `aria-describedby` |
| `ConfirmDialog` | title, body, confirm label, optional children (e.g. a password field); `onConfirm` is async. The confirm button shows pending state and stays disabled until the promise settles. Cancel / Esc close it without calling `onConfirm`. Focus returns to the trigger on close. |
| `ErrorBanner` | `messageFor(code)` text + optional Retry; `role="alert"` |
| `EmptyState` | title, one line, optional action |
| `Spinner` | `role="status"` with visually hidden "Loading" |
| `Notice` | reads `?notice`, shows the mapped text, then clears the param (W14) |

### `useResource` polling rules
- `pollMs` set and `pollWhile(data)` true → reload every `pollMs`; stops as soon as it returns false.
- A failed poll keeps the last good `data`, sets `error`, and **stops polling**; `reload()` resumes it.
  This prevents a request storm while the API is down.
- Unmount cancels the timer, and a request that resolves after unmount sets no state.
- 04 sets the actual interval and predicate (poll while any version is `processing`).

### Error messages owned here

| Code | Text |
|---|---|
| `NETWORK_ERROR` | "Can't reach the server. Check your connection and try again." |
| `BAD_RESPONSE`, `INTERNAL`, unknown | "Something went wrong. Please try again." |
| `NOT_FOUND` | "This item no longer exists." |
| `VALIDATION_ERROR` | "Please check the highlighted fields." |
| `RATE_LIMITED` | "Too many requests. Try again in a minute." |

### Test setup
jsdom does not implement `HTMLDialogElement.showModal/close`, so the Vitest setup file stubs them (they toggle
the `open` attribute). This stub is documented here so nobody "fixes" the dialog to avoid it.

## Tests

Web (Vitest + RTL, `fetch` mocked; no network):

API client:
- 200 with a body matching the schema → returns the parsed object.
- 200 with a body missing a required field → `ApiError` `BAD_RESPONSE`, status 200.
- 409 `{error:{code:"EMAIL_TAKEN",message:"x"}}` → `ApiError` status 409, code `EMAIL_TAKEN`.
- 502 with an HTML body → `ApiError` `BAD_RESPONSE`; the error message does not contain `<html`.
- `fetch` rejects → `ApiError` `NETWORK_ERROR`.
- 204 → resolves `undefined`.
- Every request uses a path starting with `/api/`, `cache: 'no-store'`, `credentials: 'same-origin'`.
- `FormData` body → the request has no explicit `Content-Type` header; JSON body → `application/json`.
- 401 `UNAUTHENTICATED` with a handler registered → handler called once. 401 `INVALID_CREDENTIALS` → handler not called.

`safeNext`:
- `/chat` → `/chat`; `/documents?x=1` → kept; `/account` → kept.
- `//evil.com`, `/\evil.com`, `https://evil.com`, `javascript:alert(1)`, `/login`, `/chatroom`, `''`, missing → `/documents`.

Guard and layout:
- `me` pending → spinner visible, protected child **not in the DOM**.
- `me` 401 on `/chat` → `router.replace('/login?next=%2Fchat')`; protected child never rendered.
- `me` 200 → header shows the email; child rendered; Documents link has `aria-current="page"` on `/documents`.
- `me` network failure → `ErrorBanner` with Retry, **no** redirect to login; Retry calls `me` again.
- Public layout: `me` 200 on `/login?next=/chat` → `router.replace('/chat')`; `next=//evil.com` → `/documents`.
- A protected page's API call returns 401 `UNAUTHENTICATED` → `window.location.assign('/login?next=…')`.
- Log out → `POST /api/auth/logout` then `window.location.assign('/login')`. Logout returns 500 → inline error,
  no navigation (W18).

Primitives and hooks:
- `ConfirmDialog`: Cancel and Esc → `onConfirm` not called. Confirm → called once; double click while pending
  → still once; focus returns to the trigger after close.
- `Button` with `loading` → disabled and `aria-busy="true"`.
- `useAction`: `run` called twice while the first is pending → `fn` called once.
- `useResource` (fake timers): `pollWhile` true → reload every `pollMs`; turns false → no more calls; a failed
  poll → last data kept, error set, polling stopped; `reload()` → polling resumes; unmount → no further calls.
- `Notice`: `?notice=account-deleted` → the fixed text is shown and the param removed;
  `?notice=<script>alert(1)</script>` → nothing rendered.

Safety (R2, R5):
- A component rendering API text `<img src=x onerror=alert(1)>` → the literal string is visible and the container
  has no `img` element.
- `app/error.tsx` given an error `"db password=hunter2"` → shows the generic message, not that text.

Lint: `pnpm lint` fails on a file that uses `dangerouslySetInnerHTML` (rule configured in the web ESLint config).

## Acceptance

- Logged out, open `/chat` → `/login?next=/chat` → log in → land on `/chat`.
- Reload any protected page while logged in → stays on it, with no flash of the login page.
- Log out in tab 1, then use tab 2 → the next API call in tab 2 goes to `/login`.
- At 375 px width, every page is usable without horizontal scrolling. The whole header and a `ConfirmDialog`
  work with the keyboard alone.
- Response headers on `/documents` include `X-Frame-Options: DENY`.

## Out of scope

Dark mode, i18n, toasts, server-side rendering of user data, markdown rendering, CSP (W15), offline
support, animations beyond Tailwind transitions, a component library.
