## Consult: PAN-046b (frontend / UI) — mutation hook, dialogs, note form, 412, cache, tests

Read: ticket, PAN-046 plan (Split proposal), slice-1 `api/queries.ts`, `bug-report-detail-sheet.tsx` and its test, `apps/api/queries.ts` (`useMutationOptions`), `apps/components/app-status-dialog.tsx`, `apps/data/errors.ts`, `components/confirm-dialog.tsx`, `components/permissions/can.tsx`, `src/api/client.ts`, `src/test-utils/api.ts`. I also read the API's `bug_reports/text.py` and `staff_service.py`.

### Findings

1. **Slice-1 seams to extend.**
   - `bugReportQueryOptions` returns the bare `BugReportRead` through `unwrap`. `DetailBody` takes `report` and has no write controls.
   - `bugReportsKeys.all` already covers list and detail, so one `invalidateQueries({queryKey: bugReportsKeys.all})` is enough.
   - `registry.ts` has `bugReports.view` only. The three write actions still have to be added, and `registry.test.ts` checks them against `x-permission` in the OpenAPI snapshot.
2. **`src/api/client.ts` has no header access.** `unwrap` drops `response`. `unwrapWithEtag` (planned) belongs next to it, because R2 says only `src/api` touches HTTP details.
3. **The tests' `json()` helper cannot set response headers.** The `fakeApi`/`json` helpers in `src/test-utils/api.ts` need an optional third argument `headers`, or the tests must build `new Response` by hand. Without an ETag in the fake responses, every existing slice-1 test would render the "can't save safely" state. That is fine for them, but the new tests need ETags.
4. **The API contract, checked in `org-admin-api` source.**
   - The ETag is derived from `updated_at`.
   - A PATCH that changes nothing returns 200 with the current resource (`decision.is_noop`).
   - A stale `If-Match` returns 412 `precondition_failed` and changes nothing.
   - The note validator strips outer whitespace, then requires 1..5000 **Python characters (code points)**.
   - It rejects only `[\x00-\x08\x0b\x0c\x0e-\x1f\x7f-\x9f]` and lone surrogates. It does not reject bidi or zero-width characters and does not apply NFC.
   - JS `.length` counts UTF-16 units, so emoji-heavy notes would be wrongly rejected at 2501–5000 units.
5. **A cross-tab risk in the planned design.** The detail query has `staleTime: 0`, so focus refetch is on. If the form or dialog reads "the current ETag" at submit time, a background refetch can swap in a newer ETag after someone else changed the report. The user's draft or confirmation would then go out with the newer ETag, and the lost-update guard is silently bypassed.
6. **The `ConfirmDialog` `error` slot is inside the dialog.** It can hold a Reload button. Radix `AlertDialog` over a `Sheet` (both modal) is a supported stack.
7. **Focus.** Done and Reopen would normally be two different buttons, so Radix's focus restore would target an unmounted node after a successful change.
8. **Announcements.** The `ConfirmDialog` status region is only for pending text. A sonner toast is itself `aria-live`, so toast plus a live region can announce twice.

### Recommendations

**A. ETag helper and query shape (R2, AC "no ETag → no PATCH")**
- `src/api/client.ts`: add `unwrapWithEtag(result) → { data, etag: string | null }`. Return the ETag only when it is a strong tag (`/^"[^"\r\n]{1,200}"$/`). A `W/…`, empty, or oversized value becomes `null`. Never use `*`.
- Detail `queryFn` returns `{ report, etag }`. Update the sheet to read `view.data.report`, and update the one slice-1 assertion "no edit controls exist in slice 1".
- Tests for the helper: strong tag, weak tag, missing header, junk value.

**B. Mutation hook (R9)**
- `useUpdateBugReportMutation(api, options?: MutationSuccessOptions)` goes in `src/features/bug-reports/api/queries.ts`, shaped like `useUpdateAppMutation`.
- Body type: a union `{status: 'open'|'done'} | {resolution_note: string | null}`. The type system forbids sending both.
- `mutationFn`:
  - First check `etag`. If it is missing, throw a local `MissingEtagError` before any request. This is a second layer under the disabled UI.
  - Then call `api.PATCH('/api/v1/bug-reports/{report_id}', { params: { path: { report_id }, header: { 'If-Match': [etag] } }, body })`.
  - Read the new ETag with `unwrapWithEtag`.
  - Return `{ report, etag }`.
