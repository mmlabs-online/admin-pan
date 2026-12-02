## Attempt 1 — 2026-12-02
Verdict: PASS

### Checks (run by reviewer)
- pnpm typecheck: clean (`tsc -b`)
- pnpm lint: clean (`eslint .`)
- pnpm format:check: "All matched files use Prettier code style!"
- pnpm test (PLAYWRIGHT_CHROMIUM_PATH=/opt/pw-browsers/chromium): 127 files, 1130 tests passed
- pnpm build: built
- pnpm e2e (PLAYWRIGHT_CHROMIUM_PATH=/opt/pw-browsers/chromium): 31 passed

These match impl-log.md attempt 1.

### Acceptance criteria
- [x] OpenAPI fragments current for `RoleDefinitionRead` and the role-assignment read schemas; no hand-written types. Evidence: `src/api/openapi-snapshot.test.ts` › "role read schemas carry assignment_count, is_org_owner, role_name, org_name as required" passes. The diff does not touch `openapi.json` or `schema.d.ts`. The impl-log records an empty `schemas.py` diff 419735f..9c369b6.
- [x] Roles list / role detail show `assignment_count` and "Org owner role" from `is_org_owner`; the Default marker stays. Evidence: `roles-columns.tsx` Assignments column; `role-name-cell.tsx` `RoleMarkers`; `roles-table.test.tsx` › "Assignments column shows assignment_count per row", "Org owner role badge comes from is_org_owner, not app.org_owner_role_id"; `role-holders-sheet.test.tsx` › "header shows System / Default / Org owner role markers and a visible assignment count"; e2e roles test (owner badge, member count 2, operator delete hint, axe).
- [x] User role assignments and role holders show role name and org name, with key/id fallbacks, and no N+1. Evidence: `assignments.ts` `scopeLabel`/`roleLabel` + `assignments.test.ts`; `user-role-assignments.test.tsx` › "Role cell shows role_name with the key … one GET only" (asserts `seen` equals the single assignments GET); `role-holders-sheet.test.tsx` › "Scope shows org_name; falls back …"; `role-assignment-revoke-dialog.test.tsx` › "names the role and org from the assignment payload; no GET /organizations/{id}". The revoke dialog's org lookup is removed.
- [x] Every 409 on role definition and role assignment writes maps `details[].reason` to specific copy; no reason → "changed"; never the server message. Evidence: `roles/data/errors.ts` `DELETE_409` / `PERMISSIONS_409` match `ROLE_DELETE_CONFLICT_REASONS` / `ROLE_PERMISSIONS_CONFLICT_REASONS` in org-admin-api `app/modules/rbac/service.py` (9c369b6, lines ~1524-1545). `users/data/errors.ts` `ASSIGN_409` covers `assignment_exists` / `changed_concurrently` (service.py 1705-1931). `serverText` is removed; create and rename 409s have no reason in the API and keep fixed copy. Table tests in `roles/data/errors.test.ts` and `users/data/errors.test.ts` cover every reason, no reason, unknown reasons, prototype keys and malformed details, and assert that no server text appears.
- [x] Tests for the new columns/markers, the name fallbacks and the 409 reason tables: all listed above; every test in the plan's "Tests to write" exists and passes.

### Issues
None.

### Rules R1–R11
No violations found. R2: no new HTTP and types still come from the generated schema. R4: the delete hint from `assignment_count` is advisory only; Delete stays enabled and every 409 is handled. R6: API strings render as text inside `<bdi>`. R7: one out-of-plan file (`role-assign-dialog.test.tsx`), justified in impl-log: an existing assertion depended on the old 409 copy. R9: assign/revoke now invalidate `rolesKeys.all(app)`, a prefix of `holdersOf(app)` (`roles/api/queries.ts:27,38`), so the count refreshes.

### Security / a11y blockers
None (no security/a11y review was triggered for this ticket's areas).

### Nits (do not block)
- `users/data/errors.ts` repeats `Object.prototype.hasOwnProperty.call` inline instead of sharing a small `lookup` helper like `roles/data/errors.ts`.
- `role-holders-sheet.tsx` now has two adjacent `role='status'` paragraphs (notice and count). This is harmless, but they could be merged later.

### Follow-ups (out of scope)
- `statusChangeError` (users) falls back to `error.message` for unmapped errors; map it by code.
- `roleFallback` / `fallback` show the server message for unmapped non-409 errors on role writes; consider fixed copy.
- org-admin-api: the docs mention a rename "Role name already exists" 409 that the code never raises (docs lag code).
