**ux-architect consult, PAN-046b (done / reopen / note in the detail sheet).** I read the ticket, the "Split proposal" in plan.md, the PAN-046 ux consult, the a11y review, `bug-report-detail-sheet.tsx` and `confirm-dialog.tsx`. I did not read the API client, the registry or the `Can` component. I ran no tests or screen reader.

## Findings
- The detail is a Radix `Sheet`. `DetailBody` is a `<dl>`, then a Description section, then a read-only "Resolution note (staff only)" section. There is no action area yet. The sheet header (`SheetHeader`, `pe-10` for the close button) holds only the title and description.
- The PAN-046 ux consult (items 7, 14–18) assumed a separate detail route. Slice 1 made it a sheet, so those items need adapting. Dialogs now open on top of a modal sheet.
- `ConfirmDialog` already gives most of what is needed:
  - The confirm button is a plain `Button`, so the dialog stays open until the caller closes it.
  - `isLoading` plus `pendingText` fills an sr-only `role=status` region, and Escape and Cancel are blocked while pending.
  - `error` is rendered after `children` and linked to the confirm button via `aria-describedby`. It has no `role=alert`, so the caller must supply one.
  - There is no way to add a second action (Reload) inside the footer. Reload must go inside `error` or `children`.
- The slice 1 a11y review (item 4) found the loading paragraph is silent. It also asks PAN-046b to use `role=status` for results and to announce or move focus on a 412.
- The plan's Reopen copy ("The handler is cleared; the note is kept") comes from API source (`staff_service.py:151-157`). The older ux consult's "who was set as handler" is wrong for reopen.

## Recommendations
**Placement in the sheet (AC1, R4)**
1. Add an actions bar as the first child of the sheet body, above the `<dl>`, not in `SheetHeader`. Put the status badge at its left and one primary button at its right.
   - "Mark done" shows when status is `open`, and "Reopen" when it is `done`. Never show both.
   - The Status row in the `<dl>` stays.
   - Reason: the header is crowded by the close button and is hidden from view when the body scrolls. On mobile the bar stacks.
2. Wrap the button with the registry `Can disable` (`bugReports.markDone` / `bugReports.reopen`). Do not hide it. Keep the reason visible as text under the bar, not only as a tooltip: "Read-only access. Requires admin:bug-reports:write." Disabled buttons are not focusable, so a tooltip alone fails keyboard and touch users. Use `aria-disabled` plus `aria-describedby` to the reason text if the shared `Can` allows it. Otherwise use plain disabled with the visible text.
3. The fail-closed case (no ETag) uses the same visible-text pattern: "Can't save safely. Reload the report." with a "Reload" button. This differs from the read-only text, so the two states don't blur.
4. Place the note editor inside the existing "Resolution note (staff only)" section, after the description.
   - View mode shows the note (or "No note"), with "Edit note" and, if a note exists, "Clear note" buttons.
   - Edit mode swaps in a labelled textarea. The label is "Resolution note", with the helper text "Staff only. Never shown to the reporter."
   - Show a counter "n / 5000" tied to the textarea via `aria-describedby`, but do not make it live on every keystroke. Announce it only when near or over the limit.
   - Buttons are "Save note" and "Cancel". Save is disabled when the trimmed value is unchanged or invalid.
   - Validation errors are linked with `aria-describedby` and `aria-invalid`. A message names the problem: "Use 1 to 5000 characters" or "Remove unsupported control characters".
   - Without write permission, "Edit note" and "Clear note" are disabled and the section shows the same read-only text. The existing note stays readable.
5. "Clear note" is a separate explicit action, as the ux consult said. It sends `resolution_note: null`. Clearing is reversible only by retyping, so give it a `ConfirmDialog` ("Clear the resolution note for bug report {shortId}?", body: "The note will be removed. Mark done and reopen are not affected.") with `destructive` styling. Saving a note stays unconfirmed. This is an owner-visible choice, see open question 1. An empty save must never send `""` or `null`: disable Save on empty input and point to "Clear note".

**Dialog copy (R9, AC2)**
6. Mark done:
   - Title: "Mark bug report {shortId} as done?"
   - Body: "{app_key}, reported {created date}. Status changes to done and you are recorded as the handler." Do not include the description or any email.
   - Buttons: "Cancel" and "Mark done", with the pending text "Marking done…". Use the default (non-destructive) style.
   - Do not combine a note field into this dialog. The plan sends `{status}` only, and the ux consult's merged note was dropped. Add one line of help: "To add a resolution note, save it separately."
7. Reopen:
   - Title: "Reopen bug report {shortId}?"
   - Body: "{app_key}, reported {created date}. Status returns to open. The handler is cleared and the note is kept."
   - Buttons: "Cancel" and "Reopen", with the pending text "Reopening…".
8. Verify "you are recorded as the handler" against API behaviour (open question 3) before shipping it. If unsure, use the neutral "The handler is recorded by the API."

**412 flow (AC2, R9)**
9. In a dialog: keep the dialog open and show, in `error`, a block with `role='alert'`: "This report was changed by someone else. Reload to see the latest, then try again." with a "Reload" button inside the block.
   - Reload refetches the detail, closes the dialog, and moves focus to the action button, whose label may have changed.
   - Announce the result via the status region, e.g. "Bug report {shortId} reloaded. Status is now done."
   - If the reloaded status already equals the intended one, close without a retry prompt.
   - Because the confirm button's `aria-describedby` points at the error, the 412 text is read when focus lands on it. After the 412, move focus to the Reload button so it is not missed.
