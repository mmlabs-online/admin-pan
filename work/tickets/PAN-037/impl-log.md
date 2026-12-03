## Attempt 1 — 2026-12-03

### Files touched
| File | Required because |
|---|---|
| src/features/apps/data/app-schema.ts | AC2: APP_SORTS gains member_count / -member_count; `_sortsMatch` is exact against the API enum |
| src/features/apps/components/apps-columns.tsx | AC2: Members column (formatNumber, SortButton) is the sort control |
| src/features/apps/components/apps-table.test.tsx | AC1, AC2, AC4: replaced `no Members column`; new Members/cycle/round-trip/order tests; Members in sort-header test |
| src/features/apps/data/app-schema.test.ts | AC2: new parse test; bogus sort value now `members` |
| src/features/organizations/components/organizations-table.test.tsx | AC1: API-order test (default sends no sort, name, -name) |

### Tests added / changed
- apps-table.test.tsx › Members column shows member_count (formatted) with a sort button
- apps-table.test.tsx › Members header cycles member_count -> -member_count -> default …
- apps-table.test.tsx › URL round-trip with sort=-member_count
- apps-table.test.tsx › keeps the API row order for mixed-case and accented names …
- apps-table.test.tsx › sort headers (updated)
- app-schema.test.ts › parses member_count and -member_count; bogus-values test updated
- organizations-table.test.tsx › keeps the API row order for mixed-case and accented names …

### Checks (actual output summary)
- typecheck: exit 0
- lint: exit 0
- format:check: all files use Prettier code style
- api:types: no diff in src/api/schema.d.ts
- test: full run 1404 passed, 1 failed (my orgs test asserted default sort `-created_at` is sent; the default is omitted). Fixed; orgs file re-run 25/25 passed. Full suite not re-run after the fix.
- build: exit 0
- e2e: skipped per plan

### Out-of-plan files
None.

### Follow-ups (noticed, not done)
- None.

### Scope self-check
- Could the diff be smaller? No.
- Diff size: about +20 prod / +200 test lines.
