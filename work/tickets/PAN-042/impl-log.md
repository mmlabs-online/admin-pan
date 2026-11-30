
## Attempt 1 — 2026-11-30

### Files touched
| File | Required because |
|---|---|
| src/features/users/api/queries.ts | `UsersSearchBody`, `toUsersSearchBody`; list now POST /users/search |
| src/lib/permissions/registry.ts | route operation is the POST search |
| src/routes/_authenticated/users/index.tsx | comment only |
| docs/adr/0005-server-side-tables.md | Amendment (PAN-042) |
| src/features/users/api/queries.test.tsx | POST body, body helper and drift tests |
| src/features/users/components/users-table.test.tsx | `listServer` body recorder; migrated paging/email/status tests; probe, no-GET, 422, network tests |
| src/features/users/components/users-detail-sheet.test.tsx, users-status-dialog.test.tsx | serve/count the list on POST |
| src/features/users/components/assignment-test-data.ts | drop GET list branch; 422 only for `email_match` without `email`; apply `status` |
| e2e/support/fake-api.ts | `POST /api/v1/users/search` replaces GET list |
| e2e/pages.e2e.ts | users test asserts POST body; role-assignments title/exemption |
| e2e/support/fixtures.ts | fixture-wide "no `@`/`%40` in any request or page URL" check |

### Tests added / changed
- queries.test.tsx › usersListQueryOptions POST (replaced), toUsersSearchBody, drift
- users-table.test.tsx › next page / typed email / status (migrated to bodies); probe test; never GET; 422 email_required; 422 validation_error; network failure + Retry
- e2e users test and role-assignments test updated; auto fixture leak check (all e2e tests)

### Checks (actual output summary)
- pnpm typecheck: clean
- pnpm lint: clean
- pnpm format:check: all files use Prettier style
- pnpm test: 125 files, 1087 tests passed
- pnpm build: built OK
- pnpm e2e: 30 passed

### Out-of-plan files
None

### Follow-ups (noticed, not done)
- Short `gcTime` for the users list query when an email filter is set.
- `maxLength` 254 on the users email filter input (shared toolbar).
- `use-table-url-state` pushes a history entry per filter keystroke; consider `replace`.
- `docs/spec-v1.md` §5.2 and API table still name `GET /api/v1/users`; update via `/idea`.
- PAN-040 must extend `toUsersSearchBody`, not reintroduce the GET.

### Scope self-check
- Could the diff be smaller? No (mostly tests).
- Diff size: see `git diff --shortstat`
