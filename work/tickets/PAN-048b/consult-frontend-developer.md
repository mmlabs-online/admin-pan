Consult report, PAN-048b (delete a release). Read-only. I did not read the full bug-reports list/detail components, the API test helpers beyond `fakeApi`/`apiError`, or `src/test-utils/permissions.tsx` beyond its signature.

## Findings

**The API and the generated types are ready.**
- `src/api/openapi.json` ~L21199 has `DELETE /api/v1/releases/{release_id}` with `x-permission: admin:*`. Its description is "Delete a wrong record (audited, ids only). A retried CI write may recreate it."
- `src/api/schema.d.ts` L1355 already has the path, and `src/api/openapi-snapshot.test.ts` L33 lists it. I did not check the success status (204 vs 200) or the error responses in `schema.d.ts`. `unwrap` should handle either, as it does for the other DELETE hooks.

**Where the code goes.**
- `src/features/releases/components/release-detail-sheet.tsx` has a `ReleaseDetailSheet` (props `releaseId`, `onClose`, `onCloseAutoFocus`, injected `api`) and a `DetailBody`.
- The sheet already invalidates `releasesKeys.lists()` and `releasesKeys.lives()` when the detail GET returns 404 (`gone`).
- `src/features/releases/api/queries.ts` holds `releasesKeys` (`all`, `lists`, `lives`, `details`, `detail(id)`) and `StaffReleaseDetail`. It has no mutation yet.
- The bug-report keys are `bugReportsKeys` in `src/features/bug-reports/api/queries.ts` (`all: ['bug-reports']`, `lists()`, `details()`).
- The releases feature already imports from `@/features/apps/...`, so importing `bugReportsKeys` from `@/features/bug-reports/api/queries` is consistent.

**Patterns to copy.** The closest match is `app-credential-revoke-dialog.tsx` plus `useRevokeCredentialMutation` in `src/features/apps/api/queries.ts` ~L375.
- The hook is `useMutation` with `mutationFn: async (id) => unwrap(await api.DELETE(path, { params: { path } }))`.
- It spreads shared options with `meta: { handlesOwnErrors: true }`. `onSuccess` invalidates, then calls `extra?.onSuccess` (`MutationSuccessOptions` from `@/lib/mutation-success`).
- On 404 or 409, `onError` invalidates as well.
- The dialog uses `ConfirmDialog` (`src/components/confirm-dialog.tsx`) with `destructive`, `pendingText`, `isLoading` and an `error` slot.
- The `error` slot is linked to the confirm button through `aria-describedby`. Escape and Cancel are blocked while `isLoading`.
- It guards double-submit with `inFlight = useRef(false)` and calls `mutation.reset()` on close.
- A 403 is rendered with `<ForbiddenPanel variant='inline' copy=… />`. Other errors are `<p role='alert' className='text-sm text-destructive'>`.
- The error mapper is `credentialRevokeError` in `src/features/apps/data/errors.ts` L419. It returns an `AppAlert` of kind `forbidden` or `message`, with a 404 branch, an `isUnknownOutcome` branch and a `fallback`.
- That mapper and `AppAlert` live in the apps feature. Do not import apps-feature internals for the releases error mapper. Write a small `releaseDeleteError` in `src/features/releases/data/errors.ts`. It can reuse `isApiError` and `isUnknownOutcome`, which `roles/api/queries.ts` already imports from `@/features/apps/data/errors`. If `fallback` and `message` are not exported, mirror their shape. Check how `view.copy` for 403 is produced in `queryView`, and reuse that.

**Permission gate (R4).**
- `<Can action=… >` (`src/components/permissions/can.tsx`) takes an `ActionId` from the `ACTIONS` registry in `src/lib/permissions/registry.ts`. It hides the control by default, or disables it with the `disable` render-prop.
- `registry.ts` has no `releases.*` action. Only the route entry `/_authenticated/releases/` (`admin:*`) exists.
- You need a new entry such as `'releases.delete': perm('admin:*', 'DELETE /api/v1/releases/{release_id}')`.
- `registry.test.ts` checks every entry against `x-permission` in the openapi snapshot, so it will validate the new entry. Check whether it also requires every operation to be covered.
- Whole-screen access already needs `admin:*`, so the button will nearly always be shown. Still add the gate, because it is cheap and R4 asks for it.
- Tests use `src/test-utils/permissions.tsx` (`fakePermissionSource(granted)`, and a provider taking `granted`). The apps credentials tests are the reference for granted and denied cases.

**Test setup.** `release-detail-sheet.test.tsx` renders the sheet inside a memory router and a `QueryClientProvider`, using `fakeApi(handler)`, which returns `{ client, seen }`. It also uses `json`, `apiError`, `testQueryClient` and the fixtures `REL` and `detail()` from `./test-fixtures`.
- The existing `show()` has no permission provider, so the permission state falls back to `unknown`, and `Can` then renders the control. Add a `granted` option to `show()` for the gating test.
- The sheet's `onClose` is a no-op in that test. Make it a spy for the close assertion.

## Recommendations

1. **API layer** (`releases/api/queries.ts`). Add `useDeleteReleaseMutation(id, api = getApi(), options?: MutationSuccessOptions<unknown, void>)`. (AC: invalidation, not optimistic.)
   - Use `api.DELETE('/api/v1/releases/{release_id}', { params: { path: { release_id } } })` inside `unwrap`, with `meta: { handlesOwnErrors: true }`.
   - On success, invalidate `releasesKeys.lists()`, `releasesKeys.lives()`, `releasesKeys.detail(id)` and `bugReportsKeys.all`. Invalidating `detail(id)` while the sheet is still mounted would refetch and show the 404 panel. Prefer `queryClient.removeQueries({ queryKey: releasesKeys.detail(id) })`, or close the sheet first. `bugReportsKeys.all` covers the list, detail and release-filtered lists, which the AC asks for.
   - On 404, treat it as success: invalidate the same keys. On a 404 or an unknown outcome, invalidate lists and lives only.
   - Nothing sets `onMutate`, so nothing is optimistic.

