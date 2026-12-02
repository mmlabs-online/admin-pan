# PAN-048: Release log: live view, list, detail and delete

| Field | Value |
|---|---|
| State | IN_PROGRESS |
| Priority | P2 |
| Areas | api, ui, ux, auth, security, a11y |
| Attempts | 0 |
| Created | 2026-11-30 |
| PR | — |
| Gate | none |
| Claimed by | claude@2026-12-02T10:18Z |

## Goal
Show super admins what is live and what was released for every app and environment.

## Spec reference
`docs/spec-v1.md` §5.9; §8 Q14, Q15.

## Depends on
PAN-041; PAN-046 (target of the bug-report link); org-admin-api ADM-033, ADM-034, ADM-036, ADM-038 (MERGED): `GET /api/v1/releases`, `/releases/live`, `GET/DELETE /releases/{id}` (`admin:*`).

## Acceptance criteria
- [ ] The Releases route and nav item need `admin:*` (R4); a 403 is handled.
- [ ] Live view: the live release per app and environment, as the API returns it.
- [ ] List: server-paginated; filters app, environment, status and date range; sort by created or deployed time; state in URL search params.
- [ ] Detail: version, commit, images, changes, deploy run, migrations (null shown as unknown) and counts of linked bug reports. Titles render as plain text; URLs become links only after an https scheme check (R6).
- [ ] The bug-report counts link to the Bug reports list filtered by that release (Q15).
- [ ] Delete asks for confirmation naming app, environment and version, and says a retried CI write may recreate the record; not optimistic; queries are invalidated after success (R9).
- [ ] Tests: states (loading, empty, error, 403), filters, sort, live view, detail with empty fields, link, delete confirm, cancel and 404.

## Notes / answers from owner
- 2026-11-30 (owner): create this ticket, P2, after PAN-041.
- The screen stays empty until app and deployment workflows report releases; admin-pan's own `release.yml` does not yet.
- 2026-12-02 (orchestrator): the planner split this ticket for PR size. This ticket now covers slice 1 (read side: AC1–AC5 and the non-delete AC7 tests). Delete (AC6) moved to PAN-048b.

## Handoff