- Options: `meta: { handlesOwnErrors: true }`, `retry: false`, no `onMutate`.
- `onSuccess` order:
  1. `await queryClient.cancelQueries({ queryKey: detail(id) })`, so an in-flight focus refetch cannot overwrite the result.
  2. If the PATCH response carried a usable ETag, `setQueryData(detail(id), { report, etag })`. If not, skip this step, because writing `etag: null` would leave a stale view that cannot be saved.
  3. `invalidateQueries({ queryKey: bugReportsKeys.all })`.
  4. `extra?.onSuccess` (for the announcement).
- `onError`:
  - 404: invalidate all. The sheet's existing "no longer exists" branch then appears.
  - Unknown outcome (network, timeout, `invalid_response`, 5xx): invalidate the detail, because the write may have landed and a retry would then 412.
  - 412: do **not** auto-refetch.
- Add `src/features/bug-reports/data/errors.ts` with `bugReportActionError(error) → { kind: 'forbidden', copy } | { kind: 'stale' } | { kind: 'gone' } | { kind: 'unconfirmed' } | { kind: 'invalid' } | { kind: 'message', text }`.
  - Use fixed copy and never echo `error.message` (as `apps/data/errors.ts` does).
  - Do not reuse `apps/data/errors.fallback`: it has "This app…" wording. Importing `isUnknownOutcome` from it is fine.
  - 422 copy: "The API rejected this note. Check the length and characters."

**C. Registry and gating (R4)**
- Add `bugReports.markDone`, `bugReports.reopen` and `bugReports.editNote`, each `perm('admin:bug-reports:write', 'PATCH /api/v1/bug-reports/{report_id}')`.
- Wrap each control in `<Can action=… disable>` so the "Requires admin:bug-reports:write" reason is linked through `aria-describedby`.
- The "Clear note" button uses `editNote`.
- A read-only user sees the note as text, with the textarea and Save disabled or absent. Prefer disabled with the reason on the status buttons, and a read-only `<p>` for the note. Do not show an empty disabled textarea.
- A missing ETag disables all three controls with the reason "Can't save safely. Reload the report." The Reload button refetches the detail.

