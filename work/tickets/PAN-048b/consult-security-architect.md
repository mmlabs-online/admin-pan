PAN-048b security consult: deleting a release from the detail sheet

The design carried forward in the "Split proposal" of `/home/user/admin-pan/work/tickets/PAN-048/plan.md` (lines 331-361) is sound. Before planning, three things need changing:
- **AC4 vs plan:** errors other than 403/404 must show fixed copy, not the API's message.
- **Close order on success/404:** close the sheet before removing the detail query, or the sheet briefly shows "no longer exists".
- **Snapshot at open:** take the release id and its labels when the dialog opens, not from the live detail query.

If-Match/ETag does not apply: the release endpoints are not versioned.

## Findings

1. **No If-Match.** In `/home/user/admin-pan/src/api/schema.d.ts`:
   - `GET /api/v1/releases/{release_id}` (lines 11285-11352) has no `ETag` header.
   - `DELETE` (lines 11353+) takes no header parameters and returns 204 with no body. Its responses are 401, 403 ("Missing permission"), 404 ("Unknown release") and 422.
   - ADR 0009 only covers resources the API versions by `updated_at` with an ETag, so it does not apply here. Sending any `If-Match` (especially `*`) would be wrong. The plan's "No If-Match, because the API has no ETag for releases" is correct.
2. **What the API says about delete.** Description: "Delete a wrong record (audited, ids only). A retried CI write may recreate it." Permission is `admin:*`. The route registry (`/home/user/admin-pan/src/lib/permissions/registry.ts:105-110`) has no `releases.delete` action yet.
3. **Release id input is safe.** The id comes from the URL search param `release`, which only accepts a GUID (`/home/user/admin-pan/src/features/releases/data/search.ts:41`). A malformed or path-traversal id cannot reach the DELETE path, so 422 is practically unreachable but should still map to fixed copy.
4. **Labels are untrusted CI data.** `version` is already rendered with `toPlainLabel` inside `<bdi>` (`release-detail-sheet.tsx:70,207`); `app_key` is plain text; `environment` goes through `environmentLabel`. The dialog must do the same (R6).
5. **The reused fallback shows API text.** `fallback()` in `/home/user/admin-pan/src/features/apps/data/errors.ts:42-48` shows `error.message.slice(0, 200)` for any API error that is not 403 or 404. `roleDeleteError` reuses it. The plan (line 353) says "Other errors → the API message", which contradicts AC4 ("other errors show fixed copy"). Rendering it as text is not an XSS risk, but it breaks AC4 and could show server wording or internals on a 5xx.
6. **Shared plumbing already fits.** `isUnknownOutcome` (`apps/data/errors.ts:376`) already treats network, timeout, aborted, invalid_response and ≥500 as "may have committed". With `meta.handlesOwnErrors`, the MutationCache still runs the permission refresher on 403 and skips the global toast (`/home/user/admin-pan/src/lib/query-client.ts:56-62`). Mutations default to `retry: false`.

## Recommendations

**R4: permission gate**
- Add `ACTIONS['releases.delete'] = perm('admin:*', 'DELETE /api/v1/releases/{release_id}')` and wrap the button in `<Can action='releases.delete'>`, in the sheet only.
- Disable the button unless the detail query succeeded. The confirmation needs app, environment and version from the fetched detail; there is nothing to confirm while it is loading, errored or gone. (AC1)
- Handle a 403 inside the dialog with `ForbiddenPanel` / `forbiddenCopy`, and keep the dialog open. The permission refresher runs on its own; after a refresh that removes `admin:*`, the `Can` wrapper hides the button. (AC1)

**R9: confirmation and mutation**
- Take a snapshot `{ id, app_key, environment, version }` when the dialog opens. Use it for both the copy and the DELETE path. Never read the live cache at submit time: a background refetch must not change what the user is confirming. (Same principle as ADR 0009 §3, without the ETag.)
- Proposed copy (each value through `toPlainLabel` and in `<bdi>`, no HTML; let long versions wrap with `break-all`):
  - Title: "Delete release?"
  - Body: "Delete the release record **{app_key} · {Environment} · {version}**? This can't be undone. It removes the record only; nothing that is deployed changes. Linked bug reports lose their release link. A retried CI write may recreate this record."
  - Buttons: Cancel (initial focus) / "Delete release" (destructive), pending text "Deleting…". (AC2)
