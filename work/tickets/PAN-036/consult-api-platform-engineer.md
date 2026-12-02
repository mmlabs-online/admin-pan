# PAN-036 consult: api-platform-engineer (read-only)

## Findings

**AC1 is already met (confirm only).** The generated `src/api/schema.d.ts` has `RoleDefinitionRead.assignment_count: number` (line 3533) and `is_org_owner: boolean` (line 3553); `is_default` is still there. `role_name: string` and `org_name: string | null` are in the assignment read schemas at 1940/1952 and 3616/3628, plus `role_name` at 2910. Role-holder schemas carry the same fields, since the API builds them from `_assignment_read`. Only a grep-level check is needed that the snapshot (419735f) matches 9c369b6 for these schemas; 9c369b6 was not diffed against 419735f.

**API 409s on role writes.** Source: `org-admin-api/app/modules/rbac/service.py`. Role-level 409s are `code=conflict` with `details=[{"reason": ...}]` and no `field`, so a lookup keyed by field would miss them. `reason` is always `details[0]`.

`DELETE /apps/{key}/roles/{id}` (`ROLE_DELETE_CONFLICT_REASONS`):
- `system_role`: system roles can't be deleted.
- `default_role`: the app's default role.
- `org_owner_role`: the app's org owner role.
- `super_admin_role_designated`: also has `field: "role_id"`. Clear the super-admin designation first.
- `role_has_assignments`: the role still has assignments, expired and org-scoped included. What `assignment_count > 0` predicts.
- `changed_concurrently`: an IntegrityError race, e.g. a grant landing during the delete.

`PUT /apps/{key}/roles/{id}/permissions` (`ROLE_PERMISSIONS_CONFLICT_REASONS`):
- `default_role_admin_permission`: the default role can't hold admin permissions.
- `org_owner_admin_permission`: same for the org owner role.
- `default_role_org_permission`: the default role of an org-mode-required app can't hold org-scoped permissions.
- `role_has_org_permissions` (`field: permission_keys`): the super-admin role can't hold org-scoped permissions.
- `wildcard_not_allowed` (`field: permission_keys`): the super-admin role can't hold the `<app>:*` wildcard.
- `super_admin_must_keep_wildcard`: `admin:super-admin` must keep `admin:*`.
- `role_has_assignments` (`field: permission_keys`): adding an admin-only permission to a role that has assignments; raised through `_role_has_assignments("permission_keys")`, so code and reason are both `role_has_assignments`.
- `changed_concurrently` is listed in the constant, but no raise site was found in `replace_permissions`.
- A stale If-Match gives 412 (`precondition_failed`), not 409.

`POST /users/{id}/role-assignments` (`_ASSIGN_409`; single grant):
- `assignment_exists`: an active duplicate in this scope, or a racing insert.
- `changed_concurrently`: only on an expired-row renewal that hits an IntegrityError, or an unreachable guard.
- The batch endpoint `POST …/roles/{id}/assignments` returns `changed_concurrently` as a request-level 409 when the 5 s app-lock wait times out. Per-user errors sit in the 200 body's `results[].error` as `{code, message}`, with no reason and no 409 status.
- Single grants also return 403 for `self_assignment_forbidden` and `admin_wildcard_required`, and 422 for unknown_role, org_id_not_allowed, unknown_org, expiry_not_allowed, expires_in_past and recipient_not_staff_super_admin. Not 409s.

`DELETE /users/{id}/role-assignments/{aid}`:
- `code=last_super_admin` (409, no reason). A `ConflictError` subclass, so `code` is the discriminator.
- "Assignment was changed concurrently" has no `details` at all: the "no reason" case.

**409s with no reason (keep the "changed by someone else" text):**
- Role create, "Role key is already taken": `conflict`, no details.
- Role rename: the API docs say "Role name already exists", but the code only raises "Role was changed concurrently" on IntegrityError, with no reason.
- Revoke's concurrent change.
- Special case: `rolePermissionsError` also accepts `error.code === 'role_has_assignments'` (legacy form from the permission-PATCH path). Harmless to keep.

