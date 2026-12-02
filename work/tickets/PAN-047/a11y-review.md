# PAN-047 — Accessibility review

## Attempt 1

A11y review, PAN-047 attempt 1 (WCAG 2.2 AA). This was a code read only. I did not run axe, a screen reader or a zoom test.

**Findings**

No 🔴 blockers.

🟡 1. Retry loses focus (2.4.3 Focus Order).
- Where: bug-report-attachments.tsx:97-101, with use-attachment-viewer.ts:44.
- Problem: clicking "Retry" calls `view(a)`, which sets the slot to `loading`. That unmounts the alert block and the Retry button, so focus falls to `<body>`. A keyboard user is dropped at the top of the sheet.
- Fix: after retry, move focus back to the row's toggle button. Give the toggle a ref, or look it up by `data-attachment-id`, and call `.focus()` in `onClick`. Alternatively keep the Retry button mounted and `aria-disabled` while loading. The existing focus test (test.tsx:250) only covers toggle open and hide, not retry. Add a retry-focus assertion.

🟡 2. The status messages are unreliable for screen readers (4.1.3 Status Messages).
- Where: bug-report-attachments.tsx:77-78, 79-87, 95-102.
- Problem: `<p role='status'>Loading image…</p>` is mounted together with its text. Many screen readers skip live regions that are inserted already filled. Nothing announces the `ready` state, so the image just appears.
- Fix: keep one always-mounted visually-hidden `<div role='status' aria-live='polite'>` per section. Set its text to "Loading image 2…", then "Image 2 loaded", then clear it. The same region could carry error text, but the visible `role='alert'` can stay.

🟡 3. The toggle's name changes and `aria-expanded` also changes (4.1.2 Name, Role, Value).
- Where: bug-report-attachments.tsx:46-50, 63, 67.
- Problem: the name goes "View image 1…" → "Cancel loading image 1" → "Hide image 1" while `aria-expanded` flips. Screen readers announce both changes, which is double and confusing. During loading, `aria-expanded=true` is also announced for a panel that holds no content yet.
- Fix: keep a stable name, e.g. "Image 1 of 3 (PNG, 12 KB)", and let `aria-expanded` carry the state. If the cancel semantics matter, keep "Cancel loading" only while loading, and set `aria-expanded` to true only once the panel has content. The name must still contain the visible text (2.5.3). It does today because the name is the visible text.

🟡 4. Reflow risk at 400% zoom or a 320px viewport (1.4.10 Reflow).
- Where: bug-report-attachments.tsx:55 and 60-68.
- Problem: the row is `flex justify-between` with no wrap. The shadcn Button has `whitespace-nowrap shrink-0` (button.tsx:7). The label "View image 1 of 3 (JPEG, 120 KB)" plus the "JPEG · 120 KB" span can overflow the sheet horizontally.
- Fix: add `flex-wrap` to the row div. Also let the button wrap with `h-auto whitespace-normal` and add `min-w-0`.

**Verified OK**
- Images start collapsed and nothing loads until the user asks.
- Toggle buttons are native `<button>` elements, so they are keyboard reachable with Enter and Space. Focus stays on the toggle after open and hide (test.tsx:250-263).
- `size='sm'` buttons are about 32px, which passes 2.5.8 target size.
- The `<img>` has a non-empty `alt` that names its position, type and size: "Attachment n of N, PNG image, size". The content is user-supplied, so a richer description isn't possible. The word "image" in it is redundant (💭, trivial).
- The `aria-controls` id is only set while open, and only one panel is open at a time, so ids are unique.
- The forbidden state uses `role='alert'` (forbidden-panel.tsx:28). The inline variant has no retry, which is correct for a 403.
- Unsupported types show text instead of a control, so there are no dead buttons.
- The heading structure is fine. The sheet title is the first heading, `h3 Images` sits beside `h3 Description`, and it is a labelled `<section>`.
- Focus ring is inherited from the Button's `focus-visible:ring`.

**Follow-ups**
- Add a test that focus is not lost after Retry, and a test for the status announcement.
- Run `@axe-core/playwright` on the open sheet once PAN-023 lands.
- The sheet closing while an image is open is handled by unmount cleanup. Check that focus returns to the table row trigger (existing sheet behaviour, outside this diff).

**Verdict:** REWORK-optional. There are no WCAG blockers, but fix 🟡 1 and 2 (focus loss on Retry, unannounced loading and ready states) before merge, and 🟡 3 and 4 as should-fix.

## Attempt 2

PAN-047 a11y review, attempt 2 (commit d1ccfb6). This was a code read only. I did not run axe, a screen reader or a zoom test.

**Attempt-1 findings**
- 🟡1 Retry focus (2.4.3): fixed. bug-report-attachments.tsx:107-113 moves focus to the row's `[aria-expanded]` toggle before `view(a)`. The toggle stays mounted during loading. test.tsx:216-219 asserts the focus. The inline forbidden panel has no Retry button (forbidden-panel.tsx:26-34 ignores `onRetry`), so the `onRetry={() => view(a)}` prop passed at line 99 does nothing and creates no focus problem.
- 🟡2 Status region (4.1.3): fixed. bug-report-attachments.tsx:39-45 is an always-mounted `role='status'` `sr-only` div. It reads "Loading image…", then "Image loaded", then clears. The visible loading `<p>` is `aria-hidden`, so there is no double announcement. Errors still use `role='alert'`. The text does not name the image number, which is a minor 💭 and not a blocker.
- 🟡3 Name change plus `aria-expanded` (4.1.2): not changed. The name still goes "View image…" → "Cancel loading image n" → "Hide image n" (lines 53-57) while `aria-expanded` flips. `aria-expanded` is also true during loading, before the panel has content. This is still 🟡 should-fix, and it is not a WCAG fail because the name stays equal to the visible text.
- 🟡4 Reflow (1.4.10): partly fixed. The row now has `flex-wrap gap-2` (line 62), so the meta text and the button wrap onto separate lines. The button is still `whitespace-nowrap shrink-0` (button.tsx:7). The label "View image 1 of 3 (JPEG, 120 KB)" is about 250px wide. That is borderline at a 320px viewport inside the sheet padding. A longer label such as "Cancel loading image 12" is shorter, so only the idle label matters. This is 🟡. Add `h-auto whitespace-normal text-left` to the toggle, or confirm at 320px.

**New findings:** none. No 🔴.

**Follow-ups**
- Add axe on the open sheet once PAN-023 lands.
- Run a manual check at 320px width.

**Verdict:** PASS with 🟡. There are no WCAG blockers. The two attempt-1 should-fix items (1 and 2) are resolved. 🟡3 and 🟡4 remain as non-blocking polish.
