Status: READY

# Plan: PAN-036, use the API's new role fields (assignment_count, is_org_owner, role_name, org_name) and 409 reasons

## Spec summary
`docs/spec-v1.md` §5.4 Apps, roles and access:
> "Apps registry (join policy, org mode, origins, default role), roles and their permissions, role assignments per user (app scope or one org), revoke sessions."

Ticket goal (owner, 2026-11-29): "role definitions carry `assignment_count` and `is_org_owner`; role assignments carry `role_name` and `org_name`; 409 conflicts on role writes carry `details[].reason`, which the UI maps to specific copy."

Contract checked against org-admin-api source at main **9c369b6** (`/home/user/mmlabs-online/org-admin-api`):
- `app/modules/rbac/schemas.py:265-286`: `RoleDefinitionRead.is_org_owner: bool`, `assignment_count: int (ge=0)`. The field description says it is "a snapshot: a concurrent grant can still produce 409".
- `schemas.py:335-337`: `role_name: str`, `org_name: str | None` on the assignment read model. `RoleHolderRead` is built from the same `_assignment_read` helper.
- `repository.py:369-378` `assignment_counts`: "Rows per role, no expiry filter: same rows as `role_has_assignments`". The holders endpoint with no `active` filter returns the same rows (`router.py:343-346`, "omitted: all rows").
- `service.py:1524-1545`: `ROLE_DELETE_CONFLICT_REASONS` and `ROLE_PERMISSIONS_CONFLICT_REASONS`. `_role_conflict` returns `code=conflict, details=[{"reason": r}]`, with no `field`.
- `service.py:1360-1363`: delete `super_admin_role_designated` also has `field: "role_id"`.
- `service.py:184-188`: permission PUT `role_has_assignments` is `RoleHasAssignmentsError`, so **code** is `role_has_assignments` and details are `[{field: permission_keys, reason: role_has_assignments}]`.
- `service.py:215-217`: permission PUT **does** raise `changed_concurrently`, via `_set_role_permissions` on an IntegrityError. This corrects the api consult, which found no raise site.
- `service.py:1548-1549, 1705, 1785, 1859, 1875, 1931`: assignment create returns `assignment_exists` or `changed_concurrently`.
- `service.py:2068` (`LastSuperAdminError`, code `last_super_admin`) and `:2086`: revoke's concurrent-change 409 has no details.
- `service.py:1271/1277` (create: "Role key is already taken") and `:1320` (rename: "Role was changed concurrently") have **no reason**.

## Acceptance criteria → verification
| # | Criterion | How the reviewer verifies it |
|---|---|---|
| 1 | OpenAPI schemas for `RoleDefinitionRead` and the role-assignment read schemas are current (R2); no hand-written types. | `src/api/openapi-snapshot.test.ts` › "role read schemas carry assignment_count, is_org_owner, role_name, org_name as required" passes. `git diff` shows no change to `src/api/openapi.json` or `schema.d.ts`, and no new hand-written role/assignment types (types still come from `components['schemas'][…]` in `role-schema.ts` and `assignments.ts`). The impl-log records the 9c369b6 vs snapshot field check. |
| 2 | Roles list / role detail show `assignment_count` and an "Org owner role" marker from `is_org_owner`; the default marker stays. | `roles-table.test.tsx` › "Assignments column shows assignment_count…" and "Org owner role badge comes from is_org_owner, not app.org_owner_role_id"; `role-holders-sheet.test.tsx` › "header shows System / Default / Org owner role markers and a visible assignment count". By hand: `/roles?app=calechip` shows an Assignments column, and the owner row shows "Org owner role". |
| 3 | User role assignments and role holders show the role name and the org name (key / id only when a name is null); no extra per-row requests. | `assignments.test.ts` › `roleLabel` / `scopeLabel` fallbacks; `user-role-assignments.test.tsx` › "Role cell shows role_name with the key; Scope shows org_name; fallbacks; no per-row requests"; `role-holders-sheet.test.tsx` › "Scope shows org_name, falls back to 'Organization <id>'"; `role-assignment-revoke-dialog.test.tsx` › "names the role and org from the assignment payload; no GET /organizations/{id}". |
| 4 | Every 409 on role definition and role assignment writes maps `details[].reason` to specific copy; a 409 without a reason keeps the "changed by someone else" text; nothing falls back to the server `message`. | `roles/data/errors.test.ts` and `users/data/errors.test.ts` table-driven tests: every reason listed in "API calls used", plus no reason, an unknown reason and malformed `details`. Each asserts `JSON.stringify(result)` never contains the server message `'server text'`. `grep -n serverText src/features/roles/data/errors.ts` returns nothing. |
| 5 | Tests for the new columns/markers, the name fallbacks and the 409 reason mapping table. | The tests in "Tests to write" exist and pass. `PLAYWRIGHT_CHROMIUM_PATH=/opt/pw-browsers/chromium pnpm test` and `PLAYWRIGHT_CHROMIUM_PATH=/opt/pw-browsers/chromium pnpm e2e` pass, as do `pnpm typecheck`, `pnpm lint`, `pnpm format:check` and `pnpm build` (R8). |

