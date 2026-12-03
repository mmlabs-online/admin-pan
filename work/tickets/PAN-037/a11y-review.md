# PAN-037 — Accessibility review (WCAG 2.2 AA)

## Attempt 1

PAN-037 attempt 1 accessibility review (WCAG 2.2 AA). Scope: the diff of origin/main...HEAD under src/features/apps/, plus the shared SortButton at src/components/data-table/sort-button.tsx. I read the code and tests only. I did not run axe or Playwright, and I did not run the tests.

Result: no blockers.

🔴 Blockers
- None.

🟡 Should-fix
- src/features/apps/components/apps-columns.tsx:47-51 (1.3.1 Info and Relationships, advisory). The Members column is numeric but is left-aligned like the text columns. Counts of different widths don't line up, so they are harder to compare, and that comparison is the point of sorting on this column. This is not a WCAG failure.
  - Fix: right-align it. Align the header `<th>` and the cells the same way (`meta: { className: 'text-end' }` if the table supports column meta, or `className='text-end tabular-nums'` on the cell div).
  - If you right-align the header, SortButton's `-ms-3` offset is wrong for it. Pass a `className` or use `ms-auto`.
- src/features/apps/components/apps-columns.tsx:49 (4.1.2 Name, Role, Value, advisory). `formatNumber(row.original.member_count)` throws if `member_count` is ever undefined or null. The API schema should make this required, so this is low risk. Confirm that the type is non-optional.

🟢 Notes (passing, keep)
- The Members header uses the shared SortButton. It is a real `<button>` with the visible text "Members", and the icon is `aria-hidden`. That meets 4.1.2 and 2.1.1 (keyboard) and gives a 24px-high target (`h-8`), which meets 2.5.8.
- Sort state is exposed as `aria-sort` on the `<th>`. The new tests assert ascending, descending and none, including `aria-sort='none'` on Members in the default state. This is the correct pattern.
- The column is sortable, so it keeps a real `<th>` header. The new test checks `columnheader` with name "Members". Cells are plain text, so the formatted value (for example "1,234") is read as-is, and there is no icon-only meaning (1.1.1).
- The sort icons change with state, which is not colour-only (1.4.1). Focus visibility comes from the shared Button and is unchanged.
- The sort change reuses the existing live region ("{total} apps, page 1 of n") and the existing URL-state flow. Nothing new needs announcing.
- The test that keeps API row order for names with accents and mixed case is a sound guard against client-side re-sorting. Client-side re-sorting would break the reading order that screen-reader users hear.

Follow-ups
- Check that the table's responsive behaviour still passes 1.4.10 Reflow at 320px with one more column. The table should scroll inside its own container and the page should not scroll sideways. I did not check this.
- SortButton's `aria-sort` plus a button name that never changes is fine. There is no announcement when a sort is applied beyond the live region, so check that the live region text mentions the sort. It is optional.
