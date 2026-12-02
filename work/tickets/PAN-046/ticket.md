# PAN-046: Bug reports: list, detail, mark done, reopen and note

| Field | Value |
|---|---|
| State | MERGED |
| Priority | P2 |
| Areas | api, ui, ux, auth, security, a11y |
| Attempts | 0 |
| Created | 2026-11-30 |
| PR | https://github.com/mmlabs-online/admin-pan/pull/45 |

## Goal
Let staff triage the bug reports end users send from mmlabs apps: find them, read one, mark it done or reopen it, and keep a staff-only note.

## Spec reference
`docs/spec-v1.md` §5.8.

## Depends on
PAN-041; org-admin-api ADM-029, ADM-038 (MERGED): `GET /api/v1/bug-reports`, `GET/PATCH /api/v1/bug-reports/{id}` (`admin:bug-reports:read` / `:write`).

## Acceptance criteria
- [ ] A Bug reports route and nav item need `admin:bug-reports:read`; done, reopen and note need `admin:bug-reports:write` (R4); a 403 is handled.
- [ ] List: newest first, server-paginated; filters app, status, date range and release (`release_id`) in URL search params; shows app, preview, reporter, status, app version and linked release. No email in any URL (R5).
- [ ] Detail shows every field of the API read; text from apps and users renders as plain text, and `page_url` becomes a link only after an http(s) scheme check (R6).
- [ ] `reported`, `inferred` (labelled as a guess) and `none` are distinguished, including a linked release that was deleted (`release: null`).
- [ ] Done and reopen ask for confirmation naming the report; not optimistic; `If-Match` is sent and a 412 keeps the typed note and offers a reload (R9).
- [ ] After a change the list and detail queries are invalidated and the result is announced (R10).
- [ ] Tests: list states (loading, empty, error, 403), filters, done, reopen, note edit and clear, 412, 404, read-only user.

## Notes / answers from owner
- 2026-11-30 (owner): create this ticket, P2, after PAN-041.
- Images are PAN-047. Delete, video, notifications and a dashboard tile are out of v1.
- 2026-11-30 (owner, access): super admin and the admins of each app. Super admin works today through `admin:*`. Per-app admins need org-admin-api support first (spec §5.8, Q16): not part of this ticket.
- 2026-12-02 (orchestrator): the planner split this ticket for PR size. This ticket now covers slice 1 (read side: AC1 read, AC2, AC3, AC4 and their AC7 tests). Done, reopen, note, If-Match/412 and announcements (AC1 write, AC5, AC6) moved to PAN-046b.
