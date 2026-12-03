Status: READY

# Plan — PAN-048: Release log: live view, list, detail and delete

> **This plan covers slice 1 of 2** (see `## Split proposal`), the read side: the route, the nav item and the `admin:*` guard, the live view, the list (filters, sort, URL state) and the detail sheet with its bug-report links. Slice 2 (proposed **PAN-048b**) adds delete: the dialog, the mutation, error handling and invalidation, plus the delete tests. Same split as PAN-046 / PAN-046b.

## Scope summary
`docs/spec-v1.md` §5.9 (owner, 2026-11-30), lines 113-121:
> Staff see what is live and what was released, per app and environment (org-admin-api spec §5.13).
> - **Live view:** the live release per app and environment.
> - **List:** paginated; filters app, environment, status, date range; sort by created or deployed time.
> - **Detail:** version, commit, images, changes (PR, title, ticket, risk), deploy run, migrations (null = unknown), counts of linked bug reports. PR titles and URLs come from CI and are untrusted: plain text, links only after a scheme check (R6).
> - **Delete:** a wrong record, with confirmation (R9); the copy says a retried CI write may recreate it. *(slice 2)*
> - **Access:** every staff release endpoint requires `admin:*`, so nav and screen are super-admin only.

§8 (line 153-154):
> Q14 … the Releases page includes delete of a wrong record. *(slice 2)*
> Q15 **answered 2026-11-30:** yes. (Question: Link from a release's bug-report counts to the filtered bug report list?)

Ticket note: "The screen stays empty until app and deployment workflows report releases; admin-pan's own `release.yml` does not yet."

`work/decisions.md` has no entry about releases. ADR 0005 (server-side tables, `queryView`, an independent state per section, injected `ApiClient`, no MSW) and ADR 0008 (English, `en-US`, `formatDateTime`) apply.

Dependencies: PAN-041, PAN-046, PAN-046b and PAN-047 are `MERGED` (`work/backlog.md` lines 62, 67-69). The release endpoints exist in the snapshot: `src/api/schema.d.ts:1315-1375`, and in `src/api/openapi.json` every release operation has `x-permission: admin:*` (lines 21042, 21196, 21314, 21436). `/run` checks the org-admin-api ADM-033/034/036/038 state.

## Acceptance criteria → verification
Slice 1 covers AC1-AC5 and the AC7 items that are not about delete. AC6 and the delete tests in AC7 are in slice 2 (PAN-048b).

| # | Criterion | How the reviewer verifies it |
|---|---|---|
| 1 | The Releases route and nav item need `admin:*` (R4); a 403 is handled. | `registry.ts` has `'/_authenticated/releases/': perm('admin:*', …)`, and `registry.test.ts` passes, which checks it against openapi `x-permission`. `route-permission-guard.test.tsx › releases route without admin:* renders the fallback naming admin:*; with it renders the page`. `nav-filter.test.ts › releases nav item: admin:* → shown; none or admin:bug-reports:read only → hidden; unknown → shown`. API 403: `releases-table.test.tsx › 403 renders the page ForbiddenPanel`, `releases-live.test.tsx › 403 shows the inline ForbiddenPanel while the list still renders`, `release-detail-sheet.test.tsx › 403 inline panel`. |
| 2 | Live view: the live release per app and environment, as the API returns it. | `releases-live.test.tsx › rows render in API order (not re-sorted)`, `› request is GET /releases/live with limit=100 and offset=0`, `› follows the app and environment filters, never status or dates`, `› total > items shows "Showing the first N of M"`, plus loading, empty, filtered-empty and error tests. |
| 3 | List: server-paginated; filters app, environment, status and date range; sort by created or deployed time; state in URL search params. | `releases-table.test.tsx › filters write URL keys, reset the page, and the request carries app/environment/status`, `› from/to days become created_from/created_to local-day instants`, `› sort select: Deployed writes sort=deployed_at to URL and request, aria-sort on Deployed; Created removes it from both`, `› Reset clears filters but keeps sort`, `› pagination: next page sends offset 20`, `› invalid URL values are ignored`. `queries.test.ts › toReleasesListParams …`. `search.test.ts`. |
| 4 | Detail: version, commit, images, changes, deploy run, migrations (null shown as unknown) and counts of linked bug reports. Titles render as plain text; URLs become links only after an https scheme check (R6). | `release-detail-sheet.test.tsx › full record shows every field`, `› empty record: commit Unknown, migrations Unknown, Not deployed, None links, "No images reported", "No changes reported"`, `› http:, javascript: and data: URLs are plain text, not links`, `› an HTML title renders as text (no img element)`. `safe-external-href.test.ts › httpsOnly rejects http:`. |
| 5 | The bug-report counts link to the Bug reports list filtered by that release (Q15). | `release-detail-sheet.test.tsx › counts link to /bug-reports?release=<id>&status=open / status=done and "All linked bug reports" to ?release=<id>; a zero count is plain text`. Manual check: clicking a count opens Bug reports with the Release ID and Status filters set. |
| 6 | Delete … | **Slice 2 (PAN-048b).** |
| 7 | Tests: states (loading, empty, error, 403), filters, sort, live view, detail with empty fields, link, delete confirm, cancel and 404. | The tests above, plus `release-detail-sheet.test.tsx › 404 shows "This release no longer exists." and invalidates list and live`. Delete confirm, cancel and delete-404 are in slice 2. All checks in `loop.config.md` pass (R8). |

## Ming verification after merge
- Against the real API (local `make dev` or production), signed in as a super admin: once an app or deployment workflow has reported releases, check that "Live now" matches what is deployed per app and environment, and that a count link opens the matching bug reports. Until something reports, the page shows the "No releases reported yet" empty states. That is expected (ticket note).
- Signed in as staff without `admin:*`: there is no Releases nav item and no command-palette entry, and `/releases` shows the forbidden panel.

## Files to create / modify
No file matches a High path in `loop.config.md`.

| File | Change | Required because | High path? |
|---|---|---|---|
| `src/routes/_authenticated/releases/index.tsx` | Create a thin route: `validateSearch: releasesSearchSchema`, `component: Releases`. Copy `src/routes/_authenticated/bug-reports/index.tsx:1-8`. | AC1, AC3 (URL state) | No |
| `src/routeTree.gen.ts` | Regenerate (the router Vite plugin does it on `pnpm dev` / `pnpm build`). Commit the result. | New route; `ROUTE_PERMISSIONS` `satisfies Record<AuthenticatedRouteId, …>` fails typecheck without it. | No |
| `src/lib/permissions/registry.ts` | Add `'/_authenticated/releases/': perm('admin:*', 'GET /api/v1/releases', 'GET /api/v1/releases/live', 'GET /api/v1/releases/{release_id}')` after bug-reports (line 101-104). No `ACTIONS` entry in this slice. `ADMIN_PERMISSIONS` already contains `admin:*` (line 8). | AC1, R4 | No |
| `src/components/layout/data/sidebar-data.ts` | Governance group (lines 75-91): add `{ title: 'Releases', url: '/releases', icon: Rocket, permission: RP['/_authenticated/releases/'] }` after Bug reports, and import `Rocket`. | AC1. The command palette uses the same filtered groups (`command-menu.tsx:22`). | No |
| `src/lib/safe-external-href.ts` | Add an optional second parameter `{ httpsOnly?: boolean }`. When it is set, only `https:` passes. The default behaviour is unchanged, so bug reports is not affected. | AC4 says "https scheme check" (R6). | No |
| `src/lib/safe-external-href.test.ts` | Add the httpsOnly cases. | R8 | No |
| `src/features/releases/index.tsx` | Page: Header and Main (copy `bug-reports/index.tsx:13-37`), h2 "Releases", description "What is live and what was released, per app and environment.", then `<ReleasesFilters>`, `<ReleasesLive>`, `<ReleasesTable>` and the detail sheet. Owns the `lastOpener` ref. | AC2-AC4 | No |
| `src/features/releases/data/search.ts` | zod search schema, `FILTER_KEYS`, sort values. | AC3 | No |
| `src/features/releases/data/search.test.ts` | Schema unit tests. | R8 | No |
| `src/features/releases/data/format.ts` | Pure label helpers: `releaseStatusLabel`, `environmentLabel`, `migrationsLabel` (true → Yes, false → No, null → Unknown), `createdViaLabel`, `riskLabel`, `shortSha` (`toPlainLabel` and the first 12 characters, null → null). | AC4. Pure logic first (planner rule 6). | No |
| `src/features/releases/data/format.test.ts` | Unit tests for the helpers. | R8 | No |
| `src/features/releases/api/queries.ts` | `releasesKeys`, `toReleasesListParams`, `toReleasesLiveParams`, `releasesQueryOptions`, `releasesLiveQueryOptions` and `releaseQueryOptions`, all on `getApi()` / `ApiClient` (R2). | AC2-AC4 | No |
| `src/features/releases/api/queries.test.ts` | Param mapping and key tests. | R8 | No |
| `src/features/releases/components/release-status-badge.tsx` | Text badge: Pending, Deployed or Failed (an unknown value is shown as text). Copy `bug-report-status-badge.tsx`. | AC3/AC4. R10: not colour alone. | No |
| `src/features/releases/components/releases-filters.tsx` | App key (TextFilter), Environment and Status (EnumFilter), From and To (DateFilter), a "Sort by" select and Reset. Copy `bug-reports-filters.tsx:34-135`. | AC3 | No |
| `src/features/releases/components/releases-live.tsx` | "Live now" section: its own query, table and states. | AC2 | No |
| `src/features/releases/components/releases-live.test.tsx` | Live view tests. | AC2, AC7 | No |
| `src/features/releases/components/releases-columns.tsx` | List column defs, including the opener button. | AC3 | No |
| `src/features/releases/components/releases-table.tsx` | "All releases" section: server-paged table with states. Copy `bug-reports-table.tsx:36-245`. | AC3 | No |
| `src/features/releases/components/releases-table.test.tsx` | List, filter, sort and paging tests. | AC3, AC7 | No |
| `src/features/releases/components/release-detail-sheet.tsx` | Detail sheet: fields, images, changes, links and bug-report counts. Has a local `HttpsLink`. Copy the states from `bug-report-detail-sheet.tsx:41-164`. | AC4, AC5 | No |
| `src/features/releases/components/release-detail-sheet.test.tsx` | Detail tests. | AC4, AC5, AC7 | No |
| `src/features/releases/components/test-fixtures.ts` | `summary(over)`, `detail(over)` and `page(items, total)` factories with the API field names. | Tests | No |
| `src/components/layout/nav-filter.test.ts` | Add the releases nav item test (next to lines 81-89). | AC1 | No |
| `src/components/permissions/route-permission-guard.test.tsx` | Add the releases route test (copy lines 57-73). | AC1 | No |

Estimated size: about 1,000 lines of product code and 800 of tests. That is above the ~400-line guide even as slice 1. The diff is mostly mechanical copies of the merged bug-reports pattern, which PAN-046 slice 1 shipped at a similar size in one cycle.

## Data model / migration
None.

## API contract
No endpoint changes. Calls used in this slice (from `src/api/schema.d.ts`, confirmed in org-admin-api `app/modules/releases/router.py` and `repository.py`):

| Method | Path | Request | Response | Codes | Permission |
|---|---|---|---|---|---|
| GET | `/api/v1/releases` | query `app` (app key; **not** `app_key`), `environment` (`production`\|`staging`), `status` (`pending`\|`deployed`\|`failed`), `created_from` (inclusive), `created_to` (exclusive; both on `created_at`), `sort` (`created_at` default \| `deployed_at`; **no direction param**), `limit` ≤ 100, `offset` | `Page<ReleaseSummary>` | 200, 401, 403, 422 | `admin:*` |
| GET | `/api/v1/releases/live` | query `app`, `environment`, `limit`, `offset` | `Page<ReleaseSummary>`, ordered by app key then environment; an unknown app gives an empty page | 200, 401, 403, 422 | `admin:*` |
| GET | `/api/v1/releases/{release_id}` | path uuid | `StaffReleaseDetail` (`ReleaseDetail` + `bug_reports: {open, done}`) | 200, 401, 403, 404, 422 | `admin:*` |
| DELETE | `/api/v1/releases/{release_id}` | — | 204; no ETag / If-Match | 204, 401, 403, 404, 422 | `admin:*` *(slice 2)* |

Contract facts the UI depends on:
- **`sort=deployed_at` puts nulls last.** `repository.py:161-166` orders by `deployed_at.desc().nulls_last(), created_at.desc(), id.desc()`. So pending and failed rows come after every deployed row, newest created first. The default order is `created_at desc, id desc`. Both orders are descending only.
- **Live** (`repository.py:195-229`): `DISTINCT ON (app_id, environment)` over `status = deployed`, latest `deployed_at`, then greatest id; ordered by `App.key, environment`.
- **Bug-report counts** (`repository.py:264-268`) count `BugReport.release_id == id` by status. The Bug reports list filter `release_id` (`bug_reports/router.py:140-155`) uses the same column, so a count link shows exactly the counted reports.
- **Delete** sets linked bug reports' `release_id` to NULL (`bug_reports/models.py:108-110`, `ondelete="SET NULL"`). Bug reports then show "Linked release deleted" (`release-match.ts:39-47`). This matters for slice 2's copy.
- Nullable: `git_sha`, `has_migrations` (null = unknown), `deployment_pr`, `deploy_run_url`, `deployed_at` (null unless `deployed`), `ReleaseChange.risk`, and `ReleaseChange.ticket_id`. CI-supplied untrusted values: `title`, `pr_url`, `deploy_run_url`, `deployment_pr`, `ticket_id`, `version`, and image `name`/`digest`.

## Tests to write
All tests run in Vitest browser mode with the injected `fakeApi`/`json`/`apiError`/`testQueryClient` from `src/test-utils/api.ts` (ADR 0005; no MSW, never a real server). Query by role and label.

| Test (file › name) | Covers |
|---|---|
| `src/lib/safe-external-href.test.ts › httpsOnly: accepts https, rejects http (any case), javascript:, data:, relative; default still accepts http` | AC4, R6 |
| `features/releases/data/search.test.ts › valid keys parse; bad app key, environment, status, sort, day, release id fall back to undefined; pageSize capped at 100` | AC3 |
| `features/releases/data/format.test.ts › migrationsLabel true/false/null → Yes/No/Unknown; shortSha null → null and 40-char → 12; status, environment, created_via, risk labels; unknown enum values pass through as text` | AC4 |
| `features/releases/api/queries.test.ts › toReleasesListParams: page/pageSize → limit/offset; app → app (invalid omitted); environment, status; from/to → created_from/created_to via toAuditRange; sort only when deployed_at` | AC3 |
| `… › toReleasesLiveParams: app and environment only, limit 100, offset 0; ignores status, dates, sort, page` | AC2 |
| `… › releasesKeys list/live keys strip undefined values` | caching |
| `releases-live.test.tsx › loading: section aria-busy and "Loading live releases…"` | AC7 |
| `… › rows render in API order (fixture order zeta/production, alpha/staging, alpha/production stays as given)` | AC2 ("as the API returns it") |
| `… › request is GET /api/v1/releases/live?limit=100&offset=0` | AC2 |
| `… › follows the app and environment filters, never status or dates` | AC2 + decision D2 |
| `… › empty: "Nothing is live yet…"; with app/environment filter: "No live release matches the app and environment filters."` | AC7 |
| `… › total > items shows "Showing the first 100 of 130 live releases. Filter by app to see the rest."` | AC2 |
| `… › error shows alert and Retry refetches` | AC7 |
| `… › 403 shows the inline ForbiddenPanel while the list section still renders rows` | AC1, ADR 0005 |
| `… › the Version button opens the detail (sets search.release)` | AC4 |
| `releases-table.test.tsx › loading: table aria-busy and "Loading releases…" status` | AC7 |
| `… › renders rows in API order with Created, App, Environment, Version, Status, Deployed, Changes, Migrations; null deployed_at → "Not deployed", null has_migrations → "Unknown"` | AC3, AC4 |
| `… › empty (no filters): "No releases reported yet…"; filtered-empty with Reset` | AC7, ticket note |
| `… › error shows alert and Retry refetches; 422 shows rejected-filters message and Reset` | AC7 |
| `… › 403 renders the page ForbiddenPanel; no rows, no filters` | AC1, AC7 |
| `… › filters write URL keys, reset the page, and the request carries app/environment/status` | AC3 |
| `… › from/to days become created_from/created_to local-day instants in the request` | AC3 |
| `… › inverted date range: alert and no request` | AC3 |
| `… › sort select: Deployed writes sort=deployed_at to the URL and request, aria-sort="descending" moves to the Deployed header and the nulls-last hint shows; Created removes sort from both` | AC3 |
| `… › Reset clears filters but keeps sort` | AC3 |
| `… › invalid URL values (environment=dev, sort=version, release=x) are ignored and not sent` | AC3 |
| `… › pagination: next page sends offset 20` | AC3 |
| `… › opening a release sets search.release; closing removes it and focus returns to the opener` | AC4, R10 |
| `release-detail-sheet.test.tsx › loading state while GET /releases/{id} is held` | AC7 |
| `… › full record shows version, environment, status, full commit sha, migrations Yes, created/updated/deployed, created via, images (name + digest), changes (title, ticket, risk, PR link) and https deploy run / deployment PR links with rel="noopener noreferrer"` | AC4 |
| `… › empty record: commit "Unknown", migrations "Unknown", "Not deployed", deploy run and deployment PR "None", "No images reported", "No changes reported"` | AC4, AC7 |
| `… › http:, javascript: and data: URLs in pr_url, deploy_run_url and deployment_pr are plain text with "(not linked: not an https URL)"; no anchor carries them` | AC4, R6 |
| `… › a title "<img src=x onerror=alert(1)>" and a bidi/control-character title render as text; no img element in the sheet` | AC4, R6 |
| `… › counts link to /bug-reports?release=<id>&status=open, …&status=done and "All linked bug reports" to ?release=<id>; a zero count is plain text; 0/0 shows no link` | AC5 |
| `… › 404 shows "This release no longer exists." and invalidates list and live` | AC7 |
| `… › 403 shows the inline ForbiddenPanel; 500 shows alert and Retry` | AC1, AC7 |
| `nav-filter.test.ts › releases nav item: admin:* → shown; none or admin:bug-reports:read only → hidden; unknown → shown` | AC1 |
| `route-permission-guard.test.tsx › releases route without admin:* renders the fallback naming admin:*; with it renders the page` | AC1 |

## Approach
1. **Registry, route and nav (AC1, R4).**
   - Add the route requirement in `registry.ts`. `registry.test.ts:33-44` checks it against openapi `x-permission: admin:*`.
   - Create the thin route file and regenerate `routeTree.gen.ts`.
   - Add the Governance nav item with the `Rocket` icon. `nav-filter.test.ts:66-79` then checks that the link uses its route requirement.
   - The guard (`route-permission-guard.tsx:17-34`) already renders the forbidden panel with `admin:*` from the requirement. `usePermission` / `permits` treat `admin:*` like any key (`permits.test.ts:17`), as `users.viewSessions` does today.
2. **Search schema (`data/search.ts`).**
   - Keys:
     - `page`, `pageSize` (1..100)
     - `app` (`APP_KEY_PATTERN`)
     - `environment` and `status` (enums typed `satisfies` the schema enums, as in `bug-reports/data/search.ts:11-14`)
     - `from` and `to` (YYYY-MM-DD)
     - `sort` (`z.enum(['created_at', 'deployed_at'])`)
     - `release` (`z.guid()`, the open detail)
   - Every key uses `.catch(undefined)` (page/pageSize as in bug-reports).
   - `FILTER_KEYS = ['app', 'environment', 'status', 'from', 'to']`. `sort` and `release` are not filters.
   - No free text and no PII in the URL (R5).
3. **Queries (`api/queries.ts`, R2).**
   - `releasesKeys = { all: ['releases'], lists(), list(p), live(p), details(), detail(id) }`. Strip undefined values as in `bug-reports/api/queries.ts:34-45`.
   - `toReleasesListParams(search)`:
     - `toPageParams` for limit/offset.
     - `app` only if it matches the pattern. The query param is `app`, not `app_key`.
     - `environment` and `status`.
     - `toAuditRange(from, to)` renamed to `created_from` / `created_to`.
     - `sort` only when it is `'deployed_at'` (ADR 0005: the default is omitted).
     - Typed `satisfies` the generated query type.
   - `toReleasesLiveParams(search)` = `{ app?, environment?, limit: 100, offset: 0 }`.
   - Query options:
     - List: `keepPreviousData`.
     - Live: `keepPreviousData`.
     - Detail: `staleTime: 0`.
   - Default gcTime: no PII in releases.
   - Types only from `components['schemas']`.
4. **Page layout (`index.tsx`), decision D1.** One page, three stacked parts and no tabs:
   - **Filter bar.** Shared by both sections. It is `role="search"` with the label "Filter releases".
   - **"Live now" section.** `<section aria-labelledby>` with an h3.
   - **"All releases" section.** `<section aria-labelledby>` with an h3 that has `tabIndex={-1}` so slice 2 can move focus to it after a delete.

   The detail sheet renders when `search.release` is set. One `lastOpener` ref (set by both sections' opener buttons on click) restores focus on close if the element is still connected. This replaces the per-row `openers` map in `bug-reports-table.tsx:41-52`, because the same release id can appear in both sections.
5. **Filters (`releases-filters.tsx`).** Copy `bug-reports-filters.tsx`:
   - App key: `TextFilter`.
   - Environment (Production, Staging) and Status (Pending, Deployed, Failed): `EnumFilter` (it has "Any").
   - Dates: `DateFilter` labels stay **"From"/"To"**. `DateFilter` builds `aria-labelledby` ids from the label (`audit-log-filters.tsx:292`), so a label with a space would break the IDREF. The helper text names the field: "Created date. Dates use your time zone: {zone}. The end date is included." Reuse the inverted-range alert.
   - **Sort, decision D3:** a labelled shadcn `Select` "Sort by" with "Created (newest first)" and "Deployed (latest first)".
     - Choosing Created writes `sort: undefined`. Choosing Deployed writes `'deployed_at'`. Both reset `page`.
     - When Deployed is chosen, a hint under it says "Releases that are not deployed are listed last."
   - Reset clears `FILTER_KEYS` and `page` only, so the sort stays.
6. **Live section (`releases-live.tsx`, AC2), decision D2.**
   - Own `useQuery(releasesLiveQueryOptions(toReleasesLiveParams(search)))` and `queryView`. ADR 0005: it fails independently of the list.
   - The description says: "The deployed release with the latest deploy time, per app and environment. Follows the App and Environment filters; Status and dates do not apply."
   - Table columns: App, Environment, Version (opener button), Deployed (`formatDateTime`), Commit (`shortSha` or "Unknown").
   - Rows render in API order, with no client sort or derivation (R1, "as the API returns it").
   - States:
     - Loading: `aria-busy` plus a `role=status` sr-only text.
     - Empty: "Nothing is live yet. No app has reported a deployed release." When the App or Environment filter is set: "No live release matches the app and environment filters."
     - Error: `role=alert` with Retry.
     - 403: `ForbiddenPanel variant='inline'`.
     - Truncated (`total > items.length`): "Showing the first {n} of {total} live releases. Filter by app to see the rest."
7. **List section (`releases-table.tsx` + `releases-columns.tsx`, AC3).**
   - Copy `bug-reports-table.tsx` (paging via `useTableUrlState`, `ensurePageInRange` on settled data, inverted range, 422 Reset, Retry, live region, `DataTablePagination`). Use `enableSorting: false` and the sort from the URL. Do **not** use the ADR 0005 three-state header cycle (see D3). Set `aria-sort="descending"` on the active sort column's `<th>` (Created or Deployed) and leave it off the others.
   - 403: `ForbiddenPanel variant='page'` replaces the section (copy lines 108-115).
   - Columns:
     - Created: `<time>`.
     - App.
     - Environment label.
     - **Version:** a native `<button>`, `dir="auto"`, text `toPlainLabel(version)`, `aria-label="Open release {version} of {app} ({environment})"`.
     - Status badge.
     - Deployed: time or a muted "Not deployed".
     - Changes: `formatNumber(changes_count)`.
     - Migrations: `migrationsLabel`.
   - Empty copy:
     - Unfiltered: "No releases reported yet. Releases appear here once an app or its deployment workflow reports them."
     - Filtered: "No releases match these filters." with Reset.
8. **Detail sheet (`release-detail-sheet.tsx`, AC4/AC5, R6).** Copy the shell and states of `bug-report-detail-sheet.tsx:41-124`:
   - Loading, 403 inline, 404 gone ("This release no longer exists.", then invalidate `releasesKeys.lists()` and the live keys), error + Retry.
   - Title: "Release {version}" (`toPlainLabel`). Description: "{app_key} · {environment label}".
   - `<dl>` fields:
     - Status badge.
     - Release ID (`<code>`).
     - App and Environment.
     - Version (`<bdi>`).
     - **Commit:** full `git_sha` in `<code class="break-all">`, or "Unknown (record created from a deploy report)". Not linked, because the repo URL is unknown.
     - Migrations: Yes, No or Unknown.
     - Created, Updated, and Deployed (or "Not deployed").
     - Created via: "App release report" for `app`, "Deployment report" for `deployer`.
     - Deployment PR and Deploy run: `HttpsLink` or "None".
     - Bug reports (see below).
   - **Images** section: `<ul>` of `<bdi>{toPlainLabel(name)}</bdi>` and `<code class="break-all">{toPlainLabel(digest)}</code>`, or "No images reported".
   - **Changes** section: `<ol>`, each item has:
     - Title: `<span dir="auto">{toPlainLabel(title)}</span>`.
     - Ticket: `ticket_id` as `<code>` when present.
     - Risk badge: "Low risk", "Medium risk" or "High risk", omitted when null.
     - PR: `HttpsLink`.

     When there are no changes: "No changes reported".
   - **`HttpsLink`** (local to the file):
     - `safeExternalHref(raw, { httpsOnly: true })`.
     - On success: an `<a href={safe.href} target="_blank" rel="noopener noreferrer" referrerPolicy="no-referrer">` with text `safe.href`, as in `bug-report-detail-sheet.tsx:146-164`.
     - Otherwise `<bdi>{toPlainLabel(raw)}</bdi>` and a muted "(not linked: not an https URL)".
     - null → "None".
     - No `dangerouslySetInnerHTML` and no other sink.
   - **Bug reports (AC5, Q15), decision D4:** "{open} open" and "{done} done".
     - A count > 0 is a TanStack `<Link to="/bug-reports" search={{ release: id, status: 'open' | 'done' }}>`.
     - A zero count is plain text.
     - When `open + done > 0`, add a link "All linked bug reports" with `search={{ release: id }}`.
     - Help text: "Includes reports linked by app version and inferred links."
     - No change to the Bug reports feature: `release` and `status` already combine in `bugReportsSearchSchema` (`bug-reports/data/search.ts:21-30`).
9. **Checks.** Run `pnpm format`, then all checks in `loop.config.md`. `pnpm api:types` must produce no diff, because no schema change is expected.

Rules:
- **R1:** the live view is not derived in the client.
- **R2:** only `getApi()`.
- **R4:** route and nav require `admin:*`, and 403 is handled per section.
- **R5:** the URL holds only enums, a key, days and uuids.
- **R6:** `toPlainLabel`, the https-only check and no sinks.
- **R7:** no bug-reports edits.
- **R8:** see the tests above.
- **R10:**
  - Labelled sections and tables with headers.
  - Native buttons with names.
  - Status as text.
  - Live regions.
  - Focus return.
  - Full sha and digest shown in the sheet as text, not only in a tooltip.
- **R11:** read-only staff view.

### Decisions taken in this plan (within ticket and spec; no owner question needed)
- **D1 Layout:** one page with "Live now" above "All releases" (spec §5.9 lists both). There are no tabs, because tabs would hide the live view and add URL state. Both consults recommend this.
- **D2 Live view and filters:** the live view follows the shared App and Environment filters (the API supports exactly these two) and ignores Status, dates and sort, which the copy states. One filter bar avoids a second set of controls. A second `DateFilter` would also duplicate its fixed ids (`audit-log-filters.tsx:292`). This follows the ux-architect consult, not the frontend-developer one.
- **D3 Sort:** the API has `sort` but no direction, and both orders are descending. ADR 0005's three-state header cycle (asc → desc → default) would offer states the API cannot serve, so the UI uses a labelled "Sort by" select plus `aria-sort="descending"` on the active column. The rest of ADR 0005 holds: the default is omitted from URL and request, and only API-sortable columns are marked. The nulls-last copy comes from `repository.py:163`.
- **D4 Bug-report links:** per-status links plus an "All" link. A zero count is not a link (no dead-end link). Q15 only requires "filtered by that release". Per-status is the more precise version of that.
- **D5 https check:** strict `https:` only, as AC4 says. It is an opt-in option on the shared `safeExternalHref`, so bug reports keeps its http(s) behaviour.
- **D6 Detail URL key:** `release`, mirroring bug reports' `report` key. It is a different route from bug reports' `release` filter, and the schemas are separate.
- **D7 Nav:** "Releases", `Rocket` icon, in Governance after Bug reports. Ming can rename it in review; it is not blocking.
- **D8 Delete placement (slice 2):** only in the detail sheet, not as a row action, to reduce accidental deletes.

## Specialist input used
- **ux-architect.**
  - Adopted:
    - Governance placement and the Rocket icon (rec 1).
    - Stacked sections with independent states (rec 2).
    - Live view follows app and environment (rec 2, open question 1).
    - Sort as a select (rec 3).
    - Reset keeps the sort (rec 3).
    - Columns (rec 4).
    - Detail content and empty copy (recs 5, 8).
    - Per-status count links, with zero as text (rec 6).
    - Do not mention admin-pan's `release.yml` in the UI; it is a follow-up (rec 8).
  - Adapted:
    - The detail key is `release`, not `id` (D6).
    - There is no copy button for the sha: the full sha is shown as text, which meets R10 without adding a clipboard feature.
  - Rejected: the "currently live" warning in the delete dialog (rec 7), for slice 2. The live list may be filtered or truncated, so the warning could be wrong. Revisit in PAN-048b only if it uses `/releases/live?app=&environment=` for that record.
- **frontend-developer.**
  - Adopted:
    - The structure (rec 1).
    - The search keys (rec 2).
    - The `toAuditRange` reuse renamed to `created_*` (Findings).
    - `staleTime: 0` for detail (rec 5).
    - The `toPlainLabel` / scheme-check rendering (rec 5).
    - The 404, 403 and error states copied from the bug-report sheet (rec 5).
    - Tests (rec 8).
    - Delete only in the detail sheet (open question 7, D8).
  - Rejected:
    - An independent live view (rec 3), see D2.
    - Leaving the https check loose (risk 1), see D5.
  - Verified open question 6: nulls are last (`repository.py:163`).
- **Security / auth (no consult dispatched; covered here).**
  - R4: the route requirement uses the API's `admin:*`, and the registry test pins it to openapi. The nav and command palette filter through the same requirement. A 403 is handled per section and in the sheet.
  - R6:
    - Every CI string goes through `toPlainLabel` in a text node.
    - Links require `https:` via the URL parser and use the normalised `href`.
    - `rel="noopener noreferrer"` and `referrerPolicy="no-referrer"`.
    - Tests cover `javascript:`, `data:`, `http:` and an HTML title.
  - R5: releases carry no PII, and the URL holds no free text.

## Assumptions
- PAN-046, PAN-046b and PAN-047 are MERGED (board lines 67-69), so `/bug-reports?release=&status=` is the live link target.
- `src/api/openapi.json` and `schema.d.ts` are current for the release operations (PAN-041). If `pnpm api:types` shows a diff, stop and record it; do not hand-edit types.
- `TanStack Link` with `search={{ release, status }}` typechecks against `bugReportsSearchSchema`. If the inferred type requires other keys, pass them as `undefined`; do not change the bug-reports schema.
- Hotspots: no other ticket is `IN_PROGRESS`, `REVIEW` or `DONE` (`work/backlog.md`: only PAN-048 is active). `sidebar-data.ts`, `registry.ts` and `routeTree.gen.ts` are shared files that later tickets may also touch.
- `formatNumber` and `formatDateTime` from `src/lib/format.ts` are used for all numbers and dates (ADR 0008).

Follow-ups (not in this diff, R7). The orchestrator records them:
1. PAN-022 / admin-pan `release.yml`: report admin-pan's own releases to org-admin-api so that it is the first reporter (ticket note, ux-architect rec 8).
2. `work/decisions.md` or an ADR 0005 amendment: for an API `sort` without a direction, use a "Sort by" select plus `aria-sort` on the active column (D3).
3. `audit-log-filters.tsx:292`: `DateFilter` derives a fixed DOM id from its label. Two instances on a page, or a label with a space, give duplicate or broken `aria-labelledby` IDREFs. Use `useId` (latent a11y bug; affects audit log and bug reports).
4. Optional: extract the duplicated `SafeLink` / `HttpsLink` into `src/components/` once a third screen needs one.

## Blocking questions
None.

## Split proposal
**Slice 1 — this plan (PAN-048):** read side. It covers:
- AC1-AC5.
- AC7: the states, filters, sort, live view, detail with empty fields, the link, and the detail 404.

**Slice 2 — proposed PAN-048b "Release log: delete a wrong record":** AC6, plus the AC7 tests for delete confirm, cancel and 404. It depends on PAN-048. Design to carry forward:
- `registry.ts` `ACTIONS['releases.delete'] = perm('admin:*', 'DELETE /api/v1/releases/{release_id}')`. The sheet's "Delete release" button is wrapped in `<Can action='releases.delete'>`. It sits in the sheet only (D8).
- `useDeleteReleaseMutation(api, options)` in `features/releases/api/queries.ts`:
  - `retry: false` and `meta: { handlesOwnErrors: true }`. Never optimistic (R9). No If-Match, because the API has no ETag for releases.
  - On 204:
    - `removeQueries(releasesKeys.detail(id))`.
    - Invalidate `releasesKeys.all` (list and live).
    - Invalidate `bugReportsKeys.all`, because linked reports become "Linked release deleted" (`release_id` SET NULL).
  - On 404 or an unknown outcome (`isUnknownOutcome`): invalidate the same keys.
- `release-delete-dialog.tsx` on `ConfirmDialog`, following `roles/components/role-delete-dialog.tsx`:
  - Title: "Delete release?"
  - Body names **app**, **environment** and **version** (`toPlainLabel`): "Delete the release record **{app} · {environment} · {version}**? This removes the record only; nothing that is deployed changes. Linked bug reports lose their release link. A retried CI write may recreate this record."
  - Buttons: Cancel (initial focus, Radix AlertDialog default) and "Delete release" (destructive), with pending text "Deleting…".
  - In-flight guard: the `inFlight` ref.
- `features/releases/data/errors.ts` `releaseDeleteError(error)`, with unit tests:
  - 403 → inline `ForbiddenPanel` (`forbiddenCopy`).
  - 404 → close the dialog and the sheet (clear `release`) and toast "This release was already deleted." Focus moves to the "All releases" heading.
  - Other errors → the API message in `role=alert` inside the dialog, which stays open.
  - Unknown outcome → "Couldn't confirm the delete. The list was refreshed."
- Success: close the dialog and the sheet. Toast "Release deleted." and announce it in a live region. Focus moves to the "All releases" h3 (`tabIndex=-1`, added in slice 1).
- Tests:
  - The confirmation names app, environment and version, and shows the recreate and bug-report sentences.
  - Cancel sends no request.
  - Confirm sends exactly one DELETE. While it is held, the row is still present (not optimistic). On success, list, live and bug-report queries refetch.
  - 404, 403 and 500 paths.
  - A user without `admin:*` sees no Delete button.

## Screens
| Route | Permission | States (loading / empty / error / 403 / happy) | User actions → mutation | Invalidates |
|---|---|---|---|---|
| `/releases` (live section) | `admin:*` (`GET /releases/live`) | loading, empty (unfiltered / filtered), error + Retry, 403 inline, truncated note, rows | open detail | — |
| `/releases` (list section) | `admin:*` (`GET /releases`) | loading, empty (unfiltered / filtered + Reset), error + Retry, 422 + Reset, inverted range, 403 page panel, rows + paging | filter, sort, page, open detail | — |
| `/releases?release=<id>` (detail sheet) | `admin:*` (`GET /releases/{id}`) | loading, 404 gone, 403 inline, error + Retry, full, empty fields | follow count links to `/bug-reports` | 404 → `releasesKeys.lists()`, live keys |

## API calls used
`GET /api/v1/releases`, `GET /api/v1/releases/live`, `GET /api/v1/releases/{release_id}`, all through `getApi()` in `src/features/releases/api/queries.ts`. `DELETE /api/v1/releases/{release_id}` comes in slice 2.
