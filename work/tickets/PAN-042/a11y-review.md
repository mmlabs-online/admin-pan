# PAN-042 accessibility review (accessibility-auditor)

## Attempt 1

No 🔴 findings and no 🟡 findings introduced by this diff. Code read only; axe, Playwright and a screen reader were not run.

The diff changes only the data layer: the `POST /users/search` body builder in `queries.ts`, the permission registry entry, the route comment, tests and e2e. `users-table.tsx` and `src/components` are untouched, so the rendered DOM, roles, labels and focus behaviour are identical to before.

States checked in `users-table.tsx` (unchanged):
- **Search:** the input has `aria-label` (toolbar.tsx:38). Passes 4.1.2 and 3.3.2, although the label is the same text as the placeholder.
- **Loading:** `<span role="status">` plus `aria-busy` on the table. Passes 4.1.3.
- **Error:** `role="alert"` with a keyboard-reachable Retry button. Passes 4.1.3 and 2.1.1.
- **403:** `ForbiddenPanel` with `onRetry`.
- **Empty:** a MessageRow saying "No users match these filters." or "No users yet." in a plain table cell with no live region.

💭 Notes, all pre-existing and not caused by this ticket (follow-ups):
1. The empty-result message is not announced. When a debounced search or filter returns zero rows, screen reader users get no feedback (4.1.3). Fix: wrap the text in `<span role="status">`.
2. The debounced search has no announcement of the changed result count (4.1.3, same fix family). A visually hidden `role="status"` saying "N users" would cover it.
3. No check that `DataTablePagination` controls have accessible names or that the page change is announced. Not audited, since this diff doesn't touch it.
