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