**Existing mapping in src/:**
- Shared helpers `firstReason`, `detailObjects` and `bodyFields` live in `src/features/apps/data/errors.ts`. PAN-034b added `firstField` (not exported) and the lookup tables `CONFLICT_BY_FIELD` and `UNPROCESSABLE_BY_FIELD`, keyed `${field}/${reason}`. `joinRequestDecisionError` keys 409 on the reason alone, with fixed copy and a generic fallback.
- `src/features/roles/data/errors.ts`:
  - `roleDeleteError` maps every 409 to one generic sentence and appends the server message (`serverText`). Breaks AC4 ("nothing falls back to the server message").
  - `rolePermissionsError` maps only `role_has_assignments`; every other 409 shows "refused…: <server text>".
  - `roleRenameError` and `roleCreateError` show fixed copy on 409, already fine. `roleCreateError` calls any 409 "key already exists", right today since there is no reason.
  - `roleDefaultError` handles the app PATCH.
- `src/features/users/data/errors.ts`: `assignRoleError` returns one generic 409 text and ignores the reason. `revokeAssignmentError` checks only `code === 'last_super_admin'`.

## Recommendations
1. **AC1:** no code change; record that the types are present. Rely on the generated types (R2).
2. **AC4, delete:** replace the `roleDeleteError` 409 branch with a `Record<reason, copy>` for the six reasons. Unknown or missing reason → generic "changed by someone else" copy, no `serverText`. Suggested copy:
   - `system_role`: system roles can't be deleted.
   - `default_role`: clear it as the app default first.
   - `org_owner_role`: clear it as the org owner role first.
   - `super_admin_role_designated`: clear the designation first.
   - `role_has_assignments`: revoke its assignments first (quote `assignment_count` if the UI has it).
   - `changed_concurrently`: it changed at the same time, reload.
3. **AC4, permissions:** a table for the seven permission-PUT reasons plus `changed_concurrently`. Drop the "refused: server text" fallback. Keep the existing 422 mapping. Consider handling 412 if not handled yet.
4. **AC4, assignments:** `assignRoleError` maps `assignment_exists` ("already holds this role in this scope; the list was refreshed") and `changed_concurrently`. `revokeAssignmentError` keeps `last_super_admin`; other 409s → generic copy.
5. **Reason source:** key the 409 tables on the reason alone via `firstReason`. Role-level reasons have no `field`. Reason names don't collide across endpoints, so one table per endpoint. Export `firstField` only if a field-keyed table is needed.
6. **Tests:** table-driven per endpoint: every reason above, an unknown reason, no details, malformed `details`. Assert the server `message` never appears in the output (AC4/AC5).
7. **AC2:** delete-dialog copy can use `assignment_count` as a pre-check hint. Show the count and the "Org owner role" marker next to the default marker. Do not disable Delete on the count alone; it is a snapshot (R4: the API decides).
8. **AC3:** `role_name` and `org_name` come in the same read payloads; no extra requests. Fallback `role_name ?? role_key`, `org_name ?? org_id`. Types make `role_name` non-null and `org_name` nullable, so the `role_name` fallback is defensive; test with a cast.

## Risks
- The API's docs lag the code (rename "Role name already exists" has no reason). Don't invent a rename reason.
- Reasons are free strings, not an enum; new ones can appear. The unknown-reason fallback must be safe, generic and tested.
- `assignment_count` is a snapshot; the delete reasons can still occur. Handle every 409.
- The old code-based `role_has_assignments` check in `rolePermissionsError` and `permissionAdminError` sits in different code. Don't regress the permission-PATCH path (`permissionAdminError` in the apps feature), out of scope.
- Overlap with PAN-034b (PR #39) in `apps/data/errors.ts`: exporting or changing helpers there risks rebase conflicts. Keep the role tables inside `roles/data/errors.ts`.
- The batch-assign path reports per-user errors in the 200 body with no reason, outside "409 reason" mapping. Follow-up if a UI uses it (not verified).

## Open questions
1. Is the batch assign endpoint (`POST …/roles/{id}/assignments`) used by any screen today? If so, map its request-level `changed_concurrently` 409 here?
2. Should the delete dialog block on the `assignment_count` pre-check, or only show a hint? Recommend the hint.
3. Permission-PUT `changed_concurrently` has no raise site. Test it anyway as part of the table? Suggest yes.
4. Does the snapshot include main 9c369b6, or only 419735f? Worth one check by the implementer.