## Files to create / modify
| File | Change | Required because |
|---|---|---|
| `src/api/openapi-snapshot.test.ts` | Add one test: `components.schemas.RoleDefinitionRead.required` contains `assignment_count`, `is_org_owner`, `is_default`; `AssignmentRead` and `RoleHolderRead` `.required` contain `role_name` and `org_name`; `role_name` is `type: string`; `org_name` has an `anyOf` containing `{type: 'null'}`. Widen the local `Spec` type with `components.schemas`. | AC1, R2 |
| `src/features/roles/data/errors.ts` | Remove `serverText`. Add `UNKNOWN_DELETE` / `UNKNOWN_PERMISSIONS` fallback copy and two reason→copy tables, `DELETE_409` and `PERMISSIONS_409` (copy below). `roleDeleteError`: 409 → `DELETE_409[reason]`; no reason → `CHANGED`; unknown reason → `UNKNOWN_DELETE`. `rolePermissionsError`: 409 → `code === 'role_has_assignments'` or reason → existing revoke-first text; else `PERMISSIONS_409[reason]`; no reason → `CHANGED`; unknown reason → `UNKNOWN_PERMISSIONS`. `roleCreateError`, `roleRenameError` and `roleDefaultError` are unchanged. | AC4 |
| `src/features/roles/data/errors.test.ts` | Replace the two tests that expect `server text` on 409. Add table-driven delete and permission tests. | AC4, AC5 |
| `src/features/users/data/errors.ts` | `assignRoleError` 409 → table `ASSIGN_409` (`assignment_exists`, `changed_concurrently`); no reason → `ASSIGNMENT_CHANGED`; unknown reason → `ASSIGN_UNKNOWN`. `revokeAssignmentError`: keep the `last_super_admin` code branch, and use the shared `ASSIGNMENT_CHANGED` constant (same text as today) for every other 409. `statusChangeError` is untouched. | AC4 |
| `src/features/users/data/errors.test.ts` | Replace the single 409 assertion with a table test for assign. Add a revoke 409 test: `last_super_admin`, no details, and an unknown reason. Assert the server message never appears. | AC4, AC5 |
| `src/features/users/data/assignments.ts` | `scopeLabel(orgId, orgName?: string \| null)` uses `orgName ?? \`Organization ${orgId}\``. Add `roleLabel(a: { role_name: string; role_key: string }) => a.role_name \|\| a.role_key`. | AC3 (nullable `org_name`; defensive role fallback) |
| `src/features/users/data/assignments.test.ts` | `scopeLabel` with `null` name → id fallback; with a name → the name; `orgId` null → App-wide. `roleLabel` with name → name; with `''` (and a cast `null`) → key. | AC3, AC5 |
| `src/features/users/components/user-role-assignments.tsx` | Role cell: `<bdi>{roleLabel(a)}</bdi>` plus, when `role_name` is non-empty, the key as secondary text (`block font-mono text-xs text-muted-foreground`, `whitespace-normal`). Scope cell: `<bdi>{scopeLabel(a.org_id, a.org_name)}</bdi>` instead of the raw `<code>{org_id}</code>`. The revoke `aria-label` and the notices stay keyed by `role_key` (unique, already accepted by e2e). | AC3 |
| `src/features/users/components/user-role-assignments.test.tsx` | New test (see "Tests to write"). Adjust any assertion that matched the raw org id `<code>`. | AC3, AC5 |
| `src/features/users/components/role-assignment-revoke-dialog.tsx` | Drop the `orgQ` lookup (`organizationQueryOptions`, `useActionPermission('organizations.view')`) and use `scopeLabel(assignment.org_id, assignment.org_name)`. Show `roleLabel(assignment)` instead of `role?.name ?? role_key`. Keep `roleQ`: it is still needed for `privileged` (the admin:* hint). Update the header comment. | AC3 (the name is in the payload; remove the extra request) |
| `src/features/users/components/role-assignment-revoke-dialog.test.tsx` | New test; update any test that relied on the org GET. | AC3, AC5 |
| `src/features/users/components/assignment-test-data.ts` | In the fake POST, set `role_name: role.name` and `org_name` from `orgs` (or `null` when no org), like the API. | Fixture fidelity for AC3 tests |
| `src/features/users/api/queries.ts` | `refetchAssignments` invalidates `rolesKeys.all(app)` instead of `rolesKeys.holdersOf(app)` (a superset: the list, detail and holders), so `assignment_count` refreshes after a grant or revoke. | AC2 count must not go stale after assign/revoke (R9 "invalidate the affected queries") |
| `src/features/users/api/queries.test.tsx` | Expectations `holdersOf(…)` → `rolesKeys.all(…)` in the three assignment-mutation tests; update their titles. | Follows the change above |
| `src/features/roles/components/role-name-cell.tsx` | Export `RoleMarkers({ role })`: System (`is_system`), Default (`is_default`), "Org owner role" (`role.is_org_owner`). `RoleNameCell` = name + `RoleMarkers`; it no longer reads `app` from `useRoles()`. | AC2 |
| `src/features/roles/components/roles-columns.tsx` | Remove the stale "No Assignments column…" comment (keep the no-sorting note). Add column `{ id: 'assignments', header: 'Assignments', cell: row.original.assignment_count }` after Permissions. | AC2 |
| `src/features/roles/components/roles-row-actions.tsx` | `isOwner = role.is_org_owner`. Change the delete reason text to `"The app's org owner role can't be deleted"`, so it no longer duplicates the badge text "Org owner role". | AC2 (single source: the API field); avoids an ambiguous text match |
| `src/features/roles/components/role-holders-sheet.tsx` | Render `<RoleMarkers role={role} />` under the title (outside `SheetDescription`). Make the count status line visible (`text-sm text-muted-foreground` instead of `sr-only`; same text). Scope cell `scopeLabel(h.org_id, h.org_name)` wrapped in `<bdi>`. | AC2 (role detail), AC3 |
| `src/features/roles/components/role-delete-dialog.tsx` | When `currentRow.assignment_count > 0`, append a sentence to `desc`: `"{n} assignment(s) still use this role, expired and organization ones included. The API refuses to delete a role that has assignments; revoke them first."` Delete stays enabled (hint only). Update the header comment. | AC2 (count used where it matters); R4: the API decides |
| `src/features/roles/components/role-delete-dialog.test.tsx` | Rewrite the 409 test (no `server text`), and add the hint and reason tests. | AC4, AC5 |
| `src/features/roles/components/role-permissions-dialog.test.tsx` | Add one test: 409 `{reason: default_role_admin_permission}` shows mapped copy, not `server text`. Update any existing assertion that expected "The API refused this permission set". | AC4, AC5 |
| `src/features/roles/components/roles-table.test.tsx` | Badge text `'Org owner'` → `'Org owner role'` (line 86); the delete-reason test (line 355) expects the new reason text inside the menu. New column and source tests. | AC2, AC5 |
| `src/features/roles/components/role-holders-sheet.test.tsx` | New marker, count and scope tests. | AC2, AC3, AC5 |
| `src/features/roles/components/test-data.ts` | `CAL_OWNER_ID` role: `is_org_owner: true`, `assignment_count: 3`. `OPERATOR_ID`: `assignment_count: 1` (only if the delete-hint test uses it; otherwise give a dedicated override in that test). | AC2 tests must not pass through the old `app.org_owner_role_id` path |
| `e2e/support/fake-api.ts` | Calechip owner role `is_org_owner: true`. `GET …/role-definitions` (and `/{id}`) compute `assignment_count` from the per-install `assignments` map. Seed and POST rows set `org_name` from `ORGS` (null only when `org_id` is null), like the API. | e2e fake must mirror the API so the new UI is exercised |
| `e2e/pages.e2e.ts` | In the roles test: the calechip owner row shows "Org owner role"; the member row's Assignments cell shows `2` (cy's seeded rows); the stoktok:operator delete confirm contains "1 assignment" (the existing axe run then covers the hint). | AC2 end-to-end, a11y of the new text |

