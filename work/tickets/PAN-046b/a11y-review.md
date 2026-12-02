# PAN-046b — Accessibility review

## Attempt 1

A11y review, PAN-046b attempt 1. This was a read-only code review of the diff. I did not run axe, a screen reader or the tests.

**Verdict: REWORK. There is one 🔴 (WCAG 3.3.1 / 4.1.3): a failed note validation is silent for keyboard and screen-reader users. Fix that and the sheet is otherwise sound.**

## Findings

🔴 **1. Note validation error is not announced and focus does not move (3.3.1 Error Identification, 4.1.3 Status Messages, R10).**
- `bug-report-note.tsx:74-81` (`save`) sets `fieldError` when `noteSchema` fails. The `<p id=...-error>` at `:132-136` has no `role`, and nothing moves focus to the textarea.
- Focus stays on the Save button, so the error is never announced. A whitespace-only draft over an existing note enables Save (`:174`) and then fails silently ("Enter a note. To remove…").
- `aria-invalid` and `aria-describedby` are correct, but they are only read when the textarea is focused.
- Fix: in `save`, after `setFieldError`, call `areaRef.current?.focus()`. Also give the error paragraph `role='alert'`.
- Also fix the server-side `invalid` path (`failure.kind === 'invalid'`, `:132`). It has the same unannounced paragraph, so focus the textarea or use `role='alert'` there too.
- Add a test that asserts the alert or the focus.

🟡 **2. Save button is `disabled` while the request is pending (`bug-report-note.tsx:173-175`, `mutating`).**
- The button the user just activated becomes disabled while focused, and focus can be lost. After a failure the user lands on `<body>`.
- Use `aria-disabled` plus a guard for the pending state. The `save` handler already guards on `mutation.isPending`. Keep real `disabled` only for the "unchanged" and `stale` cases.
- The same applies to the Cancel button (`:184`), which is disabled while pending.

🟡 **3. Escape and outside-click are silently blocked when the draft is dirty, but the close button still discards it (`bug-report-detail-sheet.tsx:74-75`, `:69`).**
- Esc does nothing and gives no message, while the X button calls `onClose` and drops the draft.
- The guard is inconsistent (2.1.1 / 3.2.4 spirit). Either also guard `onOpenChange` or show a "Discard changes?" confirm. At minimum, announce "Save or cancel the note first".

🟡 **4. Focus after Clear-note dialog cancel goes to Edit note, not the trigger (`bug-report-note.tsx:245-249`, `focusEdit`).**
- On cancel or error, the Clear note button was the trigger, so it is the expected return target (2.4.3).
- Focus on the Edit/Add note button is right after a successful clear. Branch on success vs cancel and restore the Clear button when it still exists.

🟡 **5. Focus restoration relies on `setTimeout(…, 0)` racing the React commit.**
- Sites: `bug-report-note.tsx:49` and `:57` (after `session.stop()` inside an async `onSuccess`), and `bug-report-actions.tsx:101`.
- The Edit button only mounts once the state update commits. In async callbacks the update goes through the scheduler, so the timeout can fire first with `editRef.current === null` and focus is lost.
- Safer: set a "restore focus" flag and focus in `useEffect`, or use `flushSync`. Add a test asserting `document.activeElement` after save.

🟡 **6. The announcement may be missed on success (`bug-report-status-dialog.tsx:78-80`, `:92`; `bug-report-detail-sheet.tsx:86`).**
- The hook `onSuccess` calls `announce(...)` while the modal dialog is still open, and Radix has the sheet (and its live region) `aria-hidden`.
- The text change and the un-hiding land in the same commit, so some screen readers drop it.
- Fix: announce from the dialog's `onClose` path (after close), or render the status region outside the modal subtree, e.g. a portal to `body`.
- The region itself is correct: always mounted, `role=status`, polite.

