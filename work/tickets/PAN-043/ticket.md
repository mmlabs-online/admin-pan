# PAN-043: Revoke an organization invitation

| Field | Value |
|---|---|
| State | PLANNING |
| Priority | P2 |
| Areas | api, ui, security, a11y |
| Claimed by | claude@2026-12-06T06:08Z |
| Attempts | 0 |
| Created | 2026-11-30 |
| PR | — |

## Goal
Let staff revoke a pending invitation from the organization's Invitations tab.

## Spec reference
`docs/spec-v1.md` §5.3 (members per org).

## Depends on
PAN-018 (DONE); PAN-041; org-admin-api staff route `DELETE /api/v1/organizations/{org_id}/invitations/{invitation_id}` (on `main` f292148; 204, 404, 409 reason `invitation_accepted`). `/run` records the API ticket that delivered it.

## Acceptance criteria
- [ ] A Revoke action shows only on invitations that can still be revoked, gated by the permission the API declares for the route (R4).
- [ ] An explicit confirmation names the invited address and the organization; not optimistic (R9).
- [ ] 404 and 409 `invitation_accepted` get specific copy and refresh the list; 403 is handled.
- [ ] After success the invitations query is invalidated, a status message is announced, and focus moves to a stable target (R10).
- [ ] Tests: confirm/cancel, success, 403, 404, 409, hidden action.

## Notes / answers from owner
- 2026-11-30 (owner): added to the backlog (feature review of 2026-11-30; proposed priority accepted).
- Inviting or removing members as staff is not included: the API offers those only to org owners.
