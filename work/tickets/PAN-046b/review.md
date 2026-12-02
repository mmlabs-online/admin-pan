## Attempt 1 — 2026-12-02
Verdict: PASS

### Checks (run by reviewer)
- pnpm typecheck: clean (`tsc -b`, exit 0)
- pnpm lint: clean (no output from `eslint .`)
- pnpm format:check: "All matched files use Prettier code style!"
- pnpm test (`PLAYWRIGHT_CHROMIUM_PATH=/opt/pw-browsers/chromium`): Test Files 138 passed (138), Tests 1278 passed (1278). This matches impl-log.md. The "act(...)" console noise comes from the test environment and does not fail anything.
- pnpm build: "built in 1.71s"
- pnpm e2e: not planned

### Acceptance criteria
- [x] AC1: done, reopen and note need `admin:bug-reports:write`. Without it the controls are disabled with a reason, and a 403 is handled inline. Evidence:
  - `src/lib/permissions/registry.ts`: `bugReports.markDone`, `bugReports.reopen` and `bugReports.editNote` each map to `perm('admin:bug-reports:write', 'PATCH /api/v1/bug-reports/{report_id}')`.
  - `bug-report-detail-sheet.test.tsx › read-only user: data shown, write controls disabled with a linked reason, no PATCH`: the `aria-describedby` target text is "Requires admin:bug-reports:write", and there is no textarea.
  - `› unknown permission source + PATCH 403 …`.
  - `bug-report-status-dialog.test.tsx › 403: inline forbidden panel…`.
  - `bug-report-note.test.tsx › 403 on Save: inline forbidden panel, draft kept`.
- [x] AC2: confirmation names the report, the update is not optimistic, `If-Match` is sent, a 412 keeps the note and offers Reload, and with no ETag no PATCH is sent. Evidence:
  - `bug-report-status-dialog.test.tsx`: `open report: title names the report…`, `Cancel sends no request`, `while the PATCH is held: … badge unchanged, one request`, `sends the ETag captured at open, not a later one`, `412: stale alert, focus on Reload; … next confirm sends the new ETag`.
  - `bug-report-note.test.tsx › 412 on Save keeps the draft; Reload shows the latest note; Save then sends the new ETag`.
  - `queries.test.tsx › sends exactly one If-Match and body %j` and `› etag null/'*'/'W/"1"' rejects with precondition_missing and sends nothing`.
  - `etag.test.ts`.
  - `bug-report-detail-sheet.test.tsx › GET without a strong ETag (weak=false/true): write controls disabled, no PATCH, Reload recovers`.
  - `src/api/etag.ts`: `ifMatchHeader` throws before any request.
- [x] AC3: list and detail are invalidated and the result is announced. Evidence:
  - `queries.test.tsx › success writes the response and its new ETag, then refetches`: `invalidateQueries({ queryKey: bugReportsKeys.all })`.
  - `bug-report-status-dialog.test.tsx › confirm: … announced, focus on Reopen` and `› reopen end to end`.
  - `bug-report-note.test.tsx`: "Note saved." and "Note cleared." appear in the persistent `role=status` region.
- [x] AC4: the note can be edited and cleared (`null`), with 1–5000 characters and no control characters except newline, return and tab. Evidence:
  - `data/note-schema.ts` (code-point count, C0/DEL/C1 and lone surrogates rejected) and `note-schema.test.ts`.
  - `bug-report-note.test.tsx`: `Add note … Save sends the trimmed note only`, `Save is disabled while unchanged; a blank draft shows the field error…`, `5001 emoji is rejected locally, 5000 is sent`, `Clear note: confirmation names the report; Cancel sends nothing; confirm sends null`, `422: fixed field error…`.
- [x] AC5: tests for done, reopen, note edit and clear, 412, PATCH 404, 403, the read-only user and missing ETag → no request. Each one is listed above. For PATCH 404, see `bug-report-status-dialog.test.tsx:153` and `queries.test.tsx › 412 does not invalidate; 404 and network errors do`.

### Scope
- Every changed `src/` file is in the plan's file list, apart from these:
  - `queries.test.ts` was renamed to `.tsx` because of JSX. The plan lists this file, so the rename is fine.
  - `components/test-fixtures.tsx` (test support) and `components/use-note-edit-session.ts` (split out for `react-refresh/only-export-components`). Both are justified under `Out-of-plan files`.
- No new dependencies.
- Deviations from the plan are recorded in impl-log: `useState` instead of react-hook-form, derived stale detection, and four planned tests not written. The first two do not change behaviour against the ACs. The four missing tests are covered under Issue 1.

