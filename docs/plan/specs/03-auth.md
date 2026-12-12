# 03 — Auth

> **As built (T7):** one `AuthForm` component serves `/login` and `/signup` and keeps `next` on the link between them.
> Field messages are fixed strings ("Enter a valid email address.", "Password must be 8 to 72 characters."), never zod's
> text. On `/account`, a wrong password shows "Incorrect password." inside the dialog instead of the login form's
> "Invalid email or password". `useAction.run` resolves `{ ok }` (spec 02), so a 204 with no body still counts as success.
> Acceptance (this spec and 02) was run in Chromium against `docker compose` on 2026-12-12; all items passed.

**Goal:** a visitor can sign up, log in, stay logged in across reloads, log out, and permanently
delete their account; every other API route knows exactly which user is calling.
**Rules served:** R2 (identity is the basis of all isolation), R6 (account deletion removes everything).
**Tasks:** T6 (§Backend), T7 (§Frontend).
**Depends on:** 00, `users` table in 01, shell + API client in 02.

## Decisions

| # | Decision |
|---|---|
| A1 | Email normalised: trimmed + lowercased before validation, storage and lookup. Max 254 chars. |
| A2 | Password 8–72 **bytes** (UTF-8). bcrypt ignores bytes past 72, so longer input is rejected, not silently truncated. |
| A3 | bcryptjs with `BCRYPT_COST` (12; tests 4). |
| A4 | JWT HS256 signed with `JWT_SECRET`, payload `{ sub: userId }`, expiry 7 days. Verification pins the algorithm (no `none`, no alg switching). |
| A5 | Cookie `session`: httpOnly, `SameSite=Lax`, `Secure` when `COOKIE_SECURE=true` (only behind HTTPS; docker compose serves plain HTTP, so it stays `false` there), `Path=/`, max-age 7 days. Lax + same-origin (D6) is the CSRF defence: cross-site POSTs carry no cookie. |
| A6 | `requireAuth` verifies the token **and** confirms the user row exists (one PK lookup), so a deleted account's token stops working immediately. |
| A7 | Logout clears the cookie only (stateless JWT); a stolen token stays valid until expiry. Accepted trade-off → ruling. |
| A8 | Login failure is one generic 401 for unknown email and wrong password. Unknown email still runs a bcrypt compare against a fixed dummy hash so timing does not reveal accounts. |
| A9 | Signup with an existing email → 409 `EMAIL_TAKEN`. This reveals that an account exists; accepted for usability → ruling. |
| A10 | Account deletion requires re-entering the password. |
| A11 | Rate limits, each `AUTH_RATE_LIMIT_PER_MIN` per minute → 429 `RATE_LIMITED`: per IP on signup and login (best effort, since the Next.js proxy passes on a client-sent `X-Forwarded-For`); per account (normalised email) on login; per user on `DELETE /api/auth/account`. The last two cannot be forged. |

## Backend

### Data used (defined in 01, not here)
`users(id, email unique, password_hash, created_at)`. Every user-owned table references
`users(id) ON DELETE CASCADE` — account deletion relies on that.

### Shared schemas (`@chat/shared`)
| Schema | Shape |
|---|---|
| `SignupBody` / `LoginBody` | `{ email: string, password: string }` with A1/A2 rules |
| `DeleteAccountBody` | `{ password: string }` |
| `User` | `{ id: string (uuid), email: string }` |
| `AuthResponse` | `{ user: User }` |

### Endpoints
| Method & path | Auth | Success | Errors |
|---|---|---|---|
| `POST /api/auth/signup` | — | 201 `AuthResponse` + sets cookie | 400 `VALIDATION_ERROR`, 409 `EMAIL_TAKEN`, 429 |
| `POST /api/auth/login` | — | 200 `AuthResponse` + sets cookie | 400, 401 `INVALID_CREDENTIALS`, 429 |
| `POST /api/auth/logout` | — | 204, clears cookie (idempotent) | — |
| `GET /api/auth/me` | required | 200 `AuthResponse` | 401 `UNAUTHENTICATED` |
| `DELETE /api/auth/account` | required | 204, clears cookie | 400, 401 `INVALID_CREDENTIALS` (wrong password), 429 |

No response ever contains `password_hash`.

