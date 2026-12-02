## Attempt 1 — 2026-12-02
Verdict: PASS

Scope reviewed: slice 1 only (AC1 read, AC2, AC3, AC4 and their AC7 tests), per plan.md and the ticket note of 2026-12-02. AC1 write, AC5, AC6 and the write-side AC7 tests belong to PAN-046b and were not assessed.

### Checks (run by reviewer)
- pnpm typecheck: `tsc -b` exit 0
- pnpm lint: `eslint .` exit 0
- pnpm format:check: "All matched files use Prettier code style!" exit 0
- pnpm test (PLAYWRIGHT_CHROMIUM_PATH=/opt/pw-browsers/chromium): Test Files 133 passed (133), Tests 1162 passed (1162), exit 0. Matches impl-log.
- pnpm build: "built in 1.06s", exit 0; working tree clean afterwards (routeTree.gen.ts stable)
- pnpm e2e (if planned): not planned

### Acceptance criteria
- [x] 1a Route and nav need `admin:bug-reports:read`; 403 handled — evidence: `src/lib/permissions/registry.ts` route `'/_authenticated/bug-reports/'` = `perm('admin:bug-reports:read', 'GET /api/v1/bug-reports')` and `bugReports.view` (matches OpenAPI `x-permission` for both GETs, no `x-requires-super`); `src/components/layout/data/sidebar-data.ts` Governance item gated by `RP['/_authenticated/bug-reports/']`; tests `nav-filter.test.ts › bug reports nav item: granted → shown, denied → hidden, unknown → shown`, `bug-reports-table.test.tsx › 403 renders the page ForbiddenPanel; no rows, no filters`, `bug-report-detail-sheet.test.tsx › 403 shows the inline forbidden panel` — all pass.
- [x] 2 List newest first (API order, no client sort), server-paginated, filters app/status/date range/release in URL, six columns, no email in URLs — evidence: `bug-reports-table.tsx` (`manualPagination`, `enableSorting: false`), `data/search.ts` (zod, `pageSize` ≤ 100, `release`/`report` guid, no free text), `api/queries.ts` `toBugReportsListParams` (app→app_key, release→release_id, `toAuditRange`); tests `queries.test.ts › maps page/pageSize/app/status/from/to/release…`, `› drops invalid values and never sends reporter_id, app_version or release_match`, `bug-reports-table.test.tsx › renders rows in API order with all six columns plus Created`, `› filters write URL keys, reset the page, and the request carries them`, `› from and to days become local-day instants…`, `› pagination: next page sends offset 20`, `› reporter shows display_name or the short id; no email in the list DOM`, `› after filtering and opening a report, the search state and request URLs hold no '@'`, `search.test.ts › crafted search is cleaned…` — all pass.
- [x] 3 Detail shows every `BugReportRead` field; untrusted text as plain text; `page_url` linked only after http(s) check — evidence: `bug-report-detail-sheet.tsx` `DetailBody` renders all 17 schema fields (checked against `src/api/schema.d.ts:2172-2232`); text via `toPlainLabel`/`toPlainText` as text nodes; `SafeLink` uses `safeExternalHref` with `rel='noopener noreferrer'` + `referrerPolicy='no-referrer'`; no `dangerouslySetInnerHTML`/`innerHTML`/`title=` in `src/features/bug-reports` (grep empty). Tests `› shows every BugReportRead field`, `› renders HTML in description, note, names, version and user agent as text`, `› strips bidi and zero-width characters and keeps description newlines`, `› page_url https is a safe link…`, `› page_url javascript:/data:/relative is plain text, no anchor`, `› release links: javascript: is text, not a link`, `safe-external-href.test.ts`, `plain-label.test.ts › toPlainText` — all pass.
- [x] 4 `reported` / `inferred` (Guess) / `none` / deleted release distinguished — evidence: `data/release-match.ts` `describeRelease` (non-exhaustive, unknown → "Unknown link"); `release-match-label.tsx` visible "Guess" badge; tests `release-match.test.ts` (6 cases), `bug-reports-table.test.tsx › release column shows version, "Guess", "No release" and "Linked release deleted"`, `bug-report-detail-sheet.test.tsx › inferred shows a visible "Guess" and the explanation; deleted release says so` — all pass.
- [x] 7 (slice 1) list loading/empty/filtered-empty/error+retry/422/403, filters, detail 404/403/error, read-only display — evidence: `bug-reports-table.test.tsx › loading…`, `› empty (no filters) and filtered-empty with Reset`, `› error shows alert and Retry refetches`, `› 422 shows the rejected-filters message…`, `› invalid app key or release ID shows a linked field error and is not sent`, `› inverted date range: alert and no request`; `bug-report-detail-sheet.test.tsx › 404 shows "This bug report no longer exists." and no Retry`, `› other error shows an alert and Retry`, `› note is shown as text and no edit controls exist` — all pass.
- [n/a] 1b, 5, 6 and write-side AC7 tests — moved to PAN-046b (ticket note 2026-12-02, `work/tickets/PAN-046b/ticket.md`).

