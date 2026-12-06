Status: READY

# Plan — PAN-051: Warn when deleting the release that is live now

## Scope summary
From ticket.md (scope ref `docs/spec-v1.md` §5.9, follow-up of PAN-048b):
- "The delete confirmation (`release-delete-dialog.tsx`) shows an extra warning when the target release is the live release for its app and environment."
- "'Live' is decided from data the screen already has (the live view query for that app/environment, or a field on the release detail if the API provides one); no new API call pattern that bypasses `src/api/`."
- Out of scope: "Blocking the delete of a live release (the API allows it). Any API change."

Open question answered: `ReleaseSummary` / `StaffReleaseDetail` in `src/api/schema.d.ts` (lines 3425-3472, 3777+) have no `is_live` field. The UI must compare against the live query (`GET /api/v1/releases/live`, already wrapped by `releasesLiveQueryOptions`).

## Acceptance criteria → verification
| # | Criterion | How the reviewer verifies it |
|---|---|---|
| 1 | Live target: the dialog shows a text warning that "Live now" will then show the previous release for that app/environment, or none | Test `release-delete-dialog.test.tsx › live target shows the warning in the dialog` |
| 2 | Not live, or live state unknown (loading or failed): no warning, delete works as today | Tests `› non-live target shows no live warning`, `› live query failed (500) shows no warning and delete still works`, `› live query still loading shows no warning` (held response) |
| 3 | Warning is part of the dialog description (screen readers, R10) | Test asserts the warning text is inside the element referenced by the alertdialog's `aria-describedby` (or inside the `desc` node of ConfirmDialog); the text is plain text, not colour only |
| 4 | After deleting a live release the live view is refreshed | Test `› deleting a live release refetches /releases/live` (a second GET to `/api/v1/releases/live` after DELETE); the existing invalidation test (line 159) stays green |
| 5 | Tests for live, non-live, unknown | The tests above |

## Ming verification after merge
Manual on staging data: delete a test release that is live, check the warning and that "Live now" updates (ticket Test plan). Otherwise None.

## Files to create / modify
| File | Change | Required because | High path? |
|---|---|---|---|
| `src/features/releases/components/release-delete-dialog.tsx` | Add `useQuery(releasesLiveQueryOptions(toReleasesLiveParams({ app: target.app_key, environment: target.environment }), api))`; `isLive = q.isSuccess && q.data.items.some(r => r.id === target.id)`; when true render an extra `<p>` inside `desc` | Core change | No |
| `src/features/releases/components/release-delete-dialog.test.tsx` | Add live / non-live / unknown / refetch tests; extend `server()` helper so `GET /api/v1/releases/live` returns a configurable page (default: empty page) | Tests | No |
| `src/features/releases/components/release-detail-sheet.tsx` | None expected (dialog fetches the live state itself, so no prop plumbing) | n/a | No |

No `src/api/` change: the query option already exists in `src/features/releases/api/queries.ts`.

## Data model / migration
None

## API contract
None. Reuses the existing `GET /api/v1/releases/live` (limit/offset/app/environment) through `releasesLiveQueryOptions` and `src/api` (R1, R2).

## Tests to write
| Test (file › name) | Covers |
|---|---|
| release-delete-dialog.test.tsx › live target shows the warning in the dialog description | AC 1, 3 |
| › non-live target shows no live warning | AC 2 (live page holds a different id, or is empty) |
| › live query failed shows no warning and delete still sends one DELETE | AC 2 |
| › live query loading shows no warning, then the warning appears when it resolves | AC 2, no blocking of the dialog |
| › deleting a live release refetches /releases/live | AC 4 |
| Existing tests | Must keep passing; default fake live response is an empty page so the existing `fakeApi` handler (which returns `detail()` for every non-DELETE) does not break. Note `server()` currently returns `detail()` for the live URL: parse as a Page would give `items` undefined, so handle by routing the live URL explicitly in `server()` |

## Approach
1. In the dialog, build live params with `toReleasesLiveParams({ app, environment })` (this validates the app key via `APP_KEY_PATTERN` and keeps `limit: 100`). If the `environment` string does not satisfy the `ReleasesSearch` type, narrow it with the schema's `ReleaseEnvironment` type rather than a hand-written copy.
2. Compute `isLive` only when `q.isSuccess`; any other state means no warning and no extra UI (no spinner; the dialog is never blocked on it).
3. Copy (plain text, appended in the same description block): "This is the live release for this app and environment. After the delete, Live now shows the previous release, or none." Use a sentence in the `<p>`/sibling `<p>` inside `desc` so ConfirmDialog's description wires it to `aria-describedby`. Verify in `src/components/confirm-dialog.tsx` that `desc` renders inside `AlertDialogDescription` (a `<p>` inside a `<p>` is invalid; if `desc` is wrapped in a `<p>`/description element, use `<span className='block'>` or a fragment as the existing code requires).
4. Mutation and invalidation unchanged (lives already invalidated); the mounted live query refetches on success, which the new test asserts.
5. Rules: R9 unchanged (not optimistic, names target); R10 warning is text and part of the description; R6 text only, version rendered through `toPlainLabel` if shown.

## Specialist input used
None (fast lane).

## Assumptions
- The live view lists one release per app and environment, so filtering by app and environment and matching by `id` is sufficient; `limit: 100` is the existing live query size.
- The dialog's own live query (keyed by app and environment) is separate from the live-screen's query unless the filters match; the extra GET on dialog open is acceptable and goes through `src/api/`.
- Hotspots: `release-delete-dialog.tsx` and its test are touched by no other open ticket known to me; the batch file was not checked for overlap.
- Exact warning copy is the implementer's choice within criterion 1; UI language per ADR 0008 (English).

## Blocking questions
None

## Split proposal
None
