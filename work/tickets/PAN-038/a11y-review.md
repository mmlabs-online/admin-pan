# PAN-038 accessibility review (accessibility-auditor)

## Attempt 1

Diff read only; axe, e2e and a screen reader were not run. Result: no 🔴 blockers, two 🟡.

**🟡 1. Focus return can fail when the opener is a button that never took focus**
- WCAG 2.4.3 Focus Order, and 2.4.11 in spirit.
- `users-provider.tsx` `openView`: `openerRef.current = document.activeElement`.
- Safari and Firefox on macOS don't focus a `<button>` on click. `activeElement` is then `<body>`, which is always connected. `onCloseAutoFocus` then calls `preventDefault()` and `body.focus()`, which does nothing, so focus is lost.
- Fix: have `UserAccessCell` pass the element itself, `onClick={(e) => openView(user, 'roles', e.currentTarget)}`, and store that; or call `e.currentTarget.focus()` before opening. Don't read `document.activeElement`.
- Keyboard-only users are unaffected (Enter and Space focus the button).

**🟡 2. No fallback when the opener has been unmounted by close time**
- WCAG 2.4.3.
- Assigning or revoking a role in the sheet now invalidates `usersKeys.lists()`.
- If that drops the row to 3 chips or fewer, or to "No roles", the "+N more" button disappears. `opener?.isConnected` is then false, and `onCloseAutoFocus` falls through to Radix's default. Radix has no trigger to restore, so focus lands on `body`.
- Fix: when the opener is gone, focus a stable target (the row's actions menu button, or the table/page heading with `tabIndex=-1`). Add a test for the revoke-then-close path.

**💭 Notes (no fix required)**
- **Chip cell.** Chips are `<ul><li>` with text-only labels: role, scope, "· app disabled". Nothing relies on colour alone (1.4.1 pass).
  - Tailwind's `list-none` drops list semantics in Safari/VoiceOver; add `role='list'` to the `<ul>` if the item count should be announced.
  - The "—" placeholder is `aria-hidden` with sr-only "Access not available". Good.
- **"+N more" button.** Accessible name "+2 more, show all access for <email>"; visible text is a prefix, so 2.5.3 passes. Real `<button>`, Enter and Space work. No-permission fallback is plain text, correct. Confirm a `link` variant at `size='sm'` in a wrapped cell meets the 24px target size (2.5.8).
- **Opening focus.** `onOpenAutoFocus` moves focus to the "Roles" `h3` (`tabIndex=-1`), rendered regardless of query state. Works. Users without `roles.viewAssignments` get Radix's default focus, fine. Check the `h3` has a visible focus indicator (2.4.7).
- **Table semantics.** The new column uses `DataTableColumnHeader` and a real `<th>`; sorting disabled, no stray sort control. `whitespace-normal` and `min-w-48 max-w-80` allow reflow. Check no horizontal clipping at 200% and 400% zoom (1.4.4, 1.4.10).
