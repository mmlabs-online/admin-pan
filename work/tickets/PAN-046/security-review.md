# PAN-046 — Security review

## Attempt 1

## Security review: PAN-046 slice 1 (list, filters, detail sheet), attempt 1

**Verdict: PASS. No blockers. The R3/R4/R5/R6 controls from my consult are in place for the read side.**

Checks I ran: `pnpm typecheck` and `pnpm lint` are clean. `pnpm test src/features/bug-reports src/lib` passed 24 files and 156 tests. I did not run `format:check`, `build` or `audit`; the reviewer runs the full gate. No dependency, nginx, Docker or CI files changed.

### What I verified
- **R6, text rendering:** All untrusted fields render as React text children, and the diff adds no `dangerouslySetInnerHTML`.
  - Single-line fields go through `toPlainLabel`, usually inside `<bdi>`.
  - `description` and `resolution_note` use the new `toPlainText` (keeps `\n`/`\t`, strips other controls and bidi/zero-width characters) with `whitespace-pre-wrap` (`src/lib/plain-label.ts:170-187`, `bug-report-detail-sheet.tsx:402-418`).
- **R6, links:**
  - `safeExternalHref` parses with `URL` first, then checks the protocol is http(s). It returns the normalised `href`, and the link uses that, not the raw string (`src/lib/safe-external-href.ts:6-18`).
  - `page_url`, `deployment_pr` and `deploy_run_url` all go through `SafeLink`. Links open with `rel="noopener noreferrer"` plus `referrerPolicy`. A value that fails the check is shown as plain text (`bug-report-detail-sheet.tsx:266-284`).
  - Tests cover `javascript:`, a leading space or tab, `//evil.com`, and IDN to punycode.
- **R5, PII:**
  - The list shows `display_name` or the short id, never the email, and a test asserts the email is not in the list DOM (`bug-reports-columns.tsx:493-507`).
  - The search schema only allows enums, an app key, uuids and dates. The open report goes in the URL as a uuid (`report`), so no email can reach the URL (`data/search.ts:72-81`).
  - The sheet title and description use the short id, app and date only.
  - Bug-report queries have a 5 s `gcTime`, and `clearOnAuthChange` calls `queryClient.clear()` on every auth event.
- **Crafted URLs:** Every search key uses `.catch(...)`, so bad values are dropped. `pageSize` is capped at 100. `toBugReportsListParams` checks `app_key` and the uuid again before sending. Params go only through openapi-fetch `query`, so no URLs are built by joining strings.
- **R4:**
  - `ROUTE_PERMISSIONS['/_authenticated/bug-reports/']` requires `admin:bug-reports:read`, and the sidebar item uses the same requirement (`registry.ts:137-140`, `sidebar-data.ts:84-89`).
  - A 403 on the list or the detail shows `ForbiddenPanel`. A 404 shows a "no longer exists" message and refreshes the list. A 422 offers "Reset filters".
- **Unknown `release_match` values** show a neutral "Unknown link" label instead of the raw value (`data/release-match.ts:1039-1044`).

### Findings
- 🟡 **`page` search param is not constrained** (`src/features/bug-reports/data/search.ts:73`). `z.number().optional().catch(1)` accepts `1.5` or `1e9`. The result is a fractional or huge `offset`, which gets a 422 or an empty page. The impact is small: the UI recovers and nothing is injected. Fix: `page: z.number().int().min(1).optional().catch(1)`, the same pattern as `pageSize`.
- 🟡 **Some CI-supplied release fields skip the strip helper** (`bug-report-detail-sheet.tsx:293` `release.status`; `bug-report-status-badge.tsx:434` fallback shows the raw `status`).
  - Both are React text, so there is no XSS. But `ReleaseSummary.status` comes from CI and is untrusted (spec §5.9). Bidi characters in it could reorder the text around it.
  - Fix: wrap it as `toPlainLabel(release.status)`, and use `toPlainLabel(status)` in the badge fallback.
- 💭 **Link host is not shown on its own** (`bug-report-detail-sheet.tsx:279`). The link text is `safe.href`, which already contains the punycode host, so lookalike domains are visible. That covers the consult point. A separate host label would be cleaner but is optional. The page_url hint "(opens a page reported by the app)" is in place.
- 💭 **Email in the detail sheet** (`bug-report-detail-sheet.tsx:337-339`). It is rendered as text in `<bdi>`, which is what the consult allowed. Whether to show it at all is still an owner/UX decision (consult open question 2). It is not a defect.
- 💭 **`bugReports.view` action** (`registry.ts:1148-1151`) is registered but not used in this slice. That is harmless.

### Follow-ups (out of scope, for PAN-046b)
- **Fail closed on a missing ETag.** If the ETag is missing (CORS `Access-Control-Expose-Headers`), never send the PATCH without `If-Match`. Test it with a network mock that omits `ETag`. This is still the main risk from my consult; it was not exercised here because the PATCH is in 046b.
- **Write controls and errors.** Controls gated on `admin:bug-reports:write`. Test a 403 on PATCH for a read-only user. A 412 must keep the draft note.
- **No PII in confirmations or announcements.** Confirm dialogs and announcements name the report as short id + app + date, never the email or description.

Files reviewed (all under `/home/user/admin-pan/`):
- `src/features/bug-reports/api/queries.ts`
- `src/features/bug-reports/components/bug-report-detail-sheet.tsx`
- `src/features/bug-reports/components/bug-reports-columns.tsx`
- `src/features/bug-reports/components/bug-reports-filters.tsx`
- `src/features/bug-reports/components/bug-reports-table.tsx`
- `src/features/bug-reports/components/bug-report-status-badge.tsx`
- `src/features/bug-reports/components/release-match-label.tsx`
- `src/features/bug-reports/data/search.ts`
- `src/features/bug-reports/data/release-match.ts`
- `src/lib/plain-label.ts`
- `src/lib/safe-external-href.ts`
- `src/lib/permissions/registry.ts`
- `src/components/layout/data/sidebar-data.ts`
- `src/routes/_authenticated/bug-reports/index.tsx`
