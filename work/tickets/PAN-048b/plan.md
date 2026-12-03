Status: READY

# Plan — PAN-048b: Release log: delete a release

> Slice 2 of PAN-048 (slice 1 is MERGED, `work/backlog.md` line 70). This plan carries forward the design in `work/tickets/PAN-048/plan.md` lines 336-361, with three changes. Where that design and this ticket's AC disagree, the AC wins.
> - **D1 (AC4).** Errors other than 403 and 404 show fixed copy. They never show the API message. The old plan's line 353 ("Other errors → the API message") is dropped.
> - **D2 (AC3, no flash).** Do not invalidate `releasesKeys.all` (the old plan's line 342). That key includes `details()`, so the mounted sheet would refetch, get a 404 and flash "This release no longer exists." Invalidate `lists()` and `lives()` only. Remove the detail query only after the sheet has unmounted.
> - **D3 (AC4, 404).** The mutation function turns a 404 into a success result, `'already_deleted'`. The success path and the already-deleted path then share one code path: close, invalidate, announce.

## Scope summary
`docs/spec-v1.md` §5.9, line 118:
> - **Delete:** a wrong record, with confirmation (R9); the copy says a retried CI write may recreate it.

and line 119 (quoted in PAN-048 plan line 14):
> - **Access:** every staff release endpoint requires `admin:*`, so nav and screen are super-admin only.

§8 Q14 (line 153):
> the Releases page includes delete of a wrong record.

Ticket `work/tickets/PAN-048b/ticket.md` AC1-AC5 (quoted in the table below). PAN-048 plan D8 (line 301): delete is offered in the detail sheet only.

API contract (`src/api/schema.d.ts:11353-11410`, `src/api/openapi.json` ~L21199): `DELETE /api/v1/releases/{release_id}`, `x-permission: admin:*`. It returns 204 with no body, or 401, 403, 404 ("Unknown release") or 422. The description is "Delete a wrong record (audited, ids only). A retried CI write may recreate it." There is no ETag on the release GET, so ADR 0009 does not apply and no `If-Match` is sent (security consult, finding 1).

`work/decisions.md` has nothing about releases. ADR 0005 (an `ApiClient` injected for tests, no MSW) and ADR 0008 (English copy) apply.

## Acceptance criteria → verification
All tests run in Vitest browser mode (`pnpm test`).

| # | Criterion | How the reviewer verifies it |
|---|---|---|
| 1 | Delete is offered in the detail sheet only, gated on `admin:*` (R4). A 403 is handled inline. | `registry.ts` has `ACTIONS['releases.delete'] = perm('admin:*', 'DELETE /api/v1/releases/{release_id}')`, and `registry.test.ts` passes, which pins it to the openapi `x-permission`. `release-detail-sheet.test.tsx › Delete button: shown with admin:*, hidden without it`. `› no Delete button while the detail is loading or failed`. `› 403 on DELETE shows the inline forbidden panel in the dialog; dialog and sheet stay open`. `releases-table.test.tsx › the page has no Delete button outside the detail sheet`. |
| 2 | Delete asks for confirmation naming app, environment and version. It says a retried CI write may recreate the record and that linked bug reports lose their release link. It is not optimistic (R9). | `release-delete-dialog.test.tsx › confirmation names app, environment and version and states the recreate and bug-report sentences`. `› not optimistic: while DELETE is held the dialog stays open with "Deleting…", Escape and Cancel do not close it, onDeleted not called`. `› double click on Delete sends exactly one DELETE, without If-Match`. `› the label is the value at open, even if the detail refetches with a new version`. |
| 3 | After success the release list, live view, detail and bug-report queries are invalidated. The sheet closes and the result is announced (R10). | `release-delete-dialog.test.tsx › success: invalidates releases list and live and bug-reports, never releases detail; toasts "Release … deleted."; calls onDeleted`. `releases-table.test.tsx › delete from the sheet: the sheet closes, the list refetches, "This release no longer exists" never renders, the detail query is removed, and focus lands on the "All releases" heading`. The announcement is the sonner toast (a live region). |
| 4 | A 404 is treated as already deleted. Other errors show fixed copy in the dialog. | `release-delete-dialog.test.tsx › 404: treated as deleted, toast "This release was already deleted.", same invalidations, onDeleted called`. `› 500 with markup in message: fixed unknown-outcome copy only, no API text, no img element; list, live and bug-reports invalidated; dialog stays open`. `› 422: fixed "refused" copy, no API text`. `errors.test.ts › releaseDeleteError` covers each branch. |
| 5 | Tests: delete confirm, cancel (no request), 404, 403, 5xx, not optimistic, invalidation. | The tests above, plus `release-delete-dialog.test.tsx › Cancel sends no request and returns focus to the Delete button`. All checks in `loop.config.md` pass (R8). |

## Ming verification after merge
- Against the real API, signed in as a super admin: open a release that has linked bug reports and delete it. The row disappears from the list (and from "Live now" if it was live). The linked bug reports show their release link as gone. The audit log has the delete entry.
- Deleting from a second tab after the first tab already deleted the record shows "This release was already deleted."

## Files to create / modify
No file matches a High path in `loop.config.md`.

| File | Change | Required because | High path? |
|---|---|---|---|
| `src/lib/permissions/registry.ts` | Add `'releases.delete': perm('admin:*', 'DELETE /api/v1/releases/{release_id}')` to `ACTIONS`, after the `bugReports.*` entries (around lines 254-274). | AC1, R4 | No |
| `src/features/releases/api/queries.ts` | Add `DeleteReleaseResult = 'deleted' \| 'already_deleted'` and `useDeleteReleaseMutation(api = getApi(), options?: MutationSuccessOptions<DeleteReleaseResult, string>)`, described below. Import `bugReportsKeys` from `@/features/bug-reports/api/queries`. | AC2-AC4 | No |
| `src/features/releases/data/errors.ts` (new) | `ReleaseAlert` type and `releaseDeleteError(error)`, with fixed copy only. | AC1, AC4. Pure logic first. | No |
| `src/features/releases/data/errors.test.ts` (new) | Unit tests for each branch. | R8 | No |
| `src/features/releases/components/release-delete-dialog.tsx` (new) | A `ConfirmDialog`-based dialog, modelled on `roles/components/role-delete-dialog.tsx`. | AC2-AC4 | No |
| `src/features/releases/components/release-delete-dialog.test.tsx` (new) | Dialog and mutation flows. | AC5 | No |
| `src/features/releases/components/release-detail-sheet.tsx` | Add a `Delete release` button at the end of `DetailBody` (after the Changes section, line ~296), wrapped in `<Can action='releases.delete'>`. Hold `confirm` state, which is the snapshot or null. Render `ReleaseDeleteDialog`. Add the prop `onDeleted: (id: string) => void`. | AC1, AC3 | No |
| `src/features/releases/components/release-detail-sheet.test.tsx` | `show()` gets the options `granted?: AdminPermission[]` (wrap in `WithPermissions` when it is set), `onClose` and `onDeleted` spies. Add the gate and loading/error tests. | AC1, AC5 | No |
| `src/features/releases/index.tsx` | `ReleasesPage`: pass `onDeleted` to the sheet. It navigates to clear `release`, sets a `focusHeadingNext` ref and a `pendingRemoval` id. `onCloseAutoFocus` focuses `#releases-all-heading` when `focusHeadingNext` is set. A `useEffect` on `search.release` removes `releasesKeys.detail(pendingRemoval)` once the sheet is gone. | AC3 (close, focus, no flash) | No |
| `src/features/releases/components/releases-table.test.tsx` | Page-level delete flow and the "sheet only" test. | AC1, AC3 | No |

## Data model / migration
None.

## API contract
No endpoint change. Consumed:

| Method | Path | Request | Response | Codes | Permission |
|---|---|---|---|---|---|
| DELETE | `/api/v1/releases/{release_id}` | path `release_id` (UUID), no body, no `If-Match` | empty | 204, 401, 403, 404, 422 | `admin:*` |

## Tests to write
| Test (file › name) | Covers |
|---|---|
| `errors.test.ts › releaseDeleteError: 403 → forbidden with forbiddenCopy` | AC1 |
| `errors.test.ts › 5xx, network, timeout, invalid_response → fixed unknown-outcome copy` | AC4 |
| `errors.test.ts › 422, other 4xx, non-ApiError → fixed "refused" copy; output never contains error.message` | AC4 (D1) |
| `errors.test.ts › 404 (defensive) → "This release was already deleted."` | AC4 |
| `release-delete-dialog.test.tsx › confirmation names app, environment and version and states the recreate and bug-report sentences` | AC2 |
| `› Cancel sends no request and returns focus to the Delete button` (render through the sheet so the button exists) | AC5 |
| `› double click on Delete sends exactly one DELETE to /api/v1/releases/{REL}, without If-Match` | AC2, R9 |
| `› not optimistic: while DELETE is held the dialog stays open with "Deleting…", Escape and Cancel do not close it, onDeleted not called` | AC2, AC5 |
| `› success: invalidates releases list and live and bug-reports, never releases detail; toasts "Release … deleted."; calls onDeleted` (spy on `qc.invalidateQueries` and check the `queryKey` arguments) | AC3, AC5 |
| `› 404: treated as deleted, toast "This release was already deleted.", same invalidations, onDeleted called` | AC4, AC5 |
| `› 403 on DELETE shows the inline forbidden panel in the dialog; dialog and sheet stay open` | AC1, AC5 |
| `› 500 with markup in message: fixed unknown-outcome copy only, no API text, no img element; list, live and bug-reports invalidated; dialog stays open` (build the response by hand: `json({ error: { code: 'internal_error', message: '<img src=x onerror=alert(1)>', details: null } }, 500)`, because `apiError` has no message parameter) | AC4, AC5, R6 |
| `› 422: fixed "refused" copy, no API text` | AC4 |
| `› the label is the value at open, even if the detail refetches with a new version` (snapshot) | AC2 |
| `release-detail-sheet.test.tsx › Delete button: shown with admin:*, hidden without it` | AC1 |
| `› no Delete button while the detail is loading or failed` | AC1 |
| `releases-table.test.tsx › the page has no Delete button outside the detail sheet` (no button named /delete/i before the sheet opens) | AC1 |
| `releases-table.test.tsx › delete from the sheet: the sheet closes, the list refetches, "This release no longer exists" never renders, the detail query is removed, and focus lands on the "All releases" heading` (the detail GET is called exactly once; the second list GET leaves out the row) | AC3, R10 |

## Approach
1. **Registry.** Add the `releases.delete` action. `registry.test.ts` validates it.
2. **Errors (`data/errors.ts`).** Define `ReleaseAlert = { kind: 'forbidden'; copy: ForbiddenCopy } | { kind: 'message'; text: string }`. Import `isForbidden` and `forbiddenCopy` from `@/lib/forbidden`, `isApiError` from `@/api` and `isUnknownOutcome` from `@/features/apps/data/errors` (`roles` already does the same). Do **not** use `fallback()` from `apps/data/errors.ts:42-48`: it shows `error.message` (D1). The branches are:
   - 403 → forbidden.
   - 404 → "This release was already deleted." (defensive; D3 normally handles it).
   - `isUnknownOutcome` → "We couldn't confirm the delete. The list was refreshed; check it before trying again. Deleting again is safe."
   - Anything else → "The API refused to delete this release. Reload and try again."
3. **Hook (`api/queries.ts`).**
   - `mutationFn: async (id) => { try { unwrap(await api.DELETE('/api/v1/releases/{release_id}', { params: { path: { release_id: id } } })); return 'deleted' } catch (e) { if (isApiError(e, 404)) return 'already_deleted'; throw e } }`.
   - Settings: `retry: false` and `meta: { handlesOwnErrors: true }`. There is no `onMutate`, so nothing is optimistic.
   - `onSuccess`: invalidate `releasesKeys.lists()`, `releasesKeys.lives()` and `bugReportsKeys.all`, then call `options?.onSuccess`. Never invalidate `releasesKeys.all` or `details()` (D2).
   - `onError` when `isUnknownOutcome`: run the same three invalidations.
4. **Dialog (`release-delete-dialog.tsx`).**
   - Props: `target: { id; app_key; environment; version }` (the snapshot), `open`, `onOpenChange`, `onDeleted`, `api`.
   - Toasts are set through the hook `options.onSuccess`, so they fire after the dialog unmounts. On `'deleted'`: `Release ${app_key} · ${environmentLabel(env)} · ${toPlainLabel(version)} deleted.` On `'already_deleted'`: "This release was already deleted."
   - Guard double-submit with an `inFlight` ref. `handleOpenChange` blocks close while pending and calls `reset()` on close (see `role-delete-dialog.tsx:37-54`).
   - The per-call `onSuccess` calls `onDeleted()`.
   - Title: "Delete release?" Description:
     > Delete the release record **{app_key} · {Environment} · <bdi>{toPlainLabel(version)}</bdi>**? This can't be undone. It removes the record only; nothing that is deployed changes. Linked bug reports lose their release link. A retried CI write may recreate this record.
   - The values are text nodes only (R6). The label span gets `break-all`.
   - `confirmText='Delete release'`, `pendingText='Deleting…'`, `destructive`.
   - The `error` slot: forbidden → `<ForbiddenPanel variant='inline' copy=… />`; message → `<p role='alert' className='text-sm text-destructive'>`.
5. **Sheet.**
   - In `DetailBody`, add a footer after the Changes section: `<Can action='releases.delete'><Button variant='outline' className='text-destructive …'>Delete release</Button></Can>`. On click, set `confirm` to `{ id, app_key, environment, version }` from the loaded detail (the snapshot).
   - The button exists only in `DetailBody`, so it is absent while the detail is loading, failed, gone or 403.
   - Render `ReleaseDeleteDialog` with `open={confirm !== null}`. `onDeleted` closes the dialog (`setConfirm(null)`), then calls `props.onDeleted(releaseId)`.
6. **Page (`index.tsx`).** `onDeleted(id)` does three things:
   - Set `focusHeadingNext.current = true` and `pendingRemoval.current = id`.
   - `navigate({ search: (prev) => ({ ...prev, release: undefined }) })`.
   - Extend `onCloseAutoFocus`: if `focusHeadingNext.current` is set, `preventDefault()`, focus `#releases-all-heading` (it already has `tabIndex=-1`) and reset the flag. Otherwise keep the existing opener logic.
   - A `useEffect([search.release])` runs after the commit in which the sheet unmounted, so its observer is already gone. When `pendingRemoval.current` is set and differs from `search.release`, call `queryClient.removeQueries({ queryKey: releasesKeys.detail(id), exact: true })` and clear the ref (D2).
7. Run `pnpm format`, then every check in `loop.config.md`.

Rules:
- R2: the only HTTP is through the injected `ApiClient`.
- R4: `Can` plus inline 403 handling.
- R5: no logging of the error body, and toasts name no PII.
- R6: CI labels go through `toPlainLabel` / `<bdi>` as text.
- R7: no row-level, live-view or bulk delete.
- R9: confirmation names the target, the action is not optimistic, double-submit is guarded and queries are invalidated.
- R10: Cancel is the initial focus (AlertDialog default), the error is linked by `aria-describedby` (ConfirmDialog), the result is announced by a toast, and focus moves to the heading.

## Specialist input used
- **frontend-developer**
  - Adopted:
    - Hook and dialog patterns from `useRevokeCredentialMutation` / `role-delete-dialog`.
    - A local error mapper, not apps' `AppAlert`.
    - The `Can` gate with a registry entry.
    - A `granted` option on `show()`, and an `onClose` spy.
    - Toast as the announcement (its open question 1).
    - The "sheet only" assertion.
  - Adjusted:
    - Its 404 handling "in the component" became D3, in the `mutationFn`.
    - Its "invalidate `detail(id)`" became remove-after-unmount (D2), as its own risk note suggests.
  - Not adopted:
    - The bug-report count in the copy (open question 2). The AC only requires saying that links are lost, and the count is a snapshot that adds no safety.
  - Open question 3: `forbiddenCopy` from `@/lib/forbidden` is the shared helper.
- **security-architect**
  - Adopted:
    - Fixed copy for every error that is not 403 or 404 (D1), with no `fallback()`.
    - No `If-Match`.
    - The snapshot taken at open.
    - Close first, remove the detail afterwards.
    - Hide the button unless the detail has loaded.
    - The proposed body copy.
    - "Delete release" as the confirm text.
    - Unknown outcome: invalidate and keep the dialog open.
    - The extra tests (double click, no If-Match, markup in a 500, pending not dismissable).
  - Checked the stale-cache risk: no feature outside `releases` and `bug-reports` caches release data (grep for `releases|release_id` outside those features finds only routing, nav, the registry and unrelated apps scope strings).
  - Open questions:
    - 1 is answered by AC4 (fixed copy).
    - 2 affects only a risk note.
    - 3 (warn when the target is live) is a follow-up, not this slice.

## Assumptions
- `unwrap` accepts a 204 with no body, as the other DELETE hooks already show (for example `useDeleteRoleMutation`).
- Mutations default to `retry: false` (`src/lib/query-client.ts`). With `meta.handlesOwnErrors` the global toast is skipped and the permission refresher still runs on 403 (security consult, finding 6).
- Nesting the `AlertDialog` inside the `Sheet` (both Radix) works for focus trapping. If closing the dialog and the sheet in the same tick leaves focus on `body`, the page-level test catches it. The fix stays within the files listed here.
- Hotspots: no other ticket is `IN_PROGRESS`, `REVIEW` or `DONE` (`work/backlog.md`: only PAN-048b is active). `registry.ts` is a shared file that later tickets may also touch.
- Size: about 200 lines of product code and 300 of tests. That fits one implement/review cycle.

Follow-ups (not in this diff, R7). The orchestrator records them:
1. UX: when the target is the release currently live for its app and environment, should the confirmation warn that "Live now" will fall back to an older release? (Security consult, open question 3.)
2. `org-admin-api`: document whether a retried CI `PUT /apps/{key}/releases/{env}/{version}` after a delete creates a new row (new id) or can update a row in place. This affects only the risk note (security consult, open question 2).

## Blocking questions
None.

## Split proposal
None. This plan is slice 2 of PAN-048 and fits one cycle.
