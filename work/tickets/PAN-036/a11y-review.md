# PAN-036 accessibility review (accessibility-auditor)

## Attempt 1

Diff and components read only; axe, Playwright and the tests were not run.

**No 🔴 blockers. No 🟡 should-fix items.**

**Checked and passing**
- **Assignments column** (`roles-columns.tsx`): plain `header: 'Assignments'` cell showing a number; semantic header/cell association kept (1.3.1). Plain text, no colour or icon dependency.
- **Role markers** (`role-name-cell.tsx`, `role-holders-sheet.tsx`): System, Default and "Org owner role" are visible badge text, not colour or icon alone (1.4.1). The `RoleMarkers` badges in the sheet header sit in a div that is not a landmark or list; no ARIA misuse.
- **Holders sheet count** (`role-holders-sheet.tsx`): the count was `sr-only` and is now visible muted text (1.4.3 relies on `text-muted-foreground` meeting 4.5:1, assumed from the shadcn tokens). It keeps `role='status' aria-live='polite'` on a node that always exists and only changes its text, so the announcement is reliable. Visible plus announced is an improvement.
- **User assignments table** (`user-role-assignments.tsx`): role name and key in two `bdi` elements in one cell, key as muted mono text; fine. The org name replaces the raw UUID, which helps comprehension (3.3.2/2.4.6). `scopeLabel` falls back to the id or "App-wide", so the cell is never empty. `bdi` is correct for bidi data from the API.
- **Delete-dialog hint** (`role-delete-dialog.tsx`): added to the `desc` text, rendered by `ConfirmDialog` as `AlertDialogDescription`; read when the dialog opens. Correct singular/plural wording, no colour dependency.
- **409 announcements**: `ConfirmDialog` renders `<div id={errorId}>{error}</div>` linked to the confirm button via `aria-describedby`. `RoleAlertView` and the revoke dialog render the message as `<p role='alert'>`, so the mapped text is announced when it appears (4.1.3). The 409 text now comes from fixed per-reason strings with a generic fallback, never the raw server message: clearer plain language with a next step in each message (3.3.3). The `role='status'` pending region in `ConfirmDialog` is unchanged.

**💭 Notes (no action needed)**
- `role-delete-dialog.tsx`: the hint is a template literal appended to the existing paragraph, so the sentence runs on without visual separation. Fine for screen readers; consider a separate `<p>` later if the dialog text grows.
- The roles table's `assignment_count` is a snapshot. The hint is labelled advisory in a code comment, and the 409 mapping covers a stale count.

**Follow-ups**
- Add an axe scan of the roles page, the holders sheet and the user assignments table in the Playwright e2e suite.
