# PAN-036 consult: frontend-developer (read-only)

## Findings

**Already done (PAN-041 / earlier):** `src/api/openapi.json` (and `schema.d.ts`) already contain `RoleDefinitionRead.assignment_count` and `is_org_owner`, and `role_name` and `org_name` (nullable) on `AssignmentRead` and `RoleHolderRead`. `src/features/roles/components/test-data.ts` `role()` already defaults `is_org_owner:false` and `assignment_count:0`. `src/features/users/components/assignment-test-data.ts` already has `role_name:'Viewer'` and `org_name:null`. AC1 is mostly verify-only: confirm the snapshot matches org-admin-api main 1b0f03e, and extend `src/api/openapi-snapshot.test.ts` with the new fields. Types come through `role-schema.ts` (`RoleDefinition`) and `users/data/assignments.ts` (`Assignment`, `RoleHolder`), both generated, so no hand types are needed.

**Roles list**
- `roles-columns.tsx` has a stale comment "No Assignments column: the API has no assignment count (R1)". It must go. There is no assignment column yet.
- `role-name-cell.tsx` shows System, Default (`role.is_default`) and Org owner badges. The Org owner badge is derived from `app?.org_owner_role_id === role.id` via `useRoles()`; switch it to `role.is_org_owner`. Ticket wording is "Org owner role"; current text is "Org owner". Check existing tests don't match the old text.
- There is no separate role detail page. The role "detail" is `role-holders-sheet.tsx`, titled "Assignments of {name} ({key})". Put the count and markers there as well, or at least the count.
- `role-holders-sheet.tsx` columns are User, Scope, Expires, Status. The scope cell uses `scopeLabel(h.org_id)`, which prints "Organization <uuid>". No role column (the sheet is per-role).

**User role assignments** (`users/components/user-role-assignments.tsx`)
- The Role cell prints `a.role_key`; the Scope cell prints a raw `<code>{a.org_id}</code>`.
- The revoke `aria-label` and the notices use `role_key`. `RoleAssignmentRevokeDialog` probably names the target too; check it.
- `scopeLabel(orgId, orgName?)` in `users/data/assignments.ts` already has the shape for the fallback, but its type is `string | undefined`; the API returns `string | null`, so accept null (`orgName ?? ...`).
- `role_name` is non-null per the schema; `org_name` is nullable. `org_name` null with non-null `org_id` means the org is unknown → fall back to the id; null with null `org_id` means "App-wide".
- Both lists already come from a single list request, so no N+1 as long as nothing extra is added.

**409 mapping today**
- Shared helpers `firstReason`, `detailObjects`, `message`, `fallback`, `isUnknownOutcome`, `bodyFields` and `AppAlert`/`FormError` live in `features/apps/data/errors.ts`; `roles/data/errors.ts` and `users/data/errors.ts` import from there.
- OpenAPI 409 reason lists:
  - Delete role (~10870): `system_role`, `default_role`, `org_owner_role`, `super_admin_role_designated`, `role_has_assignments`, `changed_concurrently`.
  - Replace permissions (~11487): `default_role_admin_permission`, `org_owner_admin_permission`, `default_role_org_permission`, `role_has_org_permissions`, `wildcard_not_allowed`, `super_admin_must_keep_wildcard`, `role_has_assignments`, `changed_concurrently`. When an is_admin permission is added to a role with assignments, the API answers `code=role_has_assignments` instead of a reason.
  - Assignment create (~22579): `assignment_exists`, `changed_concurrently`.
  - Create role (~10723) and rename (~11032): only "name already exists" (and "app is disabled" for create), no reason list. Create keeps its current segment-error behaviour; rename keeps the generic "changed" copy (consider a name-exists reason if the API ever sends one).
  - Assignment batch (~11239): `changed_concurrently`.
  - Assignment revoke (~22727): `last_super_admin` (already handled by code).
