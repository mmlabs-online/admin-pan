## Attempt 1 — 2026-12-01

### Files touched
| File | Required because |
|---|---|
| src/features/users/api/queries.ts | `include: ['access']` always sent; list return type is the generated union; assign/revoke also invalidate `usersKeys.lists()` (AC1, AC6) |
| src/features/users/data/access.ts (new) | pure helpers: hasAccess, accessChips, chipLabel, summarizeAccess |
| src/features/users/components/user-access-cell.tsx (new) | the Access cell (chips, No roles, dash, overflow button) |
| src/features/users/components/users-columns.tsx | Access column after Status |
| src/features/users/components/users-provider.tsx | `sheetFocus`, `openView`, `openerRef` |
| src/features/users/components/data-table-row-actions.tsx | View details uses `openView(user)` |
| src/features/users/components/users-detail-sheet.tsx | focus on "Apps & roles" on open; focus back to the opener on close |
| src/features/users/components/user-role-assignments.tsx | optional `headingRef` prop used as the heading ref (+ `heading` in effect deps) |
| tests (queries, access, cell, users-table, users-detail-sheet), e2e/support/fake-api.ts, e2e/pages.e2e.ts | per plan |

### Tests added / changed
- AC6 regression first: extended the three assignment tests in `queries.test.tsx` (assign success; assign 409/404/unknown; revoke success/404/409/unknown) to expect `usersKeys.lists()`. Run before the fix: `Tests 3 failed | 22 passed (25)`, each at `expect(has(calls(h), usersKeys.lists())).toBe(true)` (expected false to be true). After the fix: all pass.
- queries.test.tsx: exact bodies now include `include: ['access']`; drift test checks `UserInclude` has `access`.
- access.test.ts, user-access-cell.test.tsx (new); users-table.test.tsx (Access column; one POST per page, no role-assignments request); users-detail-sheet.test.tsx ("+N more" opens at Apps & roles, Escape returns focus, View details does not leak focus).
- e2e: updated exact search body; new `users access column ...` test; fake API builds `access` from the live assignments map, validates `include`, seeds cy with 5 assignments.

### Checks (actual output summary)
- pnpm typecheck: clean
- pnpm lint: 0 errors, 0 warnings
- pnpm format:check: All matched files use Prettier code style
- pnpm test: Test Files 127 passed; Tests 1103 passed
- pnpm build: built
- pnpm e2e: 31 passed

### Out-of-plan files
None. Deviation inside planned files: Radix only returns focus to a Dialog.Trigger, so the plan's "Radix records the button" does not hold. The provider keeps `openerRef` (set in `openView` when focus is 'roles') and the sheet's `onCloseAutoFocus` focuses it. The View details path keeps the previous behaviour.

### Follow-ups (noticed, not done)
- org-admin-api: a per-user total of active assignments, so "+N more" could be exact.
- UX: the ticket says "Role assignments tab"; the sheet has none (section "Apps & roles" in Details), so the sheet opens there with focus on that heading. A dedicated tab would be a separate ticket.

### Scope self-check
- Could the diff be smaller? No.
- Diff size: about +900 / -40 including tests and the e2e fake.