No other files. `src/features/apps/data/errors.ts` is **not** edited; its exported helpers `firstReason` and `message` are enough.

## Tests to write
| Test (file › name) | Covers |
|---|---|
| `src/api/openapi-snapshot.test.ts` › "role read schemas carry assignment_count, is_org_owner, role_name, org_name as required" | AC1 |
| `roles/data/errors.test.ts` › "roleDeleteError 409: each reason → its own copy" (`it.each` over `system_role`, `default_role`, `org_owner_role`, `super_admin_role_designated` with `field: role_id`, `role_has_assignments`, `changed_concurrently`; the six texts are distinct) | AC4 |
| `roles/data/errors.test.ts` › "roleDeleteError 409 without reason → changed-by-someone-else; unknown reason → refused copy; malformed details (string, `[null]`, `[{reason: 3}]`) → changed; never the server message" | AC4 |
| `roles/data/errors.test.ts` › "rolePermissionsError 409: each reason → its own copy" (all 8 reasons; `role_has_assignments` both as `code=role_has_assignments` with field `permission_keys` and as `code=conflict` with the reason; `wildcard_not_allowed` and `role_has_org_permissions` with `field: permission_keys`) | AC4 |
| `roles/data/errors.test.ts` › "rolePermissionsError 409 without reason → changed; unknown → refused; never the server message (300-char message not present)" (replaces the "fixed lead plus the API message" test) | AC4 |
| `roles/data/errors.test.ts` › existing `roleRenameError` / `roleCreateError` 409 tests unchanged (no reason → changed / key-exists) | AC4 regression |
| `users/data/errors.test.ts` › "assignRoleError 409: assignment_exists / changed_concurrently / no reason / unknown reason → distinct fixed copy, never the server message" | AC4 |
| `users/data/errors.test.ts` › "revokeAssignmentError 409: last_super_admin by code; no details and an unknown reason → changed text; never the server message" | AC4 |
| `users/data/assignments.test.ts` › "scopeLabel: null org → App-wide; name → name; null name → 'Organization <id>'" and "roleLabel: name, else key" | AC3 |
| `roles-table.test.tsx` › "Assignments column shows assignment_count per row (calechip:owner 3, calechip:member 0)" (header via `getByRole('columnheader', {name: 'Assignments'})`) | AC2 |
| `roles-table.test.tsx` › "Org owner role badge comes from is_org_owner, not app.org_owner_role_id" (serve calechip with `org_owner_role_id: null` but the owner role `is_org_owner: true` → badge shown; and a role with `is_org_owner: false` while the app points at it → no badge) | AC2 |
| `roles-table.test.tsx` › existing badge test updated: `Default` still shown on member | AC2 (default marker kept) |
| `role-holders-sheet.test.tsx` › "header shows System / Default / Org owner role markers and a visible assignment count" | AC2 |
| `role-holders-sheet.test.tsx` › "Scope shows org_name; falls back to 'Organization <id>' when org_name is null; App-wide when org_id is null" | AC3 |
| `role-delete-dialog.test.tsx` › "assignment_count > 0 shows the revoke-first hint in the description; Delete stays enabled; count 0 shows no hint" | AC2 |
| `role-delete-dialog.test.tsx` › "409 role_has_assignments shows the revoke-first copy inline (role=alert, aria-describedby); no server text" (replaces the current 409 test) | AC4 |
| `role-permissions-dialog.test.tsx` › "409 default_role_admin_permission shows the mapped copy, not the server message" | AC4 |
| `user-role-assignments.test.tsx` › "Role cell shows role_name with the key; Scope shows org_name; null org_name → 'Organization <id>'; only one GET (role-assignments), no per-row /organizations or /role-definitions requests" | AC3 |
| `role-assignment-revoke-dialog.test.tsx` › "names the role and org from the assignment payload; no GET /organizations/{id}" | AC3 |
| `users/api/queries.test.tsx` › three assignment-mutation tests now expect `rolesKeys.all(app)` | Count stays fresh |
| `e2e/pages.e2e.ts` › roles test extended (owner badge, member count 2, operator delete hint, axe) | AC2 end-to-end |