### Issues
None.

### Scope
All changed `src/` files are in the plan's file list, except `src/context/search-provider.test.tsx` (`getByText('Reports', { exact: true })`), justified under `Out-of-plan files` in impl-log (the new "Bug reports" command item made the match ambiguous). `audit-log-filters.tsx` change is limited to adding `export` to three components, as planned. No new dependencies. `work/` changes are workflow files (consults, plan, impl-log, backlog, PAN-046b ticket).

### Rules R1–R11
No violations found.
- R1/R2: only `api.GET` through the injected `ApiClient`; params/response types from `paths`/`components`; `limit` ≤ 100 enforced by schema and `toPageParams`.
- R3: no token handling or persistence added; route under `_authenticated`.
- R4: route + nav + action declared in registry; 403 handled on list (page panel) and detail (inline panel).
- R5: email only as a text node in the detail sheet; not in list, search params, query keys, title or announcements; `gcTime` 5 s and `clearOnAuthChange` pinned by test.
- R6: plain-text rendering, bidi/zero-width stripping, scheme-checked links with normalised `href`.
- R7: read-only slice; filters limited to the four planned.
- R8: checks green; logic and screen states tested.
- R10: labelled `role='search'` filters, linked field/range errors, `aria-label` table with headers, `aria-busy`, sr-only `role=status` count, focus returns to the opener, text status badges.

### Security / a11y blockers
None reported to the reviewer (no security-review.md or a11y-review.md present in the ticket folder at review time).

### Nits (do not block)
- `bug-report-detail-sheet.tsx` `ReleaseFields`: `release.status` is rendered raw (enum from the API, low risk); the other `ReleaseSummary` fields (`has_migrations`, `changes_count`, `created_via`) are not shown. Fine for "every field of the report"; PAN-048 owns the release view.
- `bug-reports-table.test.tsx › after filtering and opening a report…`: the detail request returns 500, so the email never reaches the DOM in that test. The URL/search assertion still holds, but a success response would make the R5 check stronger.
- `data/search.ts` `page: z.number().optional().catch(1)` accepts negatives/fractions (same as audit-log; `toBugReportsListParams` clamps with `Math.max`).

### Follow-ups (out of scope)
- admin-pan: lift `EnumFilter`/`TextFilter`/`DateFilter` to `src/components/filters/` and the day helpers to `src/lib/day-range.ts`.
- admin-pan: extra list filters `app_version`, `release_match`, `reporter_id`.
- PAN-048: link the release to its screen; link back with `/bug-reports?release=<uuid>`.
- org-admin-api: 412 response OpenAPI headers do not list `ETag` (doc gap).
- PAN-046b: AC1 write, AC5, AC6 and write-side AC7 tests.