**D. Confirm dialogs (R9, AC "naming the report")**
- Create `bug-report-status-dialog.tsx`, modelled on `app-status-dialog.tsx`: an `inFlight` ref, `mutation.reset()` on close, and no close while pending.
- Use `ConfirmDialog` with the title "Mark bug report {shortId} as done?" / "Reopen bug report {shortId}?". The body names the app key and the created date. No email, no description.
- Not `destructive`.
- **Capture the ETag when the dialog opens.** Keep it in `useState` or a ref set at open, and send that value, not the live query value. A background change then yields a real 412 instead of silently applying to a newer version.
- Error slot:
  - `stale`: "This report was changed by someone else." plus a **Reload** button. Reload does `await queryClient.refetchQueries(detail(id))`, then closes the dialog. If the refetch fails, keep the dialog open and show the error.
  - `forbidden`: `ForbiddenPanel variant='inline'`.
  - `gone`: "This bug report no longer exists." (the sheet's gone branch also shows).
  - `unconfirmed`: "We couldn't confirm the change. The report was reloaded; check its status."
- Keep one stable action button whose label switches (Mark done / Reopen) and key it consistently. The dialog stays controlled by state, with no `AlertDialogTrigger`. Radix then restores focus to the same DOM node, and the focus rule in AC6 holds. Cover this in a test.

**E. Note form (react-hook-form + zod, as in `app-form-dialog.tsx`)**
- Put the schema in `data/note-schema.ts`. Do not use `trim().min(1).max(5000)` with UTF-16 length.
  ```
  const CONTROL = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F-\u009F\uD800-\uDFFF]/
  z.string().trim()
    .refine(v => v.length > 0, 'Enter a note, or use Clear note.')
    .refine(v => [...v].length <= 5000, 'Use at most 5000 characters.')
    .refine(v => !CONTROL.test(v), 'The note contains characters that are not allowed.')
  ```
  Python `strip()` and JS `trim()` differ slightly in what counts as whitespace. Treat the client check as a convenience; the API is the authority.
- Do not reject bidi characters client-side, because the API accepts them. Display already strips them (`toPlainText`).
- The textarea has a visible label, `aria-describedby` linking a "N / 5000" counter and the field error, `dir='auto'` and `maxLength` unset. Do not set `maxLength` above the code-point limit; just use the schema.
- **Save** sends only `{ resolution_note }`. It is disabled when the trimmed value equals the saved note, or when the draft is empty.
- **Clear note** is a separate button, shown when a note exists. It sends `{ resolution_note: null }` regardless of the textarea. Never map a blank draft to `null` or `""`.
- **Draft retention on 412 (R9):**
  - Create the form once with `defaultValues` from the saved note. Do **not** use the RHF `values` prop, because it resets the form on every refetch.
  - Keep `baseEtag` in state. Set it to the current ETag when the user first dirties the field, and again after a successful Save or Reload.
  - Send `baseEtag`, not the live ETag. If the live ETag differs from `baseEtag`, show the stale banner immediately and send nothing.
  - On 412, 403 and 422: do not call `reset`. Show a `role=alert` banner with Reload.
  - Reload refetches the detail and shows the new saved note beside the draft ("Current saved note: …", plain text via `toPlainText`). Then set `baseEtag` to the new ETag and clear the banner, so the user can resubmit consciously.
  - Two submits at once are blocked by `isPending` plus an `inFlight` ref.
- After a successful Save, `reset({ note: savedNote })` from the PATCH response, not from the typed value.

**F. Announcements and focus (R10)**
- Render one always-mounted `<p role='status' aria-live='polite' className='sr-only'>` in the sheet. It is not conditional, or it will not be announced.
- Messages: "Bug report {shortId} marked done." / "reopened." / "Note saved." / "Note cleared."
- Where it is set: `onSuccess` of the hook options, so it still runs after the dialog unmounts.
- Avoid the double announcement. Either show the message only in that region (plus a visible inline "Saved" line), or add the toast with the region `aria-hidden`. I recommend the region plus a visible line, and no toast, because the sheet is already on screen.
- Clear the message on the next action.

**G. Permission wiring of the status button.** Done is offered when `status === 'open'`, Reopen when `'done'`. Handler and `handled_at` come from the PATCH response after the cache update.

**H. Tests**

Extend `bug-report-detail-sheet.test.tsx` (the existing `show` helper gets a `granted` option wrapping `WithPermissions`) and add `bug-report-status-dialog.test.tsx`, `bug-report-note-form.test.tsx`, `data/note-schema.test.ts`, `data/errors.test.ts`, `src/api/client.test.ts` cases and `queries.test.ts` cases.
- `queries.test.ts`:
  - The PATCH carries `If-Match` equal to the exact single ETag value. Check `req.headers.get('If-Match')`; openapi-fetch's array handling is not documented here and has to be pinned.
  - The body has only the changed field. Clear sends `null`.
  - Nothing is sent when the ETag is missing.
  - Success does `setQueryData`, with the new ETag and an invalidation of list and detail keys.
  - A PATCH 200 without an ETag does not store `etag: null`.
  - `cancelQueries` runs before `setQueryData`.
- Dialogs: the confirm names the report and has no email; cancel sends no request; the dialog stays open while pending, and the displayed status does not change before the response resolves (hold the fake fetch behind a promise). Success closes the dialog, announces, and focus is on the action button. A second click while pending sends nothing.
- 412 in the dialog: the message and Reload appear; Reload refetches the detail, closes, and the next confirm sends the new ETag. 412 in the note form: the draft is still in the textarea (assert `toHaveValue`), the banner has `role=alert`, Reload shows the saved note beside the draft, and Save then sends the new ETag.
- The stale `baseEtag` case: an out-of-band refetch changes the ETag while a draft is dirty; Save sends no request and shows the banner.
- PATCH 404: "no longer exists" and the list is invalidated. PATCH 403: the inline `ForbiddenPanel`, with the draft kept. 422: the field error, draft kept. Network failure: the "couldn't confirm" copy and a detail refetch.
- Read-only user (`granted: ['admin:bug-reports:read']`): the status buttons are disabled with "Requires admin:bug-reports:write", the note is plain text, and the data is still shown. The default `unknown` source (no provider) shows enabled controls, and a 403 on PATCH is shown inline.
- Missing ETag (GET without an ETag header): controls disabled with the reason, and `seen` has no PATCH.
- Note schema, table-driven: whitespace-only, 5000 code points accepted, 5001 rejected, 2501 emoji accepted (a UTF-16 length check would wrongly reject them), `\u0000` and `\u001B` rejected, `\n\r\t` accepted.
- Note edit and clear (body `{ resolution_note: null }`), Save disabled when unchanged.
- The registry test needs no new code beyond the new action ids, and the openapi snapshot already knows the PATCH.

### Risks
- **412 bypass through the live ETag** (finding 5). The mitigation is capturing the ETag at dialog open and at first edit; forgetting this makes the 412 tests pass while the real guard is weak.
- **`setQueryData` with a stale or null ETag** disables saving or loses a guard. Only store when the PATCH ETag is usable.
- **Focus loss** if the action button remounts after the status flips.
- **Nested modals** (AlertDialog on Sheet): verify Escape closes only the dialog, and that the sheet's `onOpenChange` is not triggered by the dialog.
- **A dirty note is lost when the sheet closes** (the URL param is removed). Accepted unless the owner wants a discard guard; see question 2.
- **Shared test helper change** (`json` headers) touches `src/test-utils/api.ts`, used by every feature test. Keep it additive.
- **Over-strict client validation** (e.g. rejecting bidi characters) would block notes the API accepts.
- **The 5000 limit counts code points**, so a JS `.length` check gives false errors.
- **Reopen keeps the note and clears the handler.** Do not touch the note field state on a reopen.
- **PII.** The email must not appear in announcements, dialog bodies, or banners. Keep the existing rule.

### Open questions
1. Should **Clear note** ask for confirmation? AC5 requires confirmation only for Done and Reopen, but clearing destroys data and R9 lists destructive actions. I recommend a small `ConfirmDialog` naming the report. It adds about 20 lines and one test.
2. Should closing the sheet with an unsaved note draft prompt a discard confirmation, or silently discard it (my default, to keep the slice small)?
3. Toast, region only, or both for success? I recommend the persistent region plus a visible inline line, and no toast (finding 8).
4. Is it acceptable to extend `json()` in `src/test-utils/api.ts` with an optional headers argument (shared helper, additive)?
5. Does the PATCH 200 carry `ETag` in a real browser session? The CORS config exposes it (verified in the plan), but no test here can prove it, because `fakeApi` bypasses CORS. This needs one manual check against a real API.

Files: `/home/user/admin-pan/src/features/bug-reports/api/queries.ts`, `/home/user/admin-pan/src/features/bug-reports/components/bug-report-detail-sheet.tsx`, `/home/user/admin-pan/src/features/bug-reports/components/bug-report-detail-sheet.test.tsx`, `/home/user/admin-pan/src/api/client.ts`, `/home/user/admin-pan/src/test-utils/api.ts`, `/home/user/admin-pan/src/components/confirm-dialog.tsx`, `/home/user/admin-pan/src/features/apps/components/app-status-dialog.tsx`, `/home/user/admin-pan/src/features/apps/api/queries.ts`, `/home/user/admin-pan/src/lib/permissions/registry.ts`, `/home/user/mmlabs-online/org-admin-api/app/modules/bug_reports/text.py`.