## Approach
1. **AC1 (confirm only).** The snapshot is from 419735f (PAN-041). At 9c369b6, `app/modules/rbac/schemas.py` declares the same four fields with the same types (lines 265-286, 335-337). The implementer runs `git -C /home/user/mmlabs-online/org-admin-api diff 419735f 9c369b6 -- app/modules/rbac/schemas.py`, records the result in impl-log, and writes the snapshot test. If the diff changes any of these four fields, stop and record a follow-up; do **not** hand-edit `openapi.json` (R2).
2. **409 tables (AC4)** in `roles/data/errors.ts` and `users/data/errors.ts`, keyed on `firstReason(error)` alone (role-level reasons have no `field`, and no reason is shared by two meanings within one endpoint). Copy:
   - `DELETE_409`:
     - `system_role`: "System roles can't be deleted."
     - `default_role`: "This is the app's default role. Choose another default role first."
     - `org_owner_role`: "This is the app's org owner role. Choose another org owner role in the app's settings first."
     - `super_admin_role_designated`: "This is the app's super-admin role. Clear it in the app's settings first."
     - `role_has_assignments`: "Users still hold this role (expired and organization assignments count too). Revoke its assignments first; Assignments in the row menu lists them."
     - `changed_concurrently`: "This role changed while it was being deleted, for example someone granted it. Reload the list and try again."
     - Unknown reason (`UNKNOWN_DELETE`): "The API refused to delete this role. Reload the list and try again."
   - `PERMISSIONS_409`:
     - `default_role_admin_permission`: "This is the app's default role, so it can't hold admin-only permissions. Remove them, or choose another default role first."
     - `org_owner_admin_permission`: "This is the app's org owner role, so it can't hold admin-only permissions. Remove them, or choose another org owner role first."
     - `default_role_org_permission`: "This is the default role of an app that requires organizations, so it can't hold org-scoped permissions. Remove them, or choose another default role first."
     - `role_has_org_permissions`: "This is the app's super-admin role, so it can hold app-level permissions only. Remove the org-scoped ones."
     - `wildcard_not_allowed`: "This is the app's super-admin role, so it can't hold the app wildcard permission (ending in :*)."
     - `super_admin_must_keep_wildcard`: "admin:super-admin must keep admin:*. Select it again."
     - `role_has_assignments`: keep the existing text, checked by code **or** reason first.
     - `changed_concurrently`: `CHANGED`.
     - Unknown reason (`UNKNOWN_PERMISSIONS`): "The API refused this permission set. Close the dialog, reload and try again."
   - `ASSIGN_409`:
     - `assignment_exists`: "This user already holds this role in this scope. The list was refreshed."
     - `changed_concurrently`: `ASSIGNMENT_CHANGED`.
     - No reason: `ASSIGNMENT_CHANGED`.
     - Unknown reason (`ASSIGN_UNKNOWN`): "The API refused this grant. The list was refreshed; try again."
   - `ASSIGNMENT_CHANGED` = the current revoke text "This assignment changed at the same time. The list was refreshed; try again."
   - A 409 with no reason on role writes → `CHANGED` ("This role was changed by someone else. Close the dialog and try again."), as AC4 requires.
   - Use `Object.hasOwn(TABLE, reason)` (or a `Map`) so a reason like `toString` or `__proto__` can't hit a prototype key.
   - Never `error.message` on a 409.
   - Non-409 branches are unchanged. They are outside AC4, which is about 409s.