10. In the note editor: keep the textarea and draft untouched, and show the same `role=alert` banner above it with "Reload". Reload refetches the detail but must not replace the draft. Show the latest server note in a read-only block, labelled "Latest saved note", beside or under the draft so the user can copy from it. After reload, the baseline for "unchanged" becomes the new server note. If the draft equals it, Save is disabled. A second Save after reload sends the new ETag.
11. Other failures use the same banner pattern, with a message from the API envelope: 403 ("You no longer have permission to change bug reports." Disable the controls after it), 404 ("This bug report no longer exists." Replace the sheet body with the existing gone state and invalidate lists), 422, and 5xx or network ("Couldn't save. Try again." with the draft kept and no auto-retry). Controls stay in place and drafts are kept on every failure.

**Announcements and focus (R10, AC3)**
12. Add one persistent `role='status'` region in the sheet body, rendered from first paint, not mounted together with its text. Persistent regions are announced more reliably than newly mounted ones. Messages: "Bug report {shortId} marked done.", "…reopened.", "Note saved.", "Note cleared." Also fire a sonner toast for sighted users, but the status region is the primary announcement. Clear the text after a few seconds, or on the next action, so identical messages are announced again.
13. The 412 and other errors use `role='alert'` in the dialog or banner. The success path uses status only. Do not announce both.
14. Focus handling:
    - After a dialog closes on success, Radix returns focus to the trigger. Since the button label flips (Mark done to Reopen), confirm that the same DOM element or its replacement receives focus. If the button is re-rendered as a new element, focus the new one explicitly in an effect.
    - After Save note: focus returns to "Edit note", which stays mounted.
    - After Clear note: focus goes to "Edit note" (or the textarea's "Add note" button if the label changes).
    - After Cancel in the editor: focus returns to "Edit note".
15. Fix the slice 1 silent loading state while here: use `role='status'` on "Loading bug report…". It is a one-line change but is out of the PAN-046b plan, so record it in the plan if the planner agrees (R7).
16. Update the sheet's description line (`created_at`) only on data changes, not live. The Status badge and Updated rows come from the refreshed detail, so they change automatically after the mutation. The `<dl>` itself needs no announcement.

**Read-only state (AC1)**
17. A user with read but not write sees all data. All three controls are disabled with the visible text from item 2, and no PATCH is possible. The text is not an `alert`. It is static text.
18. If the registry's `source` is `unknown` (plan item "unknown source + PATCH 403 handled inline"), the controls stay enabled. A 403 then shows the inline message from item 11 and disables the controls for the rest of the session of the sheet.

## Risks
- A modal dialog inside a modal sheet: the Escape key closes only the top layer in Radix, but test it. A confirm dialog's focus return goes to the button inside the sheet. If the sheet's `onCloseAutoFocus` logic interferes, focus could jump to the list opener.
- A stale status on the button: with two staff members, one sees "Mark done" while the report is already done. The API probably answers 412 (ETag changed) or a no-op. The 412 flow above handles it, but state in the tests that the second case (already in the target status, API returns 200) is treated as success with the normal announcement.
- Mid-edit invalidation: after a done or reopen success, the detail query refetches (`setQueryData` per the plan). The note draft in the editor must live in local state outside the query data, so a refetch does not reset it. After a done or reopen success the note's server value is unchanged, so the baseline stays the same.
- ETag changes after every successful PATCH. Two quick actions (done, then note) must use the ETag from the last response. The plan's `setQueryData({report, etag})` covers this. Test: done, then save note, and check the second `If-Match` equals the first response's ETag.
- Counting characters: "1–5000 characters" must match the API (code points vs UTF-16 units). Emoji could be counted differently in zod `.length`. Pick one rule with the api-platform consult, and show the counter with the same rule.
- The trim rule: the plan says zod trims. If the API does not trim, a note of only whitespace is rejected by the UI but would have been accepted by the API. This is the safe direction. Note the trimmed value is what gets sent, so the saved text can differ from what was typed (leading and trailing whitespace is lost).

## Open questions
1. Should "Clear note" have its own confirmation (my recommendation), or only a button (the ticket says only "edit and clear")? Also confirm that an empty save is not allowed and clearing must be the explicit action.
2. Is the note meant to be written at the moment of marking done (the old ux consult) or only separately (the plan: `{status}` only)? The plan's design is simpler and avoids a two-field PATCH, but costs staff one extra step. Owner preference?
3. What exactly does the API record on done: the caller as handler? On reopen, is the handler cleared and the note kept (per `staff_service.py:151-157`)? The dialog copy depends on it.
4. Does PATCH with the same status return 200 as a no-op, or an error (409 or 422)? This decides how the stale-button case is shown.
5. Character count rule: code points, or UTF-16 units? Does the API trim?
6. Does the shared `Can disable` support `aria-describedby` and visible reason text, or only a tooltip? If only a tooltip, add visible text around it.
7. Should the success toast be a sonner toast plus the status region (the plan), or only the status region? A toast sits outside the dialog and sheet focus trap, which can be announced twice by some screen readers. Test with a screen reader if possible.
