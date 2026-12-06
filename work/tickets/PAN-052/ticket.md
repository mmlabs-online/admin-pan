# PAN-052: Releases screen accessibility fixes (focus, target size, contrast)

| Field | Value |
|---|---|
| State | BACKLOG |
| Priority | P3 |
| Size | S |
| Areas | ui, a11y |
| Gate | none |
| Depends on | PAN-048, PAN-048b |
| Needs Ming | — |
| Attempts | 0 |
| Created | 2026-12-06 |
| Claimed by | — |
| PR | — |

## Goal
Fix the accessibility should-fix items the auditor found on the Releases screen, so it fully meets WCAG 2.2 AA (R10).

## Scope reference
`CLAUDE.md` R10; `work/tickets/PAN-048/a11y-review.md` (attempt 1, 🟡 1–3) and `work/tickets/PAN-048b/a11y-review.md` (attempt 1, 🟡 1–3).

## Scope
- Focus after Reset: the Reset buttons in the filters and in the table's empty and error rows unmount on click, so focus falls to `<body>`.
- Target size: the Version button in the table and the "N open" / "N done" / "All linked bug reports" links in the detail sheet are under 24×24 px.
- Focus ring of the Version button (`ring-ring/50`, no border) may be under 3:1.
- Cancel in the delete dialog restores focus to the Delete button through a `setTimeout`; replace it with a deterministic restore (`onCloseAutoFocus` on `ConfirmDialog`, or Radix's own restore).
- The inline 403 (`ForbiddenPanel`) in the delete dialog must be announced (live role).
- Contrast of the destructive outline Delete button and its focus ring in light and dark themes.

## Out of scope
- The advisory 🟢 notes in those reviews (new-tab cue, hint `aria-describedby`, truncated version), unless trivial in the same lines.
- Changes to shared `src/components/ui/` primitives beyond a bug fix.

## Acceptance criteria
- [ ] After any Reset (filters, empty row, error row), focus moves to a sensible target (the first filter control or the "All releases" heading), never `<body>`.
- [ ] The Version button and the bug-report count links have a target of at least 24×24 CSS px (2.5.8).
- [ ] The Version button's focus indicator has at least 3:1 contrast (1.4.11 / 2.4.7).
- [ ] After Cancel or Escape in the delete dialog, focus is on the Delete button without a timer.
- [ ] A 403 in the delete dialog is announced to screen readers (4.1.3).
- [ ] The Delete button text and focus ring meet 4.5:1 / 3:1 in light and dark themes (checked against the design tokens).
- [ ] Tests assert `document.activeElement` after Reset, Cancel and Escape, and the live role on the 403 panel.

## Technical notes
- Files: `src/features/releases/components/releases-filters.tsx`, `releases-table.tsx`, `version-button.tsx`, `release-detail-sheet.tsx`, `release-delete-dialog.tsx`, `src/features/releases/index.tsx`; possibly `src/components/confirm-dialog.tsx` (an `onCloseAutoFocus` prop) and their tests.

## Test plan
- Component tests for focus and live roles.
- Manual: keyboard pass and a contrast check in both themes.

## Notes / answers from Ming

## Handoff