3. **Data and labels (AC3).** Widen `scopeLabel` to accept `null` and add `roleLabel`. Wire them into the user sheet table, the holders sheet and the revoke dialog. The revoke dialog loses its org GET (the name now comes with the assignment). It keeps the role GET for `privileged`. All API strings render as React text inside `<bdi>` (R6). No new requests anywhere (no N+1).
4. **Markers and count (AC2).**
   - Add `RoleMarkers`, read from `role.is_org_owner` / `is_default` / `is_system` only.
   - Add the Assignments column. Row-action delete hints use `role.is_org_owner`.
   - The holders sheet shows the markers and a visible live count.
   - The delete dialog shows an advisory hint from `assignment_count`, but never blocks on it (snapshot; R4).
5. **Freshness.** Assign and revoke invalidate `rolesKeys.all(app)`, so the roles list count, role detail and holders refetch. Role writes already invalidate `rolesKeys.all(app)`.
6. **Fixtures.** Update unit fixtures (`test-data.ts`, `assignment-test-data.ts`) and the e2e fake so they behave like the API. Then update tests whose text changed ("Org owner" → "Org owner role", the delete reason, the 409 copy).
7. **Checks.** Run `pnpm typecheck`, `pnpm lint`, `pnpm format`, `pnpm format:check`, `PLAYWRIGHT_CHROMIUM_PATH=/opt/pw-browsers/chromium pnpm test`, `PLAYWRIGHT_CHROMIUM_PATH=/opt/pw-browsers/chromium pnpm e2e` and `pnpm build`, and record the results in impl-log (R8).

