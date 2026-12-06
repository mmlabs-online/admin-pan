# PAN-040: Filter users by app and role

| Field | Value |
|---|---|
| State | PLANNING |
| Priority | P2 |
| Areas | api, ui, a11y |
| Claimed by | claude@2026-12-06T06:08Z |
| Attempts | 0 |
| Created | 2026-11-30 |
| PR | — |

## Goal
Add "has a role in app X" and "has role R" filters to `/users`, sent to the API, so staff can find everyone with a given access.

## Spec reference
`docs/spec-v1.md` §5.2.1 (Filter); §8 Q11.

## Depends on
PAN-013 (DONE); PAN-041, PAN-042 (filters go in the search body); org-admin-api USR-35 (MERGED, main f292148): `app` and `role_id` on `GET /users` and `POST /users/search`; 422 reasons `unknown_app`, `unknown_role`, `role_not_in_app`.

## Acceptance criteria
- [ ] An app filter and, once an app is chosen, a role filter (options from `GET /apps/{key}/role-definitions`) are sent to the API; the table shows only what the API returns.
- [ ] Filters combine with email search and status; app and role live in the route's URL search params (zod-validated, malformed values fall back to defaults); changing a filter resets to the first page.
- [ ] Clearing the app filter also clears the role filter.
- [ ] 422 reasons are shown on the filter concerned and a 403 is shown, not swallowed.
- [ ] Controls are labelled and keyboard reachable; the result count is announced (R10).
- [ ] Tests: request body per control, URL round-trip, page reset, empty, error, 403; the e2e fake API accepts the new fields.

## Notes / answers from owner
- 2026-11-30 (owner): added to the backlog (feature review of 2026-11-30; proposed priority accepted).
- Replaces the unmerged "PAN-034" of commit 71d879a. Priority raised from P3 to P2.
