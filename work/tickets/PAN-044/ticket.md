# PAN-044: Prevent lost updates with If-Match on organizations, entitlements and role permissions

| Field | Value |
|---|---|
| State | BACKLOG |
| Priority | P2 |
| Areas | api, ui, security |
| Attempts | 0 |
| Created | 2026-11-30 |
| PR | — |

## Goal
Two staff editing the same organization, entitlement or role permission set can silently overwrite each other. Send `If-Match` and handle 412.

## Spec reference
`docs/spec-v1.md` §2 (safe by default), §5.3, §5.4, §5.6. The spec has no explicit concurrency rule; owner put this in scope on 2026-11-30.

## Depends on
PAN-014, PAN-015b, PAN-019 (DONE); PAN-041; org-admin-api ADM-024 and USR-24 (MERGED). CORS already allows `If-Match` and exposes `ETag`. `If-Match` is optional in the API, so an absent header keeps today's behaviour.

## Acceptance criteria
- [ ] Edits of organizations, entitlements and role permissions send `If-Match` with the version the form was opened on.
- [ ] A 412 `precondition_failed` writes nothing, keeps the user's input, explains that someone else changed the item, and offers to reload the current values; it never retries automatically.
- [ ] The existing role-permissions diff and confirm step works on the reloaded values.
- [ ] Status and enable/disable actions that use the same PATCH routes are covered or explicitly excluded in the plan.
- [ ] Tests: header sent, 412 flow, reload then save, success, 403.

## Notes / answers from owner
- 2026-11-30 (owner): added to the backlog (feature review of 2026-11-30; proposed priority accepted).