Rules:
- **R1**: no faked data; every value comes from API fields.
- **R2**: generated types only; no new HTTP; `src/api/` untouched except the snapshot test.
- **R4**: the count hint is advisory, and every 409 is handled.
- **R6**: text-only rendering.
- **R7**: the file list above; no change to `roleDefaultError`, `statusChangeError`, `apps/data/errors.ts` or the users-list Access chips.
- **R9**: no optimistic updates; invalidation after success and after 409.
- **R10**:
  - The column has a header and markers are visible text.
  - The delete hint is in the dialog description, which `ConfirmDialog` already describes.
  - Error copy stays `role=alert` and linked via `aria-describedby`.
  - The count line in the sheet stays `role=status`.

## Specialist input used
- api-platform-engineer:
  - **Adopted**: AC1 is confirm-only; key on reason alone via `firstReason`; one table per endpoint inside the feature's errors file; keep the `code === 'role_has_assignments'` check; tests with an unknown reason, no details and malformed details, plus a no-server-message assertion; hint only, no block on `assignment_count`.
  - **Corrected**: permission PUT `changed_concurrently` does have a raise site (`service.py:215-217`), so it gets real copy, not just a test.
  - **Not needed**: the 412 note. The roles feature sends no `If-Match` on the permission PUT (grep: none in `src/features/roles`), so 412 can't occur.
  - **Batch endpoint (open Q1)**: not used by any screen. `role-assign-dialog` posts to `/users/{id}/role-assignments` for both targets (`users/api/queries.ts:390`). No change.
  - **Snapshot vs 9c369b6 (Q4)**: I checked the source fields; the implementer records the schemas.py diff.
- frontend-developer:
  - **Adopted**: Assignments column; remove the stale comment; badge from `is_org_owner` with text "Org owner role"; holders sheet as the role detail; `scopeLabel` accepts null; role name with the key as secondary text; fixture `is_org_owner: true` on the owner; invalidate the roles list after assign/revoke (they found the risk, and I confirmed `refetchAssignments` misses the list); a snapshot test for AC1.
  - **Adjusted**: the revoke `aria-label` and the success notices keep `role_key` (unique identifier; the visible cell shows the name, and the dialog shows name and key). This keeps the diff small and the e2e selector stable.
  - **Adjusted**: the holders sheet shows the live holders `total` as its count, not the list snapshot. It counts the same rows (`repository.py:370`) and is fresher.
  - **Adopted**: leave `roleDefaultError` alone. PAN-034b is merged; that function is a `PATCH /apps` write with fixed copy and no server text on 409.
  - **Adopted**: `statusChangeError` falls back to `error.message` on a user PATCH. That is not a role write (R7), so it is a follow-up.
- Open questions resolved here:
  - Is the role detail the holders sheet? Yes.
  - Deleted-org copy: keep "Organization <id>". Org delete is refused while assignments exist (`org_has_assignments`), so this is a rare defensive case and needs no new wording.
  - Delete pre-check: hint, never block.
  - Batch 409: not used.
  - `statusChangeError`: follow-up.

## Assumptions
- `role_name` is non-null per the schema. `roleLabel` falls back to `role_key` only defensively (empty or null at runtime).
- Reasons are free strings. An unknown reason gets per-endpoint "refused" copy, not the "changed" text, because it may not be a concurrent change. A 409 with **no** reason gets the "changed by someone else" text, as AC4 says.
- `roleCreateError` keeps "A role with this key already exists." on every 409. Create has no reason, and its only 409 is "Role key is already taken" (`service.py:1271/1277`).
- The users-list Access chips (`user-access-cell`, `UserWithAccessRead.access[].roles`) have no `role_name` / `org_name` in the API schema. They are out of scope (AC3 names "user role assignments and role holders").
- Follow-ups (not in this diff):
  - `statusChangeError` shows `error.message` for unmapped API errors; map it by code (users feature).
  - `roleFallback` / `fallback` show the server message for unmapped non-409 errors on role writes; consider fixed copy.
  - org-admin-api: the API docs mention a rename "Role name already exists" 409 that the code never raises (docs lag code).

