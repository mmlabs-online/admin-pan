# PAN-039: Bulk assign a role to selected users

| Field | Value |
|---|---|
| State | PLANNING |
| Priority | P2 |
| Areas | api, ui, ux, auth, security, a11y |
| Claimed by | claude@2026-12-06T06:08Z |
| Attempts | 0 |
| Created | 2026-11-30 |
| PR | — |

## Goal
Let staff select users on the current `/users` page and assign one role (app, role, scope, expiry) to all of them in one bulk API call, after a confirmation naming every target, and show the result per account.

## Spec reference
`docs/spec-v1.md` §5.2.2; §8 Q9, Q10, Q12.

## Depends on
PAN-013, PAN-015c (DONE); PAN-041; PAN-038 (staff verify results in the Access column); org-admin-api USR-36 (MERGED, main f292148): `POST /api/v1/apps/{key}/roles/{role_id}/assignment-batches` `{user_ids[1..100], org_id?, expires_at?}` → 200 `{batch_id, results: [{user_id, status: created|unchanged|failed, assignment_id, expires_at, error}]}` (`admin:roles:assign`; super admin also required for a role holding an `is_admin` permission).

## Acceptance criteria
- [ ] Labelled row checkboxes and "select all on this page"; selection is limited to the current page and clears on page, filter or search change. The bulk bar ("N selected · Assign role…") appears only with `admin:roles:assign` (R4).
- [ ] The dialog reuses the PAN-015c flow (app → role → scope by org mode → optional expiry); `admin` app roles are not offered (Q10); the API's refusal of a super-admin-only role is handled.
- [ ] Confirmation (R9) names role key, app, scope, expiry, the account count and every target email (scrollable); disabled users are flagged; nothing is optimistic.
- [ ] Exactly one bulk request per run (at most 100 users); the dialog cannot be submitted twice while it runs.
- [ ] Result view lists each account as assigned / unchanged / failed with the API's reason, is announced and receives focus; failed accounts stay selected. An `unchanged` account does not get the new expiry, and the copy says so.
- [ ] Request-level errors (403, 404, 409 `changed_concurrently`, 413, 422 reasons) are shown as "nothing was assigned"; after a 200 the users list, role assignments, role holders and the caller's permissions are invalidated.
- [ ] Tests: selection and clearing, permission-hidden bar, confirm/cancel, request payload, mixed results, request-level errors, 403, keyboard flow.

## Notes / answers from owner
- 2026-11-30 (owner): added to the backlog (feature review of 2026-11-30; proposed priority accepted).
- Replaces the unmerged "PAN-033" of commit 71d879a. Bulk revoke stays out (Q12).
