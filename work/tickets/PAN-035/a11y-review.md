# PAN-035 — accessibility review

## Attempt 1

**Findings (WCAG 2.2 AA, static review of the diff and `src/features/users/components/assign-pickers.tsx`; I ran no axe or screen-reader checks)**

No 🔴 blockers. No 🟡 should-fix items. Four 💭 notes.

- ✅ **Hint (1.3.1, 3.3.2, 4.1.2).** The hint "Enter the full email address." is always visible text in a `<p id={hintId}>` (assign-pickers.tsx:146-150). `useId` gives it a unique id. It is the first id in `aria-describedby` (113-117), ahead of the error id and the "unavailable" reason id. The new test asserts `toHaveAccessibleDescription('Enter the full email address.')`. When the "Choose a user." error is present, the description reads "Enter the full email address. Choose a user."
- ✅ **Empty state (4.1.3).** "No account with this email." renders inside `<p role='status'>` (198-201). It is plain text, not colour-only, and uses muted-foreground like the existing states. It does not echo the typed email.
- ✅ **422 fixed copy (3.3.1, 3.3.3, 4.1.3).** The text is in `<p role='alert'>` (183-186). It names the problem and the fix: "This email can't be searched. Enter the full address, up to 254 characters." It never shows server text, which the test asserts. The destructive text colour is the same token the existing error/`error` paragraphs use. I did not measure its contrast.
- ✅ **No Retry on 422.** The 422 branch is checked before the generic branch (183 versus 187-193), so no Retry button renders. A 422 is a validation problem, and re-sending the same input cannot succeed. Non-422 errors keep "Couldn't search." plus Retry, and the new test covers that.
- ✅ **maxLength.** `maxLength={PICKER_EMAIL_MAX_LENGTH}` (254) goes through to the `<Input>` (118). A drift test ties it to the OpenAPI value. The 422 copy states the same limit.
- ✅ **Keyboard (2.1.1, 2.4.3, 2.4.7, 2.5.3).**
  - The explicit Choose step is still a native `<Button type='button'>` inside `<li>` (210-221), so Tab reaches it and Enter or Space activates it.
  - Its accessible name is "Choose <email>", which starts with the visible "Choose" and satisfies label-in-name.
  - Focus moves to "Change" after selecting (216, 95), and back to the input after Change (171, 96).
  - Enter in the input searches (126-131). The Search button uses `aria-disabled` rather than `disabled`, so it stays focusable.
  - With exact match there is at most one row, and it is still not auto-selected. This matches the test and the explicit-choice rule.

**💭 Notes (no change needed for this ticket)**
1. assign-pickers.tsx:183-186. The 422 `role='alert'` paragraph is not linked to the input. There is no `aria-invalid` and no `errorId`, because `error` is the parent's field error. It is still announced as an alert and sits right under the field, so 3.3.1 is met. Optionally add the alert's id to `aria-describedby` so the message is also read when the user returns to the input.
2. 195, 199, 184. The `status` and `alert` nodes are mounted together with their text. Some screen readers announce regions inserted this way unreliably. This is the pre-existing pattern, so for a stronger guarantee keep one persistent empty `role='status'` container and swap its text.
3. 118. `maxLength` truncates a longer paste silently. Nobody can enter more than 254 characters, and a valid address never exceeds that, so this is acceptable. The result would be "No account with this email.", and the hint and 422 copy already state the limit.
4. 108-120. The input is plain text with `autoComplete='off'`. Adding `type='email'` (or `inputMode='email'`) would help mobile keyboards. Skip `type='email'` if the browser's own validation bubbles are unwanted, since the Enter handler already prevents default.

**One-line summary:** The new hint, the "No account with this email." status, the 422 alert with no Retry, maxLength and the keyboard-reachable Choose step all meet WCAG 2.2 AA, with zero 🔴/🟡 findings and four optional 💭 notes.
