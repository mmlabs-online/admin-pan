# PAN-046b: Bug reports: mark done, reopen and resolution note (If-Match)

| Field | Value |
|---|---|
| State | MERGED |
| Priority | P2 |
| Areas | api, ui, ux, auth, security, a11y |
| Attempts | 2 |
| Created | 2026-12-02 |
| PR | https://github.com/mmlabs-online/admin-pan/pull/46 |

## Goal
Slice 2 of PAN-046 (split by the planner, 2026-12-02, for PR size): let staff mark a bug report done, reopen it and keep a staff-only resolution note, with `If-Match` sent and 412 handled.

## Spec reference
`docs/spec-v1.md` §5.8 ("Actions"). Owner's original ticket text: `work/tickets/PAN-046/ticket.md`.

## Depends on
PAN-046 (slice 1: list, detail sheet, route, registry). org-admin-api ADM-029 (MERGED): `PATCH /api/v1/bug-reports/{id}` (`admin:bug-reports:write`).

## Acceptance criteria
- [ ] Done, reopen and note need `admin:bug-reports:write` (R4); without it the controls are disabled with a reason; a 403 is handled inline.
- [ ] Done and reopen ask for confirmation naming the report; not optimistic; `If-Match` is sent and a 412 keeps the typed note and offers a reload (R9). With no ETag no PATCH is sent (fail closed).
- [ ] After a change the list and detail queries are invalidated and the result is announced (R10).
- [ ] Note: edit and clear (`resolution_note: null`); 1–5000 characters, no control characters except newline, return and tab.
- [ ] Tests: done, reopen, note edit and clear, 412, PATCH 404, 403, read-only user, missing ETag → no request.

## Design
Carried forward from the "Split proposal" section of `work/tickets/PAN-046/plan.md` (ETag helper in `src/api/`, mutation hook, registry actions, dialogs, note editor, announcements, ADR 0009).

## Notes / answers from owner
- Split from PAN-046 on 2026-12-02 by the planner; owner may merge the two back if preferred.
