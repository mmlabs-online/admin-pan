# PAN-046 — Accessibility review

## Attempt 1

**PAN-046 attempt 1, a11y review (WCAG 2.2 AA, read side).** I found no blockers. I read the code only. I did not run axe, Playwright, `pnpm test` or a screen reader, so keyboard and screen-reader behaviour is unverified at runtime.

**Findings**

🔴 None.

🟡 1. **New tab not announced** (WCAG 3.2.5 AAA, G201 advisory). `src/features/bug-reports/components/bug-report-detail-sheet.tsx:380-392`: `SafeLink` uses `target='_blank'` and shows only the raw URL as link text. Screen-reader users get no warning that it opens a new tab. The visible hint "(opens a page reported by the app)" is only passed for Page URL, not for the release links at lines 412 and 417. Fix: add a shared hint such as `<span className='sr-only'> (opens in a new tab)</span>` inside the `<a>`, or drop `target='_blank'`.

🟡 2. **Row opener names can be identical** (2.4.4 Link Purpose, 2.5.3). `src/features/bug-reports/components/bug-reports-columns.tsx:174-183`: the row button's accessible name is only the truncated description preview. Two reports with the same text, such as "App crashes", can't be told apart in a screen-reader buttons list. A visually truncated name also has no full-text tooltip. Fix: add `aria-label={`Open bug report: ${preview}, ${app_key}, ${created_at}`}`. Check that it still contains the visible text, so voice control works. Alternatively add `aria-haspopup='dialog'`.

🟡 3. **Release hint not announced** (4.1.3 Status Messages). `src/features/bug-reports/components/bug-reports-filters.tsx:88-92`: the "Release <version>" hint appears asynchronously under the Release ID input. It is not linked to the input, so it isn't announced and isn't read as part of the field. Fix: give the `<p>` an id and add it to the input's `aria-describedby`. `TextFilter` is shared with audit-log, so this needs a new optional prop.

🟡 4. **Detail loading state is silent** (4.1.3). `src/features/bug-reports/components/bug-report-detail-sheet.tsx:346`: `<p aria-busy='true'>Loading bug report…</p>` is not a live region. A screen-reader user in the freshly opened dialog hears nothing when the content arrives. The error and 404 states do use `role='alert'`. Fix: use `role='status'` on the loading paragraph, or put `aria-live='polite'` on the container around the content.

🟡 5. **Status text is awkward for one result** (cosmetic). `src/features/bug-reports/components/bug-reports-table.tsx:129`: "1 reports, page 1 of 1". Pluralise it.

🟡 6. **Fixed ids in shared filters** (4.1.1/ARIA hygiene, only if two filter sets are ever mounted at once). The shared `DateFilter` builds `audit-date-from` and `audit-date-to` from its label (`src/features/audit-log/components/audit-log-filters.tsx:292`). This is fine today, because only one filter set is mounted per route.

**What's working well**
- Table: semantic `<table>` with `aria-label` and header cells, `aria-busy`, and a scroll container (`overflow-x-auto`, `src/components/ui/table.tsx:8`) that supports reflow (1.4.10).
- Live status: a polite `role='status'` region announces loading, results and empty states. Errors use `role='alert'`.
- Filters: a labelled `role='search'` group, `Label` + `htmlFor` on inputs, invalid text linked via `aria-describedby`/`aria-invalid`, and a date-range error that is linked and announced.
- Status and release: the status badge is text, not colour only. A release guess has a "Guess" badge plus an explanation, and deleted, none and unknown releases are distinct.
- Detail sheet: uses a Radix `Sheet`, so it gets a focus trap, Esc to close and a title/description. `onCloseAutoFocus` returns focus to the opener button. Content is a `<dl>` with `<h3>` sections.
- Text handling: untrusted text goes through `toPlainLabel`/`toPlainText`, `<bdi>` and `dir='auto'`, which handles bidi. Reporter with no name falls back to a short id plus an sr-only "user".
- Links and URLs: `safeExternalHref` checks the scheme (R6), and links use `rel='noopener noreferrer'`. No email appears in any URL (R5).
- Other: the Reset button's icon is `aria-hidden`, the nav item is permission-filtered, and the nav-filter test covers it.

**Follow-ups**
- Run `@axe-core/playwright` on `/bug-reports` (plain, with `?report=<id>`, and with an inverted date range) when PAN-023 lands.
- Do a manual keyboard pass: Tab order through filters, table, pagination and sheet, and focus return after close.
- In PAN-046b, make sure the confirmation dialogs and result announcements (AC5/AC6) use `role='status'`, and that a 412 error moves focus or announces itself.
- Extract a shared new-tab link component so that any later external links also get the announcement.

**Verdict:** PASS from the a11y side. There are no WCAG A/AA blockers in the code, and the 🟡 items 1–4 are cheap fixes that can be done now or in PAN-046b.