### Issues
#### Issue 1 — 🟡 should-fix — test gaps against the plan's test list
- **Where**: `src/features/bug-reports/components/bug-report-detail-sheet.test.tsx`, `bug-report-note.test.tsx`
- **Expected**: The plan's tests exist for these cases: "no-op 200 (same status) is announced like a change", "a failed background refetch then a successful retry keeps the draft", and "base ETag is captured at Edit note: the PATCH carries it, not a later one".
- **Actual**: These tests are missing. impl-log says so openly. The draft surviving a body swap (session held above the `queryView` switch) is the reason the session lives in the sheet, and no test asserts it.
- **Fix instruction** (if a later attempt touches this area): add these tests to `bug-report-note.test.tsx`:
  1. Open the editor and type a draft. Make the next GET return 500 and invalidate the detail. Then return 200 with the same ETag and click Retry. Expect the textbox value to be the draft.
  2. Start the edit with ETag "1". Refetch with an unchanged report. Save. Expect If-Match "1".

  This does not block. AC2's "412 keeps the typed note" is already proven by the 412 test.

#### Issue 2 — 🟡 should-fix — PII test covers one error path only
- **Where**: `bug-report-detail-sheet.test.tsx:338`
- **Expected** (plan): PII markers are absent after success, 412, 403 and 404 on each action.
- **Actual**: Only the 503 path of Mark done is checked. Note that the markers in this test (`alice@example.com`, `Alice`, `Line one`) are not the fixture's markers (`NAME-MARKER`, `DESCRIPTION-MARKER`). Only `NOTE-MARKER` matches what `makeReport` would seed, and this test uses `report()` from the slice-1 file.
- **Fix instruction**: Turn the test into `it.each` over success, 412, 403 and 404. Use `makeReport` markers, and include toasts and `document.title`. The copy is fixed text (`data/errors.ts`), so this is about pinning the behaviour, not a known leak.

### Rules R1–R11
No violations found.
- R1/R2:
  - Headers are read and built only in `src/api/etag.ts`.
  - The PATCH goes through `api.PATCH` with generated `paths`/`components` types, and the body is checked against `BugReportUpdate` with `satisfies`.
  - No `fetch` outside `src/api/`.
- R3: The ETag and the draft live only in the query cache or component state. `setQueryData` runs only if the key still exists (tested: "does not recreate the detail key when the cache was cleared mid-flight").
- R4: Covered by the registry, `<Can disable>` and the inline 403. The global 403 refresher still runs with `handlesOwnErrors` (`src/lib/query-client.ts:59`, existing test `query-client.test.ts:128`).
- R5:
  - Fixed error copy; the server `message` and `details` are never rendered (422 test with an echoed input).
  - Titles and announcements carry only the short id, app key and date.
- R6: The note is rendered with `toPlainText`. There is a test for HTML and bidi characters.
- R9:
  - Confirmations name the report.
  - `retry: false` and no `onMutate`.
  - Errors are shown in the dialog.
  - `bugReportsKeys.all` is invalidated on success, 404 and unknown outcomes.
  - The in-flight ref and `useIsMutating` guard against double submits.
- R10:
  - Labelled textarea, with the counter and error linked through `aria-describedby`/`aria-invalid`.
  - Visible reasons are linked to the disabled controls.
  - The `role=status` region is persistent, and the loading text has `role=status`.
  - Focus returns to the action buttons (tested).

### Security / a11y blockers
None were given to the reviewer. No `security-review.md` or `a11y-review.md` was in the ticket folder at review time.

### Nits (do not block)
- `bug-report-status-dialog.test.tsx:153`: the name says "the sheet shows its gone state", but the stateful fake still answers the follow-up GET with 200. The visible text is the dialog alert, not the sheet's gone branch. Rename the test, or make GET return 404 after the PATCH.
- `bug-report-note.tsx:306`: Reload in `ClearNoteDialog` closes the dialog but announces nothing. The status dialog announces "Bug report {shortId} reloaded.", so the two behave differently.
- `bug-report-note.tsx:137`: after an unconfirmed note save that the server actually applied, the refetch changes the ETag. The "changed since you started editing" banner then replaces the "couldn't confirm" copy. This is acceptable (the draft is kept and Reload works), but the copy is slightly misleading for the user's own write.
- If a background refetch fails while a status or clear dialog is open, the body switches to the error branch and unmounts the dialog. The mutation result still lands in the cache.

### Follow-ups (out of scope)
- admin-pan: confirm before discarding the draft when the sheet is closed with a dirty note.
- admin-pan: move `isUnknownOutcome` from `features/apps/data/errors.ts` to `src/lib/`.
- org-admin-api: treat a present-but-blank `If-Match` as 412/428 instead of unconditional, and list `ETag` in the 412 OpenAPI headers.
- deployment / org-admin-api: Cloudflare "Respect Strong ETags" or `Cache-Control: no-transform` on versioned resources. Before release, check manually that the deployed GET exposes a strong ETag (ADR 0009).

### Security / a11y blockers (added by orchestrator)
The reviewer's PASS becomes **REWORK** because `a11y-review.md` (Attempt 1) has a 🔴:
- **Note validation error is not announced and focus does not move** (WCAG 3.3.1 / 4.1.3, R10). `bug-report-note.tsx:74-81` sets `fieldError` on a failed `noteSchema`, but the error `<p>` (`:132-136`) has no `role` and focus stays on Save, so keyboard and screen-reader users get no feedback. The server-side `invalid` path (`failure.kind === 'invalid'`) has the same problem. Fix: focus the textarea after setting the error and/or give the error `role='alert'`; add a test asserting the alert or focus.

