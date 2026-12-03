# PAN-048b — Accessibility review (WCAG 2.2 AA)

## Attempt 1

Accessibility review, PAN-048b attempt 1, WCAG 2.2 AA. This was a code read only. I did not run axe, Playwright or a screen reader. I read the diff of `src/features/releases/` and the shared `src/components/confirm-dialog.tsx`.

**🔴 Blockers: none.** I found no A or AA failure in the changed code.

**🟡 Should-fix**
1. `src/features/releases/components/release-detail-sheet.tsx` (the `onOpenChange` handler, about lines 128-133): cancel focus return uses `setTimeout(() => deleteButton.current?.focus(), 0)`. This is a timing race (WCAG 2.4.3 Focus Order). Radix's AlertDialog already restores focus to the element that was focused when it opened, which is the Delete button. The timeout is redundant, and on some paths it can run after the sheet or button has unmounted, so focus drops to `<body>`. Fix: drop the timeout and rely on Radix. If you keep an explicit restore, use `onCloseAutoFocus` on the dialog content with `e.preventDefault()` and then `deleteButton.current?.focus()`. This needs a prop on `ConfirmDialog`. Add a test that `document.activeElement` is the Delete button after Cancel and after Escape.
2. `src/features/releases/components/release-delete-dialog.tsx:~89-97` together with `src/components/confirm-dialog.tsx:71`: the error container is a plain `<div id>`. The 403 branch renders `ForbiddenPanel variant='inline'`, and I did not verify that it has `role='alert'` or `role='status'`. The other branch has `role='alert'`. If the panel has no live role, a screen reader user who presses Delete and gets a 403 hears nothing. The text is only reachable through `aria-describedby` on the confirm button (WCAG 4.1.3 Status Messages). Fix: confirm the panel announces, or wrap it in `role='alert'`.
3. `src/features/releases/components/release-detail-sheet.tsx:~349-355`: the Delete button uses `variant='outline'` with `text-destructive`. Confirm that the destructive token on the sheet background is at least 4.5:1 in both light and dark themes (WCAG 1.4.3). The same check applies to the focus ring (1.4.11, 3:1). I could not measure this from code.

**🟢 Notes (good patterns, keep them)**
- `release-delete-dialog.tsx` and `confirm-dialog.tsx` use Radix `AlertDialog`, which gives `role='alertdialog'`, a focus trap, and a title and description. The title, the description and the named target (app, environment, version) are all present, so the confirmation is explicit (R9, 3.3.4).
- The target label wraps the version in `<bdi>` and uses `break-all`, so long versions don't overflow at 400% zoom.
- During the pending state, `confirm-dialog.tsx:58-60` blocks Escape. Cancel and Confirm use `aria-disabled` and stay focusable. An sr-only `role='status'` region announces "Deleting…", and the confirm label changes to match. This is good (4.1.3).
- Errors are linked to the confirm button with `aria-describedby`. The error copy is fixed text, never server messages.
- Toasts come from sonner (live region) with plain-text content and a named target. The success and already-deleted messages differ.
- Focus after a successful delete: `src/features/releases/index.tsx:~114-125` moves focus to the `#releases-all-heading` h3, which has `tabIndex={-1}`, via `onCloseAutoFocus` with `preventDefault`. That is a sensible target, because the opener row is gone. `index.tsx:60-79` removes the query only after the sheet closes, which avoids a flash of "no longer exists" to screen readers.
- The Delete control is a real `<button>` inside `<Can>`. When the user lacks permission it is hidden, and the API 403 is still handled (R4).

**Follow-ups**
- Add a test that focus lands on the Delete button after Cancel and after Escape, and on the heading after a successful delete.
- On a successful delete, the dialog unmounts and the sheet closes in the same tick. The dialog's focus restore targets the Delete button, which is unmounting, and the sheet's `onCloseAutoFocus` then sets the heading. This should work, but verify it manually with a screen reader (VoiceOver or NVDA). The check should also confirm that the toast is announced.