- Gaps against the ACs:
  - `roleDeleteError` and `rolePermissionsError` still interpolate the server `message` via `serverText(error)`; AC4 forbids it. Both need a reason table; unknown or missing reason → "changed by someone else".
  - `roleRenameError` uses a fixed CHANGED text; fine for a 409 with no reason.
  - `assignRoleError` has a single 409 string for every reason; needs an `assignment_exists` / `changed_concurrently` split.
  - `revokeAssignmentError` branches only on `error.code === 'last_super_admin'`; add the `changed_concurrently` copy to the table.
  - `roleDefaultError` 409 (`PATCH /apps`) is PAN-034b's territory ("coordinate"). Don't touch it; reuse PAN-034b's (field, reason) approach if it has landed, and rebase first.
  - `statusChangeError` (users) falls back to `error.message` for non-409 errors. Out of scope; follow-up.
- Batch assignment (`assignment-batches`): check `role-assign-dialog` for a role-target path; it goes through `assignRoleError`.

**Tests/fixtures**
- Existing tests: `roles/data/errors.test.ts`, `roles-table.test.tsx`, `role-holders-sheet.test.tsx`, `role-delete-dialog.test.tsx`, `role-permissions-dialog.test.tsx`, `users/data/errors.test.ts`, `user-role-assignments.test.tsx`, `role-assign-dialog.test.tsx`, `role-assignment-revoke-dialog.test.tsx`, `users-detail-sheet.test.tsx`, `assignments.test.ts` (`scopeLabel`).
- In `roles/components/test-data.ts`, `CAL_OWNER_ID` is the Calechip owner role. Its fixture has no `is_org_owner:true`; add it (and a non-zero `assignment_count`). Otherwise marker tests pass only through the old `app.org_owner_role_id` path.
- The ROLES fixture `is_default` is set on CAL_MEMBER only.

## Recommendations
1. AC1: snapshot test asserting `assignment_count`, `is_org_owner`, `role_name`, `org_name` exist and are required (extend `openapi-snapshot.test.ts`). No code change if the snapshot already matches the API.
2. AC2: `assignment_count` column in `roles-columns.tsx` (header "Assignments", number cell, remove the stale comment). `RoleNameCell` badge uses `role.is_org_owner` with text "Org owner role"; keep the Default badge. Show the count in the holders sheet description or title, kept separate from the live `total` (the count is a snapshot). Keep the roles provider's `app` usage only where still needed.
3. AC3: `user-role-assignments.tsx` shows `a.role_name` with the key as secondary text (muted/mono, or `title`); scope cell `scopeLabel(a.org_id, a.org_name)` (accept null). Use the name in the revoke `aria-label`, notices and the revoke dialog. Holders sheet `scopeLabel(h.org_id, h.org_name)`, role name in notices. Fallbacks `role_name || role_key`, `org_name ?? 'Organization <id>'`. Helpers in `users/data/assignments.ts` with unit tests.
4. AC4: one reason→copy table per endpoint (delete, permissions, assignment create, revoke) next to existing code, using `firstReason`. A shared `CHANGED`-style fallback constant per errors file. Remove `serverText` from all 409 paths. Table-driven tests: every documented reason, no reason, unknown reason, asserting the text never contains the server `message`. For `role_has_assignments`, keep the `error.code` check as well as the reason.
5. Stay inside PAN-036's file set. Leave `roleDefaultError` alone unless PAN-034b has merged.

## Risks
- Merge conflict with PAN-034b (PR #39) in `roles/data/errors.ts` and `apps/data/errors.ts`. Rebase first.
- `assignment_count` is a snapshot: after assign or revoke, the roles list query must be invalidated. Check the assign/revoke mutations in `users/api/queries.ts` and `roles/api/queries.ts` invalidate `rolesKeys.all(app)`, or the count goes stale (R9).
- "Org owner" → "Org owner role" may break tests matching the old text.
- Making the badge depend on `is_org_owner` only: tests relying on `APPS[1].org_owner_role_id` need fixture updates.
- Name plus key in a narrow column may wrap. Use the `whitespace-normal` / `bdi` pattern; names are user-defined (255 chars) and render as text only (R6).

## Open questions
- Should the "Org owner role" marker also be on the holders-sheet title? Is the holders sheet the "role detail"?
- `org_id` set but `org_name` null (deleted org): "Organization <id>" (as today) or "Unknown organization (<id>)"?
- Do create-role and rename-role 409s now carry a `reason`? OpenAPI doesn't say; if not, those flows stay.
- `statusChangeError` falling back to `error.message` for the user PATCH: assumed out of scope (R7), follow-up.
