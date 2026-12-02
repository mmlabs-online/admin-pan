# PAN-036: Use the API's new role fields (assignment_count, is_org_owner, role_name, org_name) and 409 reasons

| Field | Value |
|---|---|
| State | MERGED |
| Priority | P2 |
| Areas | api, ui |
| Attempts | 1 |
| Created | 2026-11-29 |
| PR | https://github.com/mmlabs-online/admin-pan/pull/44 |

## Goal
Show what org-admin-api now returns instead of raw ids or guesses: role definitions carry `assignment_count` and `is_org_owner`; role assignments carry `role_name` and `org_name`; 409 conflicts on role writes carry `details[].reason`, which the UI maps to specific copy.

## Spec reference
`docs/spec-v1.md` §5.4 (roles and role assignments).

## Depends on
PAN-015b, PAN-015c (DONE); org-admin-api USR-26 (assignment count, org-owner flag, stable 409 reasons) and USR-27 (role and org names on assignments), both MERGED (main 1b0f03e). Coordinate with PAN-034b (PR #39), which already maps `PATCH /apps/{key}` refusals by (field, reason).

## Acceptance criteria
- [ ] OpenAPI fragments refreshed for `RoleDefinitionRead` and the role-assignment read schemas (R2); no hand-written types.
- [ ] Roles list / role detail show `assignment_count` and an "Org owner role" marker from `is_org_owner` (and keep the existing default-role marker).
- [ ] User role assignments and role holders show the role name and the org name (falling back to the key / id only when a name is null); no extra per-row requests (no N+1).
- [ ] Every 409 on role definition and role assignment writes maps `details[].reason` to specific copy; a 409 without a reason keeps the "changed by someone else" text; nothing falls back to the server `message`.
- [ ] Tests for the new columns/markers, the name fallbacks, and the 409 reason mapping table.

## Notes / answers from owner
- 2026-11-29 (owner): the API now has `assignment_count`, `is_org_owner`, `role_name`, `org_name`, and `details[].reason` in 409 errors.
- Overlaps PAN-034's follow-up "refresh `RoleDefinitionRead` and add Roles page badges" — this ticket covers it.