### Modules
| Layer | Module | Responsibility |
|---|---|---|
| lib | `lib/password.ts` | hash, verify, dummy-hash compare (A3, A8) |
| lib | `lib/jwt.ts` | sign / verify with pinned alg and expiry (A4) |
| repository | `repositories/usersRepo.ts` | `insert` (returns row, or `null` on unique violation), `findByEmail`, `findById`, `deleteById` (returns deleted id or `null`) — all optional `client` |
| service | `services/authService.ts` | signup / login / deleteAccount; maps `null` to `EMAIL_TAKEN` / `INVALID_CREDENTIALS` |
| middleware | `middleware/requireAuth.ts` | cookie → verify → user exists → `req.user = { id, email }`; any failure → 401 and clear cookie (A6) |
| middleware | `middleware/rateLimits.ts` | per-IP, per-account and per-user limiters (A11); limit from config |
| route | `routes/auth.ts` | zod-parse, call service, set/clear cookie, shape response |

`req.user.id` is the **only** source of `userId` for all later routes; it is never read from a body,
query or path.

## Frontend

| Route | Access | Contents |
|---|---|---|
| `/login` | public; authenticated → redirect `/documents` | email, password, submit, link to `/signup` |
| `/signup` | public; authenticated → redirect `/documents` | email, password, submit, link to `/login` |
| `/account` | protected | shows email; "Delete account" opens a confirm dialog that requires the password |

- Forms validate with the shared `SignupBody` / `LoginBody` schemas before calling the API; server
  errors map by `code` to messages: `INVALID_CREDENTIALS` → "Invalid email or password",
  `EMAIL_TAKEN` → "An account with this email already exists", `RATE_LIMITED` → "Too many attempts, try again in a minute".
- Submit is disabled while pending; no double submits.
- Header (from 02) shows the user's email and a Log out button; logout → `/login`.
- Successful delete → `/signup` with a one-time notice "Your account and all your data were deleted".
- Route protection and 401 handling come from 02 (`/api/auth/me` on load; any 401 → `/login`).

## Tests

Unit:
- `password`: hash then verify same password → true; different password → false.
- `SignupBody`: `"  Alice@Example.COM "` → `"alice@example.com"`; `"not-an-email"` → invalid;
  7-byte password → invalid; 72-byte → valid; 73-byte → invalid; 30 emoji (120 bytes) → invalid.
- `jwt`: sign → verify returns `sub`; expired token → invalid; signed with another secret → invalid;
  payload tampered → invalid; header `alg: none` → invalid.

API flow (Supertest, real DB):
- **Happy path:** signup `a@x.com` → 201 + `Set-Cookie session` with `HttpOnly` and `SameSite=Lax`
  → `me` 200 with that email → logout 204 → `me` 401 → login 200 → `me` 200.
- Signup `A@X.com` after `a@x.com` exists → 409 `EMAIL_TAKEN`; DB still has one row.
- Login with wrong password and login with unknown email → both 401, **identical bodies**.
- `me` with no cookie → 401; with `session=garbage` → 401 and cookie cleared.
- No auth response body contains the substring `password_hash` or the `$2` bcrypt prefix.
- `COOKIE_SECURE=true` → `Set-Cookie` includes `Secure`; `NODE_ENV=production` with `COOKIE_SECURE=false` → it does not.
- Rate limit set to 3: 4th login attempt within a minute → 429 `RATE_LIMITED`. Same with a different
  `X-Forwarded-For` on every attempt against one account (another account is unaffected); same for 4 wrong-password
  `DELETE /api/auth/account` calls from one session.
- **Delete account:** wrong password → 401 and user still exists; correct password → 204, then the
  old cookie on `me` → 401, login → 401, `users` row gone. (04 and 06 extend this test to assert
  documents, chunks and messages are gone too.)
- Token for a user deleted directly in the DB → `me` 401 (A6).

Web (RTL):
- Login with `bad-email` shows a validation message and makes no request.
- Login with API returning 401 `INVALID_CREDENTIALS` shows "Invalid email or password".
- Successful login navigates to `/documents`.
- Signup with API returning 409 shows the "already exists" message.
- Submit button is disabled while the request is pending.
- Delete-account dialog: confirm disabled until a password is typed; Cancel makes no request;
  confirm calls `DELETE /api/auth/account` with the password.

## Acceptance

- Two browsers, two accounts: each sees only their own email in the header; logging out one doesn't affect the other.
- Reloading any protected page while logged in stays logged in; after logout it redirects to `/login`.
- Deleting an account logs the user out and their credentials no longer work.

## Out of scope

OAuth, email verification, password reset, refresh tokens / token revocation list, 2FA, account lockout.