💭 **7. Char counter `n / 5000` (`bug-report-note.tsx:129-131`) is not live.** That is fine. The over-limit state is only reported on submit, so consider marking the counter `aria-live='polite'` only when it exceeds the limit.

## What works
- The Radix `ConfirmDialog` is used for done, reopen and clear. It names the report (short id, app, date) and is not optimistic.
- A 412 gives a `role=alert` with a Reload button that takes focus (`bug-report-status-dialog.tsx:35-37`). A 403 shows an inline panel.
- `Can` gives disabled controls a visible "Requires admin:…" reason linked via `aria-describedby` (`can.tsx`).
- The missing-ETag and editing reasons are linked to the disabled button (`bug-report-actions.tsx:67-71`).
- The note textarea has a proper `Label`, help text and count in `aria-describedby`, and `dir=auto`.
- The stale-draft alert keeps the draft and shows "Latest saved note".
- The note heading structure (`h3`) and the `dl` field list are semantic.

## Follow-ups
- Run the Playwright axe scan on the sheet in the editing, dialog-open and 412 states once PAN-023 lands.
- Do a screen-reader pass for findings 5 and 6, which depend on timing and can't be proved by reading the code.

Files reviewed (all under `/home/user/admin-pan/src/features/bug-reports/components/`):
- `bug-report-actions.tsx`
- `bug-report-status-dialog.tsx`
- `bug-report-note.tsx`
- `bug-report-detail-sheet.tsx`
- `use-note-edit-session.ts`

## Attempt 2

**PAN-046b a11y review, attempt 2 (read-only code review of commit 2965155; I did not run axe, a screen reader or the tests)**

**Verdict: PASS. The attempt-1 🔴 is fixed and I found no new 🔴 or regression. The 🟡 items 2–6 from attempt 1 are still open and are non-blocking.**

**Attempt-1 🔴 (3.3.1 / 4.1.3): fixed.**
- Client validation, `src/features/bug-reports/components/bug-report-note.tsx:77-81`: after `setFieldError`, `areaRef.current?.focus()` now moves focus to the textarea.
- Server `invalid` path, `bug-report-note.tsx:84-90`: `onError` focuses the textarea when `bugReportActionError(error,'note').kind === 'invalid'`.
- Error paragraph, `bug-report-note.tsx:~139-145`: it now has `role='alert'`. `aria-invalid` and `aria-describedby` were already correct.
- The textarea (`bug-report-note.tsx:117`) is never `disabled`, so the focus calls cannot silently fail.
- `bug-report-note.test.tsx` (+8 lines) asserts `getByRole('alert')` has the expected text and that `document.activeElement` is the textarea, for both the client and the server `invalid` cases. The sheet test adds a PII-absence check for live regions after Mark done (success, 412, 403 and 404).

**Regressions: none found.**
- Focus and `role=alert` together may make some screen readers read the error twice. That is harmless.

**Still open from attempt 1 (🟡, not addressed in this rework):**
- 🟡 2. `bug-report-note.tsx:183-184` and `:194`: the Save and Cancel buttons are `disabled` while pending. Focus can be lost on a failure (2.4.3).
- 🟡 3. `bug-report-detail-sheet.tsx:69-75`: Esc is blocked when the draft is dirty, but the X button discards it.
- 🟡 4. `bug-report-note.tsx:~245`: after Clear-note dialog cancel, focus goes to Edit note, not the Clear button.
- 🟡 5. `bug-report-note.tsx:98` and `:49/:57`, and `bug-report-actions.tsx:101`: focus restoration uses `setTimeout(0)`, which can race the React commit.
- 🟡 6. `bug-report-status-dialog.tsx:78-92`: the success announcement fires while the sheet is `aria-hidden` behind the open dialog, so it may be dropped.

**Follow-ups**
- Run the Playwright axe scan and a screen-reader pass on the sheet once PAN-023 lands. This matters most for 🟡 5 and 6, which depend on timing.