## Blocking questions
None.

## Split proposal
None. About 150 lines of product code and about 300 lines of tests across the existing roles and users features; no new screen; one spec feature (§5.4).

## Screens
| Route | Permission | States (loading / empty / error / 403 / happy) | User actions → mutation | Invalidates |
|---|---|---|---|---|
| `/roles?app=<key>`: roles table | `admin:apps:read` (GET role-definitions) | All existing states unchanged. Happy: new Assignments column and "Org owner role" badge. | Delete (row menu, `admin:roles:manage`) → confirm dialog with the count hint → `DELETE …/roles/{id}`; 409 → reason copy inline. Permissions (`admin:roles:manage`) → `PUT …/permissions`; 409 → reason copy. | Role writes: `rolesKeys.all(app)` on success, 404, 409 or unknown outcome (unchanged) |
| `/roles` → Assignments sheet (role detail) | `admin:users:read` (GET holders) | Loading / empty / error / 404 / 403 unchanged. Happy: markers under the title, visible "{n} assignments", Scope = org name. | Assign (`admin:roles:assign`) → `POST /users/{id}/role-assignments`; 409 → reason copy | `usersKeys.roleAssignmentsAll(user)`, **`rolesKeys.all(app)`** (was `holdersOf`), `usersKeys.lists()` |
| `/users` → user sheet "Apps & roles" | `admin:users:read` (GET role-assignments) | Loading / empty / error / 403 unchanged. Happy: Role = name + key, Scope = org name or "Organization <id>" / App-wide. | Assign → as above. Revoke (`admin:roles:assign`) → confirm (names role name + key, user, org name) → `DELETE …/role-assignments/{aid}`; 409 `last_super_admin` / other → fixed copy | Same as assign (+ user detail on 404, unchanged) |

## API calls used
| Method | Path | Params / body | Response type (generated schema) | Error codes handled | org-admin-api ticket |
|---|---|---|---|---|---|
| GET | `/api/v1/apps/{key}/role-definitions` (and `/{role_id}`) | `limit`, `offset` | `Page_RoleDefinitionRead_` / `RoleDefinitionRead` (`assignment_count`, `is_org_owner` used) | unchanged | USR-26 |
| GET | `/api/v1/apps/{key}/role-definitions/{role_id}/assignments` | `limit`, `offset` | `Page_RoleHolderRead_` (`org_name` used) | unchanged | USR-17, USR-27 |
| GET | `/api/v1/users/{user_id}/role-assignments` | `limit`, `offset` | `Page_AssignmentRead_` (`role_name`, `org_name` used) | unchanged | USR-27 |
| DELETE | `/api/v1/apps/{key}/roles/{role_id}` | none | 204 | 409 `conflict` + reason ∈ {`system_role`, `default_role`, `org_owner_role`, `super_admin_role_designated` (field `role_id`), `role_has_assignments`, `changed_concurrently`}; no reason → changed; 404; 403; unknown outcome | USR-26 |
| PUT | `/api/v1/apps/{key}/roles/{role_id}/permissions` | `{permission_keys}` | `RoleRead` | 409 `conflict` + reason ∈ {`default_role_admin_permission`, `org_owner_admin_permission`, `default_role_org_permission`, `role_has_org_permissions`, `wildcard_not_allowed`, `super_admin_must_keep_wildcard`, `changed_concurrently`}; 409 `role_has_assignments` (code and reason); no reason → changed; 422 unchanged; 404; 403 | USR-26 |
| POST | `/api/v1/users/{user_id}/role-assignments` | `AssignmentCreate` (unchanged) | `AssignmentRead` | 409 `conflict` + reason ∈ {`assignment_exists`, `changed_concurrently`}; no reason → changed; 422 / 403 / 404 / unknown unchanged | USR-26 |
| DELETE | `/api/v1/users/{user_id}/role-assignments/{assignment_id}` | none | 204 | 409 `last_super_admin` (code); 409 without details → changed; 404 / 403 / unknown unchanged | (existing) |
| GET | `/api/v1/organizations/{org_id}` | none | none | **No longer called** from the revoke dialog (`org_name` comes with the assignment) | none |

Not changed: `POST /apps/{key}/roles` and `PATCH /apps/{key}/roles/{role_id}` (409s carry no reason at 9c369b6), `PATCH /apps/{key}` (`roleDefaultError`), and `POST …/roles/{id}/assignment-batches` (not used by any screen).
