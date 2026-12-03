# PAN-048b: Release log: delete a release

| Field | Value |
|---|---|
| State | MERGED |
| Priority | P2 |
| Areas | api, ui, security, a11y |
| Attempts | 1 |
| Created | 2026-12-02 |
| PR | https://github.com/mmlabs-online/admin-pan/pull/50 |
| Gate | none |
| Claimed by | |

## Goal
Slice 2 of PAN-048 (split by the planner, 2026-12-02, for PR size): let super admins delete a wrong release record from the release detail sheet.

## Spec reference
`docs/spec-v1.md` §5.9; §8 Q14. Owner's original ticket text: `work/tickets/PAN-048/ticket.md`.

## Depends on
PAN-048 (slice 1: route, list, live view, detail sheet). org-admin-api ADM-033 (MERGED): `DELETE /api/v1/releases/{release_id}` (`admin:*`).

## Acceptance criteria
- [ ] Delete is offered in the detail sheet only, gated on `admin:*` (R4); a 403 is handled inline.
- [ ] Delete asks for confirmation naming app, environment and version, says a retried CI write may recreate the record and that linked bug reports lose their release link; not optimistic (R9).
- [ ] After success the release list, live view, detail and bug-report queries are invalidated, the sheet closes and the result is announced (R10).
- [ ] 404 is treated as already deleted; other errors show fixed copy in the dialog.
- [ ] Tests: delete confirm, cancel (no request), 404, 403, 5xx, not optimistic, invalidation.

## Design
Carried forward from the "Split proposal" section of `work/tickets/PAN-048/plan.md`.

## Notes / answers from Ming
- Split from PAN-048 on 2026-12-02 by the planner; Ming may merge the two back if preferred.

## Handoff

### 2026-12-03 — claude — DONE
- Agent calls: 6, ~337k subagent tokens (frontend-developer×1 53k, security-architect×1 45k, planner×1 76k, implementer×1 77k, reviewer×1 56k, accessibility-auditor×1 30k; all on agent default models).
- Done: consult → plan (READY, no gate) → implement attempt 1 (d6b4292) → review PASS + a11y PASS (no blockers) → PR https://github.com/mmlabs-online/admin-pan/pull/50.
- In progress / next: Ming reviews and merges PR #50.
- Gotchas: Radix did not restore focus after Cancel inside the nested sheet (setTimeout workaround; a11y should-fix). Board updated on the session branch (cloud session can push only there).