2. **Errors** (`releases/data/errors.ts`, new, with a test). `releaseDeleteError(error)` returns one of three things. (AC: 404, fixed copy.)
   - 403 gives the forbidden alert.
   - Anything else gives fixed copy only, for example "Couldn't delete this release. Try again." Never show server text (R5).
   - The unknown outcome (network failure or timeout) gives "We couldn't confirm the delete. Check the list; deleting again is safe."
   - The 404 case is handled as success in the component, not as an error message.

3. **Dialog** (`releases/components/release-delete-dialog.tsx`, new). Model it on `AppCredentialRevokeDialog`. (AC: confirm content.)
   - Props: `release: StaffReleaseDetail`, `api`, `onDone(result: 'deleted' | 'cancel')`.
   - Title: `Delete release?`.
   - Description names `release.app_key`, `environmentLabel(release.environment)` and `<bdi>{toPlainLabel(release.version)}</bdi>`. It then says three things. A retried CI write may recreate the record. Linked bug reports lose their release link. Deleting can't be undone.
   - The sheet already shows `bug_reports.open + done`. Optionally add the count to the copy as an advisory snapshot, as the roles dialog does.
   - Use `confirmText='Delete'`, `pendingText='Deleting…'` and `destructive`.
   - Use an `inFlight` ref. Close is blocked while pending. Call `reset()` on close.
   - On success or 404, call `onDone('deleted')`.

4. **Sheet** (`release-detail-sheet.tsx`). Render the Delete button in `DetailBody`, or in a footer after the `<dl>`. (AC: sheet-only, gate, announce.)
   - Wrap it in `<Can action='releases.delete'>`. Use a destructive-outline `Button`, not a link.
   - Hold `deleting` state in the sheet.
   - After success, call `onClose()` and announce. A toast is the repo convention (`toast.success('Release … deleted.')` via the `MutationSuccessOptions` callback). sonner toasts are announced, which meets R10, and the callback still fires after the dialog unmounts.
   - Focus: the sheet's `onCloseAutoFocus` returns focus to the opener row. The deleted row is gone after the refetch, so check what `releases-table.tsx` does when the opener is missing. The roles `onDeleted` comment says the row can't take focus back, so follow its approach. Make sure focus lands somewhere sensible, such as the table or heading.
   - A 403 on delete is shown inline in the dialog through `ForbiddenPanel`. The sheet stays open and the user can cancel.

5. **Tests.**
   - Put the dialog and sheet flows in `release-detail-sheet.test.tsx`, plus unit tests for `releaseDeleteError` and for the hook invalidation.
   - Use `fakeApi` with a handler keyed on method and URL. Spy on `qc.invalidateQueries` or inspect the cache.
   - Cover: confirm text names app, environment and version; confirm sends a `DELETE` to `/api/v1/releases/{REL}`, then `onClose` is called and the toast fires; Cancel sends no `DELETE` request (`seen` has no DELETE); 404 closes as already deleted; 403 shows inline forbidden and the sheet stays open; 500 shows the fixed copy and no server text; not optimistic (hold the DELETE with a never-resolving promise and assert the dialog is still open, the button is pending and `onClose` was not called); invalidation covers the `releases` lists and lives, and `bug-reports` keys; and the button is hidden when `admin:*` is denied.
   - Also assert that the Delete button is not rendered in the table row or the live view (sheet only).
   - Run the CI checks required by R8: `pnpm typecheck`, `pnpm lint`, `pnpm format:check`, `pnpm test` and `pnpm build`.

## Risks
- Invalidating `detail(id)` while the sheet is mounted triggers a refetch, then a 404, then the "no longer exists" panel flashing before the sheet closes. Remove the query or close the sheet first.
- Importing `AppAlert` and error helpers across features couples releases to apps. Keep the new mapper local.
- Focus restoration after the opener row disappears may move focus to `body`. This is an R10 risk, so test it.
- Idempotency: DELETE is retried safely. The "unknown outcome" copy must not tell the user the delete failed.
- Scope (R7): do not add bulk delete or row-level delete. Do not add a bug-reports UI change beyond the cache invalidation.

## Open questions
1. Is the announcement a sonner toast (repo convention), or should the releases screen have its own `aria-live` region? I assumed a toast.
2. Should the confirm copy include the linked bug-report count (`open + done`)? It is an advisory snapshot, and the AC only requires saying that links are lost.
3. Does `queryView`'s `copy` for a 403 come from a shared helper I can reuse for the mutation error? I did not read `src/lib/query-view`.

Relevant files:
- /home/user/admin-pan/src/features/releases/components/release-detail-sheet.tsx
- /home/user/admin-pan/src/features/releases/components/release-detail-sheet.test.tsx
- /home/user/admin-pan/src/features/releases/api/queries.ts
- /home/user/admin-pan/src/features/apps/components/app-credential-revoke-dialog.tsx
- /home/user/admin-pan/src/features/apps/api/queries.ts
- /home/user/admin-pan/src/features/apps/data/errors.ts
- /home/user/admin-pan/src/features/roles/components/role-delete-dialog.tsx
- /home/user/admin-pan/src/components/confirm-dialog.tsx
- /home/user/admin-pan/src/components/permissions/can.tsx
- /home/user/admin-pan/src/lib/permissions/registry.ts
- /home/user/admin-pan/src/test-utils/api.ts
- /home/user/admin-pan/src/test-utils/permissions.tsx
