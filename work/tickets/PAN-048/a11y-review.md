# PAN-048 — Accessibility review (WCAG 2.2 AA)

## Attempt 1

Agent: accessibility-auditor. Method: code reading of the diff (`src/features/releases/`, nav item); no axe/Playwright/screen-reader run.

**Verdict: PASS with should-fix** — no 🔴 blockers.

### 🔴 Blockers
- None.

### 🟡 Should-fix
1. **Focus lost on Reset** (2.4.3) — `releases-filters.tsx:149-158` Reset button unmounts when filters clear → focus drops to `<body>`; same for the Reset buttons in the table empty/error rows (`releases-table.tsx:169-172`, `201-203`). Fix: move focus to the first filter control or to `#releases-all-heading` (already `tabIndex={-1}`, `index.tsx:76-80`), or keep the button mounted with `aria-disabled`.
2. **Target size of Version buttons** (2.5.8) — `version-button.tsx:17-26` ~20px tall, no padding. Fix: `min-h-6 py-0.5`. Same for "n open" / "n done" / "All linked bug reports" links at `release-detail-sheet.tsx:157-182` (`inline-block py-0.5`).
3. **Version button focus ring may be < 3:1** (1.4.11 / 2.4.7) — `version-button.tsx:21` `ring-ring/50` with no border. Fix: full-opacity `ring-ring` or `focus-visible:outline-2`.

### 🟢 Notes (advisory)
- `target='_blank'` links (`release-detail-sheet.tsx:141-149`) have no sr-only "(opens in a new tab)" cue (3.2.5 is AAA).
- Live section (`releases-live.tsx:57-58`) does not announce the result count after filter changes; consider an sr-only live count (4.1.3).
- Date/time-zone hint (`releases-filters.tsx:111-114`) and sort hint (`143-147`) not linked via `aria-describedby`.
- Sheet loading `role='status'` (`release-detail-sheet.tsx:101-103`) mounts with its text; may not be announced — low impact.
- Truncated version text (`version-button.tsx:21`) has no visible full-text view in the list; detail sheet and aria-label carry the full value.

### Working well
Labelled Sort select; `role='search'` landmark; inverted-range error `role='alert'` + `aria-describedby`; tables with `aria-label`, `<th>`, `aria-sort`, polite paging status; status badge text not colour-only; Label-in-Name on Version button; sheet title/description, `<dl>`, heading order; error/404 `role='alert'` with Retry/Reset; `<time dateTime>`, `<bdi>`, `dir='auto'`; https-only CI links; labelled nav item.
