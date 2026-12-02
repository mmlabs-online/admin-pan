# PAN-035: User picker searches with POST /users/search (exact email), no email in the URL

| Field | Value |
|---|---|
| State | MERGED |
| Priority | P1 |
| Areas | api, ui, security |
| Attempts | 0 |
| Created | 2026-11-29 |
| PR | https://github.com/mmlabs-online/admin-pan/pull/40 |

## Goal
The role-assignment user picker (PAN-015c) finds a user with `POST /api/v1/users/search` and `email_match: "exact"` instead of `GET /api/v1/users?email=` (case-insensitive substring), so the email never travels in a URL or access log (R5) and staff pick exactly the account they typed.

## Spec reference
`docs/spec-v1.md` §5.2 (Users), §5.4 (role assignments); rule R5.

## Depends on
PAN-015c (DONE); org-admin-api USR-28 (exact email lookup, MERGED) — `POST /users/search` body: the `GET /users` filters plus `email_match` (`exact` | `contains`, default `contains`; requires `email`, else 422 `email_match`/`email_required`) (org-admin-api `app/modules/users/schemas.py`, main 1b0f03e).

## Acceptance criteria
- [x] `userPickerQueryOptions` (`src/features/users/api/queries.ts`) calls `POST /api/v1/users/search` with `{ email, email_match: "exact", limit, offset }`; no request from the picker puts the email in a URL or query string.
- [x] The picker still never auto-picks a result; it shows the single exact match, or a clear "No account with this email" empty state.
- [x] The query key does not contain the email in a form that ends up in URLs or logs (R5); cached results are cleared as today on auth change.
- [x] Types come from a refreshed OpenAPI fragment for `POST /users/search` (R2); 422 on the body is shown with fixed copy.
- [x] Tests: request method, path and body sent; exact-match and no-match states; 422 mapping.

## Notes / answers from owner
- 2026-11-29 (owner): PAN-015c should switch to `POST /users/search` with `email_match: "exact"`.
- Other `GET /users?email=` callers (Users list search) are out of scope here; record a follow-up if they should move too.