## Attempt 2 — 2026-12-02
Verdict: PASS

### Checks (run by reviewer)
- pnpm typecheck: clean (`tsc -b`, exit 0)
- pnpm lint: clean (`eslint .`, no output)
- pnpm format:check: "All matched files use Prettier code style!"
- pnpm test (`PLAYWRIGHT_CHROMIUM_PATH=/opt/pw-browsers/chromium`): Test Files 138 passed (138), Tests 1282 passed (1282). This matches impl-log.md Attempt 2 (+4 tests from the new PII `it.each`).
- pnpm build: "built in 964ms"
- pnpm e2e: not planned

### Acceptance criteria
AC1–AC5: evidence from Attempt 1 still holds. The rework commit (2965155) touches only `bug-report-note.tsx` and two test files, and every test named in Attempt 1 still passes.
- [x] AC1 (write permission, disabled with reason, 403 inline): unchanged, see Attempt 1.
- [x] AC2 (confirmation, not optimistic, If-Match, 412 keeps note + Reload, no ETag means no PATCH): unchanged. The per-call `onError` added at `bug-report-note.tsx:83-91` only moves focus. It still sends `s.baseEtag` and adds no retry.
- [x] AC3 (invalidate + announce): unchanged.
- [x] AC4 (edit/clear note, 1–5000 chars, control chars rejected): unchanged. The validation error is now also announced (see below).
- [x] AC5 (tests for all states): unchanged, plus new tests for the a11y fix and the PII check.

### Issues
#### Issue 1 — 🟡 should-fix (non-blocking) — the new PII `it.each` may check before the outcome renders
- **Where**: `src/features/bug-reports/components/bug-report-detail-sheet.test.tsx:375-377`
- **Expected**: The live regions, toasts and title are read after the outcome renders (success announcement, 412 alert, 403 panel, 404 alert).
- **Actual**: The test waits for `patches().length + gets().length > 1`. The initial GET plus the PATCH meet that as soon as the request is sent, so the check can run before the result renders and pass trivially. The copy is fixed text (`data/errors.ts`), so this is about test strength, not a known leak.
- **Fix instruction** (if this area is touched again): before collecting `live`, wait for each case's visible result, e.g. `expect.element(screen.getByRole('alert'))` for 412/404, the forbidden panel text for 403, and the status-region text for success.

#### Carried from Attempt 1 (still open, non-blocking)
- Issue 1 (three extra note tests) is not done; impl-log lists it under "Not done".
- appsec Attempt 2 🟡: the status-dialog test that refetches while the dialog is open and checks `If-Match: "1"` is not added. impl-log points to `bug-report-status-dialog.test.tsx › sends the ETag captured at open, not a later one`, which covers the captured-ETag behaviour.

### Rules R1–R11
No violations found. The rework adds no HTTP, storage or URL state. The new `role='alert'` paragraph renders only fixed zod or `data/errors.ts` copy as React text (R5/R6). The 422 test still asserts that server text is absent.

### Security / a11y blockers
The Attempt 1 blocker is fixed: **note validation error not announced and focus not moved** (WCAG 3.3.1 / 4.1.3, R10).
- Client validation: `bug-report-note.tsx:78-81` calls `areaRef.current?.focus()` after `setFieldError`.
- Server `invalid` (422): `bug-report-note.tsx:85-89` uses a per-call `onError` that focuses the textarea when `bugReportActionError(error, 'note').kind === 'invalid'`.
- `bug-report-note.tsx:139-145`: the error `<p>` has `role='alert'`. `aria-invalid` and `aria-describedby` are unchanged and correct.
- Tests: `bug-report-note.test.tsx` blank-draft test (`:48-51`) and 422 test (`:155-158`) assert the `role=alert` text and that `document.activeElement` is the textarea. Both pass.
- `a11y-review.md` Attempt 2: PASS, no 🔴. `security-review.md` Attempt 2: PASS, no 🔴.

### Nits (do not block)
- Attempt 1 nits still apply (404 test name, no announcement on ClearNoteDialog Reload, unconfirmed-save banner copy, dialog unmount when a refetch fails).
- Some screen readers may read the field error twice, from focus plus `role=alert`. This is harmless.

### Follow-ups (out of scope)
- The a11y Attempt 1/2 🟡 items 2–6: Save/Cancel `disabled` while pending, Esc guard vs the X button, focus after Clear-note cancel, `setTimeout(0)` focus restoration, and the success announcement while the sheet is `aria-hidden`.
- Same as Attempt 1: discard-draft confirmation, move `isUnknownOutcome` to `src/lib/`, org-admin-api blank `If-Match` → 412/428 and `ETag` on 412 in OpenAPI, Cloudflare strong-ETag check before release.
