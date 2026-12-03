## Attempt 1 — 2026-12-03
Verdict: PASS

### Checks (run by reviewer)
- `pnpm format:check` — exit 0, "All matched files use Prettier code style!"
- `pnpm typecheck && pnpm lint` — tsc -b exit 0; eslint exit 0.
- `pnpm api:types && git diff --exit-code src/api/schema.d.ts` — exit 0, no diff.
- `pnpm test` (PLAYWRIGHT_CHROMIUM_PATH=/opt/pw-browsers/chromium, full suite) — exit 0, "Test Files 148 passed (148), Tests 1405 passed (1405)". This confirms the implementer's unverified claim: the orgs test fix holds in the full run (previous 1404 passed + 1 failed → now 1405 passed).
- `pnpm build` — exit 0, "built in 1.12s".
- e2e — skipped, per plan (no routing/auth change; `e2e/support/fake-api.ts:93,146` already serves `member_count`).

### Acceptance criteria
- [x] Orgs and Apps send `sort=name` / `-name` unchanged and never re-sort on the client; mixed-case/accented test keeps API order — evidence: `organizations-table.test.tsx › keeps the API row order for mixed-case and accented names (default, name, -name)` and `apps-table.test.tsx › keeps the API row order …` pass. Both assert the request `sort` param (null, `name`, `-name`) and DOM name order equals the fake response order, including a shuffled default order that any client sort would break. Tables use `manualSorting: true` (`apps-table.tsx:89`).
- [x] Apps list offers Members sort in its sort control and URL schema; OpenAPI fragment current — evidence: `app-schema.ts` `APP_SORTS` adds `member_count`/`-member_count`, `_sortsMatch: Same<AppSort, …>` is now exact against the generated enum (`schema.d.ts:4352`) and typecheck passes; `apps-columns.tsx:47-51` Members column with `SortButton`; snapshot already carries the ADM-026 description (`schema.d.ts:4351`), api:types diff clean.
- [x] Existing sort values and defaults unchanged — evidence: `APP_DEFAULT_SORT`, `ORG_SORTS`, `ORG_DEFAULT_SORT` not in the diff; existing PAN-029 sort tests pass unchanged; `app-schema.test.ts` still asserts `key` → undefined and `-key` round-trip.
- [x] Tests for the new sort option (request param, URL round-trip) — evidence: `apps-table.test.tsx › Members header cycles member_count -> -member_count -> default …`, `› URL round-trip with sort=-member_count`, `› Members column shows member_count (formatted) with a sort button`, `› sort headers …` (Members `aria-sort="none"`), `app-schema.test.ts › parses member_count and -member_count` — all pass.

### Ming verification after merge (from plan; carry into the PR)
- On production, sort Organizations and Apps by Name and check that Vietnamese/accented and lower-case names sort with their base letter. Depends on org-admin-api merge gate M-10 (ICU collation `und-x-icu` on prod DB); without it every name sort answers 500 and the list shows its "Couldn't load …" alert with Retry.
- On production, the Members column shows real counts, and Members sort orders them.

### Scope
Changed source files match the plan's file list exactly (`app-schema.ts`, `apps-columns.tsx`, `apps-table.test.tsx`, `app-schema.test.ts`, `organizations-table.test.tsx`). Other changes are workflow bookkeeping (`work/backlog.md`, `work/tickets/PAN-037/*`, `work/tickets/PAN-048b/ticket.md` DONE → MERGED). No High path touched.

### Issues
None.

### Rules (CLAUDE.md)
No violations found. R1: counts come from `AppRead.member_count` (`schema.d.ts:1736`), nothing faked. R2: sort enum checked against the generated type. R7: diff is within plan. R8: all checks green, new behaviour tested. R10: the new sortable header gets `aria-sort` through the existing `getCanSort()` path (`apps-table.tsx:178-182`), and the button has an accessible name.

### Blockers from review agents
None (orchestrator to fill from a11y-review.md if any).

### Nits (do not block)
- 💭 `work/tickets/PAN-048b/ticket.md` and the PAN-048b board row (DONE → MERGED) are edited on this ticket branch, so the PR carries an unrelated board update. This is harmless bookkeeping, but CLAUDE.md says the board changes only on `main`.
- 💭 The order tests build ids as `…00000000000${i}`. This only works for i < 10. That is fine for 5 rows, but it is fragile if someone extends the list.
- 💭 PR description should say "restores the Members column dropped in PAN-015 (R1), now backed by `member_count`" (plan A2), so Ming sees the visible column change.

### Follow-ups (out of scope)
- None.