- Mutation settings: `retry: false`, `meta: { handlesOwnErrors: true }`, `inFlight` ref against double submit, dialog cannot be dismissed while pending (as in `role-delete-dialog.tsx:50-54`), no optimistic removal.

**Errors: a dedicated `releaseDeleteError(error)` in `features/releases/data/errors.ts` that does not fall through to `fallback()`'s API-message branch** (AC4):
- **403** → forbidden alert, inline.
- **404** → treat as already deleted: close the dialog and the sheet, toast and announce "This release was already deleted.", run the same invalidations as success.
- **`isUnknownOutcome` (5xx, network, timeout)** → fixed "We couldn't confirm the delete. The list was refreshed; check it before trying again." Invalidate lists, live and bug reports, and keep the dialog open. A manual retry is safe because a second DELETE on a deleted id returns 404, which takes the "already deleted" path.
- **422 and anything else** → fixed "The API refused to delete this release. Reload and try again."
- **401** → the client's 401 hook already handles it; show nothing extra.

**Success and 404: order matters** (AC3)
1. Close the dialog.
2. Clear `release` from the URL so the sheet unmounts.
3. Only then `removeQueries(releasesKeys.detail(id))`.
4. Invalidate `releasesKeys.all` (list and live) and `bugReportsKeys.all`.

If the detail query is removed while the sheet's observer is still mounted, it refetches, gets a 404 and flashes "This release no longer exists." Then toast "Release deleted.", announce it in the live region, and move focus to the "All releases" heading.

**R5**
- Toasts and announcements may name app, environment and version (not secret).
- Do not log or report the error body, and add no analytics.
- The release id in the URL is a UUID, which is fine.

**Tests** (AC5, R8), in addition to the plan's list:
- Exactly one DELETE when Delete is clicked twice.
- No `If-Match` header on the request.
- The dialog cannot be closed while the request is pending.
- The row and the sheet stay until the response arrives.
- 404 → "already deleted" toast plus invalidations.
- A 500 whose `message` contains markup (e.g. `<img src=x onerror=…>`) → the fixed copy only; the API text does not appear.
- 403 → forbidden panel inside the dialog, which stays open.
- Delete button hidden without `admin:*`, and disabled while the detail is loading or errored.
- Cancel sends no request.
- Unit tests for `releaseDeleteError` cover each branch.

## Risks

- **CI recreating the record (accepted product risk, already in the copy).** If org-admin-api's `PUT /apps/{key}/releases/{env}/{version}` updates the same row in place, without a new id, a confirm can delete a row that changed after the dialog opened. Without an ETag this cannot be guarded; it is low impact because the record is reproducible from CI.
- **Close-then-remove ordering is easy to get wrong.** The test should assert that the "no longer exists" state never renders after a successful delete.
- **Other caches may show the deleted release.** If the dashboard or bug-report detail shows release info under keys outside `releasesKeys` / `bugReportsKeys`, it stays stale until refetched. Check this before implementing.
- **Fallback reuse.** If the implementer reuses `fallback()` as is, AC4 fails silently, because the tests will still pass for 403 and 404.

## Open questions

1. **AC4 vs plan line 353:** confirm fixed copy for all errors that are not 403 or 404 (recommended). The spec (§5.9) is silent on this; the ticket's AC wins over the plan.
2. **org-admin-api:** does a retried CI `PUT` after a delete create a new row with a new `release_id`, or can it update a row in place? This affects only the risk note, not the UI.
3. **Delete from the "Live now" view:** if the live release itself is deleted, the live view will fall back to the previous release (or none). Should the copy warn when the target is currently live? Recommended: not in this slice; record it as a follow-up if wanted.
