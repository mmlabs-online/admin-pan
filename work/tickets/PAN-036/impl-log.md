## Attempt 1 — 2026-12-02

### Files touched
| File | Required because |
|---|---|
| `src/api/openapi-snapshot.test.ts` | AC1: snapshot test for the four new fields. |
| `src/features/roles/data/errors.ts` (+ test) | AC4: DELETE_409 / PERMISSIONS_409 reason tables; `serverText` removed. |
| `src/features/users/data/errors.ts` (+ test) | AC4: ASSIGN_409 table; shared `ASSIGNMENT_CHANGED`. |
| `src/features/users/data/assignments.ts` (+ test) | AC3: `scopeLabel` takes a null name; new `roleLabel`. |
| `src/features/users/components/user-role-assignments.tsx` (+ test) | AC3: role name + key, org name in Scope. |
| `src/features/users/components/role-assignment-revoke-dialog.tsx` (+ test) | AC3: names from the payload; org GET dropped. |
| `src/features/users/components/assignment-test-data.ts` | Fake POST sets `role_name` / `org_name`. |
| `src/features/users/api/queries.ts` (+ test) | Assign/revoke invalidate `rolesKeys.all(app)` so `assignment_count` refreshes. |
| `src/features/roles/components/role-name-cell.tsx` | `RoleMarkers` from `is_org_owner` / `is_default` / `is_system`. |
| `src/features/roles/components/roles-columns.tsx` | Assignments column; stale comment removed. |
| `src/features/roles/components/roles-row-actions.tsx` | `isOwner = role.is_org_owner`; new delete reason text. |
| `src/features/roles/components/role-holders-sheet.tsx` (+ test) | Markers, visible count, org name in Scope. |
| `src/features/roles/components/role-delete-dialog.tsx` (+ test) | Advisory hint from `assignment_count`. |
| `src/features/roles/components/role-permissions-dialog.test.tsx`, `roles-table.test.tsx`, `test-data.ts` | New copy / column / owner fixture. |
| `e2e/support/fake-api.ts`, `e2e/pages.e2e.ts` | Fake mirrors the API (count, `is_org_owner`, `org_name`); roles e2e extended. |

### AC1 check
`git -C /home/user/mmlabs-online/org-admin-api diff 419735f 9c369b6 -- app/modules/rbac/schemas.py` is empty. The snapshot `openapi.json` already has `assignment_count`, `is_org_owner` (RoleDefinitionRead) and `role_name`, `org_name` (AssignmentRead, RoleHolderRead), all required. No change to `openapi.json` / `schema.d.ts`.

### Tests added / changed
- `openapi-snapshot.test.ts` › role read schemas carry assignment_count, is_org_owner, role_name, org_name as required
- `roles/data/errors.test.ts` › permissions 409 per reason (it.each), code `role_has_assignments`, no/unknown/prototype/malformed reasons; delete 409 per reason, distinct copy, no/unknown/malformed
- `users/data/errors.test.ts` › assign 409 table; revoke 409 no details / unknown reason
- `users/data/assignments.test.ts` › scopeLabel null name, roleLabel
- `roles-table.test.tsx` › Assignments column; badge from `is_org_owner` (existing badge/reason tests updated)
- `role-holders-sheet.test.tsx` › markers + visible count; Scope fallbacks
- `role-delete-dialog.test.tsx` › hint with count; 409 reason copy (replaces server-text test)
- `role-permissions-dialog.test.tsx` › 409 reason mapped, no server text
- `user-role-assignments.test.tsx` › role name + key, org name, fallback, single GET
- `role-assignment-revoke-dialog.test.tsx` › payload names, no org GET (org-lookup test replaced by null `org_name` test)
- `users/api/queries.test.tsx` › expect `rolesKeys.all(app)`
- `role-assign-dialog.test.tsx` › 409 now sends `assignment_exists` and expects the new copy
- `e2e/pages.e2e.ts` › roles: owner badge, member count 2, operator delete hint

### Checks (actual output summary)
- pnpm typecheck: clean
- pnpm lint: clean
- pnpm format:check: all files use Prettier code style
- pnpm test (PLAYWRIGHT_CHROMIUM_PATH set): 127 files, 1130 tests passed
- pnpm build: built
- pnpm e2e: 31 passed

### Out-of-plan files
- `src/features/users/components/role-assign-dialog.test.tsx` — an existing 409 assertion expected the old combined copy; updated to the `assignment_exists` reason copy.

### Follow-ups (noticed, not done)
- `statusChangeError` shows `error.message` for unmapped API errors (users feature).
- `roleFallback` / `fallback` show the server message for unmapped non-409 errors on role writes.
- org-admin-api: docs mention a rename "Role name already exists" 409 the code never raises.
- Node has no `Object.hasOwn` in this tsconfig lib; used `Object.prototype.hasOwnProperty.call` for the reason tables.

### Scope self-check
- Could the diff be smaller? No.
- Diff size: see `git diff --shortstat` (27 files modified, plus this log).
