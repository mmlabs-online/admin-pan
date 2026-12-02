# PAN-042: Users list searches with POST /users/search (no email in the URL)

| Field | Value |
|---|---|
| State | MERGED |
| Priority | P2 |
| Areas | api, ui, security |
| Attempts | 1 |
| Created | 2026-11-30 |
| PR | https://github.com/mmlabs-online/admin-pan/pull/42 |

## Goal
The Users list search still sends the email in the query string of `GET /users`. Move it to `POST /users/search` with `email_match: "contains"`.

## Spec reference
`docs/spec-v1.md` §5.2; rule R5.

## Depends on
PAN-035 (DONE); PAN-041; org-admin-api USR-28 (MERGED).

## Acceptance criteria
- [ ] The list calls `POST /api/v1/users/search` with email, `email_match`, status, limit and offset in the body; no request URL contains an email.
- [ ] Search, status filter, paging and all list states behave as before.
- [ ] 422 (including `email_required`), 403 and network errors are shown.
- [ ] The e2e role-assignments test that names `/users?email=` is updated and the fake API supports `POST /users/search`; a test asserts no email appears in any request URL.

## Notes / answers from owner
- 2026-11-30 (owner): added to the backlog (feature review of 2026-11-30; proposed priority accepted).
- Follow-up of PAN-035 (review and security review).
