# PAN-051: Warn when deleting the release that is live now

| Field | Value |
|---|---|
| State | PLANNING |
| Priority | P3 |
| Size | S |
| Areas | ui, ux, a11y |
| Gate | none |
| Depends on | PAN-048b |
| Needs Ming | — |
| Attempts | 0 |
| Created | 2026-12-06 |
| Claimed by | claude@2026-12-06T06:08Z |
| PR | — |

## Goal
Before a super admin deletes a release record, the confirmation says clearly when that release is the one currently shown as live for its app and environment, so the "Live now" view does not change by surprise.

## Scope reference
`docs/spec-v1.md` §5.9 (release log); follow-up of PAN-048b (planner follow-up 1, security-architect open question 3).

## Scope
- The delete confirmation (`release-delete-dialog.tsx`) shows an extra warning when the target release is the live release for its app and environment.
- "Live" is decided from data the screen already has (the live view query for that app/environment, or a field on the release detail if the API provides one); no new API call pattern that bypasses `src/api/`.

## Out of scope
- Blocking the delete of a live release (the API allows it).
- Any API change.

## Acceptance criteria
- [ ] When the release being deleted is the live release for its app and environment, the dialog shows a warning (text, not colour only) that "Live now" will then show the previous release for that app/environment, or none.
- [ ] When it is not live, or the live state is unknown (live query loading or failed), no live warning is shown and the delete still works as today.
- [ ] The warning is part of the dialog description so screen readers read it with the dialog (R10).
- [ ] After deleting a live release, the live view is refreshed (already invalidated by PAN-048b; covered by a test).
- [ ] Tests: live target shows the warning; non-live target does not; unknown live state does not.

## Technical notes
- Files: `src/features/releases/components/release-delete-dialog.tsx` and its test; possibly `release-detail-sheet.tsx` / `api/queries.ts` to pass the live flag.
- Open question for the plan: does the release detail or list response already tell whether a release is live (check `src/api/schema.d.ts`), or must the UI compare with the live query?

## Test plan
- Component tests in `release-delete-dialog.test.tsx`.
- Manual: delete a test release that is live on staging data and check the warning and the live view.

## Notes / answers from Ming

## Handoff
