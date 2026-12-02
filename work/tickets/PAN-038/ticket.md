# PAN-038: Access column on the Users list

| Field | Value |
|---|---|
| State | MERGED |
| Priority | P2 |
| Areas | api, ui, a11y |
| Attempts | 1 |
| Created | 2026-11-30 |
| PR | https://github.com/mmlabs-online/admin-pan/pull/43 |

## Goal
Show each user's current access (active role assignments per app, with role keys and scope) in a read-only column on `/users`, loaded with the list page itself, never one request per row.

## Spec reference
`docs/spec-v1.md` §5.2.1; §8 Q8.

## Depends on
PAN-013, PAN-015c (DONE); PAN-041 (contract refresh), PAN-042 (list moves to `POST /users/search`); org-admin-api USR-34 (MERGED, main f292148): `include: ["access"]` on `GET /users` and `POST /users/search` gives `access: [{app, app_status, roles: [{assignment_id, role_id, role_key, org_id|null, expires_at|null}]}]` (at most 20 roles per user) and `access_truncated`.

## Acceptance criteria
- [ ] `/users` loads its page with `include: ["access"]` and renders an **Access** column: per app, the role keys and scope (app-wide, or "N orgs"); users without roles show "No roles".
- [ ] One request per list page; the column never calls `GET /users/{id}/role-assignments` per row (asserted in tests by counting requests).
- [ ] Long lists show a few chips plus "+N more", and `access_truncated` is shown; both open the user's detail sheet (Role assignments tab).
- [ ] Values are shown as the API returns them (no client-side permission computation); a 403 is handled (R4).
- [ ] Meaning is not conveyed by colour alone; "+N more" is a labelled button reachable by keyboard (R10).
- [ ] After a role assign or revoke, the list query is invalidated so the column refreshes.
- [ ] Tests: rendering, no roles, truncation, loading, empty, error, 403; the e2e fake API returns the new fields.

## Notes / answers from owner
- 2026-11-30 (owner): added to the backlog (feature review of 2026-11-30; proposed priority accepted).
- Replaces the unmerged "PAN-032" of commit 71d879a (branch `claude/ecstatic-hawking-ry7zt6`); that ID is now another ticket.
