Status: READY

# Plan — PAN-046: Bug reports: list, detail, mark done, reopen and note

> **This plan covers slice 1 of 2** (see `## Split proposal`): the read side. Slice 1 is the list, filters, detail sheet, release-match states, route and nav, and the R5/R6 helpers. Slice 2 (proposed **PAN-046b**) adds mark done, reopen, the note editor, `If-Match`/412 and the ETag ADR.

## Spec summary
`docs/spec-v1.md` §5.8 (owner, 2026-11-30):
> - **List:** newest first, paginated; filters app, status (`open` / `done`), date range; shows app, description preview, reporter, status, app version and linked release.
> - **Detail:** description, page URL, app version, user agent, linked release, handler, resolution note, images. Text from apps and users is untrusted: plain text only, links only after a scheme check (R6). `release_match = inferred` is labelled as a guess.
> - **Actions:** mark done, reopen, edit the staff-only resolution note; `If-Match` is sent and 412 handled. *(slice 2)*
> - **Images:** … *(PAN-047; out of this ticket)*
> - **Access (owner, 2026-11-30):** super admin and the admins of each app. Super admin works today (`admin:*`). **Gap:** the API has no app-scoped read … Per-app access waits on org-admin-api (Q16).
> - **Privacy:** the reporter's email is PII; never in URLs, logs or error reports (R5).
> - **Not in v1:** delete, video, notifications, dashboard tile.
>
> API: `GET /api/v1/bug-reports`, `GET/PATCH /api/v1/bug-reports/{id}` … (`admin:bug-reports:read` / `:write`; seeded but granted to no role, so only `admin:*` holders see the screen until a role gets them).

Ticket AC2 adds the `release_id` filter (ticket line 23). Spec §8 Q15 (answered "yes"): PAN-048 will link a release's bug-report counts to this list filtered by release, so the URL key chosen here (`release`) is a contract for PAN-048. UI language is English (Q3, ADR 0008).

## Acceptance criteria → verification
Slice 1 covers AC1 (read half), AC2, AC3, AC4 and the AC7 tests marked (S1). The rest moves to PAN-046b.

| # | Criterion | How the reviewer verifies it |
|---|---|---|
| 1a | The Bug reports route and nav item need `admin:bug-reports:read` (R4); a 403 is handled. | `registry.ts` has `'/_authenticated/bug-reports/': perm('admin:bug-reports:read', 'GET /api/v1/bug-reports')` and `bugReports.view`. `registry.test.ts` passes (checks `x-permission` in the snapshot). `nav-filter.test.ts › bug reports nav item: granted → shown, denied → hidden, unknown → shown`. `bug-reports-table.test.tsx › 403 on the list shows the forbidden page panel, no rows`. `bug-report-detail-sheet.test.tsx › 403 on the detail shows the inline forbidden panel`. |
| 1b | Done, reopen and note need `:write`. | **Slice 2 (PAN-046b).** |
| 2 | List: newest first, server-paginated. Filters app, status, date range and release (`release_id`) live in URL search params. Shows app, preview, reporter, status, app version and linked release. No email in any URL (R5). | `queries.test.ts › toBugReportsListParams maps page/pageSize/app/status/from/to/release to limit/offset/app_key/status/from/to/release_id and drops invalid values`. `bug-reports-table.test.tsx › renders rows in API order with all six columns`, `› filters write URL keys and reset to page 1`, `› pagination sends offset`, `› no '@' in the search state after filtering and opening a report`. `search.test.ts › crafted search is cleaned`. |
| 3 | Detail shows every field of the API read. Text from apps and users renders as plain text. `page_url` becomes a link only after an http(s) scheme check (R6). | `bug-report-detail-sheet.test.tsx › shows every BugReportRead field`, `› HTML in description/note/display name renders as text (no element created)`, `› page_url: https → link with rel noopener noreferrer; javascript:/data:/relative → plain text, no <a>`. `safe-external-href.test.ts`, `plain-label.test.ts › toPlainText …`. `grep -r dangerouslySetInnerHTML src/features/bug-reports` is empty. |
| 4 | `reported`, `inferred` (labelled as a guess) and `none` are distinguished, including a linked release that was deleted (`release: null`). | `release-match.test.ts` (table-driven: reported+release, inferred+release, none, reported+null, inferred+null, unknown value). `bug-reports-table.test.tsx › release column shows version, "guess" label, "No release" and "Linked release deleted"`. `bug-report-detail-sheet.test.tsx › inferred shows visible "Guess" text and the explanation`. |
| 5 | Done/reopen confirm naming the report; not optimistic; `If-Match`; 412 keeps note and offers reload (R9). | **Slice 2 (PAN-046b).** |
| 6 | After a change, list and detail are invalidated and the result is announced (R10). | **Slice 2 (PAN-046b).** |
| 7 | Tests: list states (loading, empty, error, 403), filters, done, reopen, note edit and clear, 412, 404, read-only user. | (S1) `bug-reports-table.test.tsx` loading / empty / filtered-empty / error+retry / 422 reset / 403. Filters as in row 2. `bug-report-detail-sheet.test.tsx › 404 shows "This bug report no longer exists."`. Read-only display: `› note is shown as text, no edit controls exist in slice 1`. Done, reopen, note, 412, PATCH 404 and read-only *write* gating → PAN-046b. |
| R8 | Checks are green. | `pnpm typecheck && pnpm lint && pnpm format:check && pnpm test && pnpm build`. |

## Files to create / modify
| File | Change | Required because |
|---|---|---|
| `src/lib/permissions/registry.ts` | Add route `'/_authenticated/bug-reports/'` = `perm('admin:bug-reports:read', 'GET /api/v1/bug-reports')`. Add action `'bugReports.view': perm('admin:bug-reports:read', 'GET /api/v1/bug-reports/{report_id}')`. | AC1, R4. Typecheck forces the route entry (`satisfies Record<AuthenticatedRouteId, …>`). |
| `src/components/layout/data/sidebar-data.ts` | "Bug reports" item (lucide `Bug`) in **Governance** after Audit log, `url: '/bug-reports'`, `permission: RP['/_authenticated/bug-reports/']`. | AC1. One entry gates sidebar and command menu. |
| `src/components/layout/nav-filter.test.ts` | Add one case for the bug-reports item (granted/denied/unknown). | AC1 test. |
| `src/routes/_authenticated/bug-reports/index.tsx` | Thin route: `validateSearch: bugReportsSearchSchema`, `component: BugReports`. | AC1/AC2. |
| `src/routeTree.gen.ts` | Regenerated by the router plugin (do not hand-edit). | New route. |
| `src/features/bug-reports/index.tsx` | Page: header, title "Bug reports", subtitle "Reports sent from mmlabs apps. Newest first.", renders `BugReportsTable`. Comment `// Route permission: admin:bug-reports:read`. | AC2. |
| `src/features/bug-reports/data/search.ts` | zod search schema (see Approach §2). | AC2, R5. |
| `src/features/bug-reports/data/search.test.ts` | Unit tests for the schema. | R8. |
| `src/features/bug-reports/data/release-match.ts` | Pure `describeRelease(release_match, release)` → view model `{ kind: 'reported' \| 'inferred' \| 'none' \| 'deleted' \| 'unknown', version?, environment?, label, explanation }`. | AC4. |
| `src/features/bug-reports/data/release-match.test.ts` | Table-driven tests. | AC4, R8. |
| `src/features/bug-reports/api/queries.ts` | `bugReportsKeys`, `toBugReportsListParams`, `bugReportsQueryOptions`, `bugReportQueryOptions` (detail). | AC2/AC3, R2. |
| `src/features/bug-reports/api/queries.test.ts` | Param mapping, keys and request URL tests on `fakeApi`. | R8. |
| `src/features/bug-reports/components/bug-reports-table.tsx` | Server-paginated table modelled on `audit-log-table.tsx`, plus the `report` param that opens the sheet. | AC2, R10. |
| `src/features/bug-reports/components/bug-reports-columns.tsx` | Columns: Created, App, Description (button opening the detail), Reporter, Status, App version, Release. | AC2. |
| `src/features/bug-reports/components/bug-reports-filters.tsx` | Filters: App key (text), Status (enum), From/To date, Release ID (uuid text), Reset. | AC2. |
| `src/features/bug-reports/components/bug-report-status-badge.tsx` | Text badge "Open" / "Done" (not colour only). | AC2, R10. |
| `src/features/bug-reports/components/release-match-label.tsx` | Renders the `describeRelease` view model (compact in the list, with explanation in the detail). | AC4. |
| `src/features/bug-reports/components/bug-report-detail-sheet.tsx` | Sheet driven by the `report` search param. Fetches the detail and renders every field read-only. | AC3/AC4. |
| `src/features/bug-reports/components/bug-reports-table.test.tsx` | List states, filters, pagination, PII-in-URL, opening detail. | AC2/AC7. |
| `src/features/bug-reports/components/bug-report-detail-sheet.test.tsx` | Fields, R6 cases, release states, 404, 403, error. | AC3/AC4/AC7. |
| `src/lib/plain-label.ts` | Add `toPlainText(s)`: multi-line variant of `toPlainLabel`. It keeps `\n` and `\t`, turns `\r\n`/`\r` into `\n`, turns other C0/C1 controls and U+2028/2029 into `\n`/space, strips the same bidi/zero-width set, and does not trim inner whitespace (trims outer). | R6. Used for `description` and `resolution_note`. |
| `src/lib/plain-label.test.ts` | Tests for `toPlainText` (newlines kept, U+202E and U+200B stripped, `<img onerror>` unchanged as text). | R8. |
| `src/lib/safe-external-href.ts` | `safeExternalHref(raw: string \| null \| undefined): { href: string; host: string } \| null`, using `new URL(raw)`, with protocol `http:`/`https:` only. Returns the normalised `u.href` and `u.host` (punycode). | AC3, R6. Shared by PAN-048 (release PR / run URLs). |
| `src/lib/safe-external-href.test.ts` | `javascript:`, `JaVaScRiPt:`, leading space/tab + `javascript:`, `data:`, `vbscript:`, `//evil.com`, `/relative`, `''`, `null`, `HTTP://Example.com/x` → accepted & normalised, IDN host → punycode `host`. | R8. |
| `src/features/audit-log/components/audit-log-filters.tsx` | **Only** add `export` to `EnumFilter`, `TextFilter`, `DateFilter` (no behaviour change). | Reuse the tested, accessible filter controls instead of copying ~140 lines. The follow-up to lift them into `src/components/filters/` is recorded in Assumptions. |

The feature imports from other features. `toAuditRange`, `isRangeInverted`, `parseDay`, `formatDay`, `localZoneLabel` and `shortId` come from `@/features/audit-log/lib/format`. `APP_KEY_PATTERN` comes from `@/features/apps/data/app-schema` (pinned to the OpenAPI by its test). Cross-feature imports already exist (`apps` → `users`). No other files change.

## Tests to write
All UI tests use Vitest browser mode with `fakeApi` / `json` / `apiError` / `testQueryClient` from `src/test-utils/api.ts` (network-layer mock, no MSW), injected through an `api` prop. The harness is like `audit-log-table.test.tsx`: local `search` state + `NavigateFn`, rendering the search JSON in `data-testid='search'`. Use `WithPermissions` / `fakePermissionSource` where permission state matters.

| Test (file › name) | Covers |
|---|---|
| `data/search.test.ts › keeps valid page, pageSize, app, status, from, to, release, report` | AC2 |
| `data/search.test.ts › drops invalid values: app '<script>', status 'closed', release 'x', report 'x', from '2026-13-40', pageSize 10000 (clamped/caught), unknown keys like email are not in the output type` | AC2, R5, R6 |
| `api/queries.test.ts › toBugReportsListParams: page 2/pageSize 20 → limit 20 offset 20; app → app_key; status; release → release_id; from/to local days → ISO from (inclusive) and next-day to (exclusive)` | AC2 |
| `api/queries.test.ts › toBugReportsListParams omits empty or invalid app/release and never sends reporter_id, app_version or release_match` | AC2, R7 |
| `api/queries.test.ts › bugReportsQueryOptions sends GET /api/v1/bug-reports?limit=20&offset=0 with only set params; key is ['bug-reports','list',{…}] with no email` | AC2, R2, R5 |
| `api/queries.test.ts › bugReportQueryOptions sends GET /api/v1/bug-reports/{id}; key ['bug-reports','detail',id]; staleTime 0` | AC3 |
| `api/queries.test.ts › list and detail gcTime equal BUG_REPORTS_GC_TIME_MS (≤ 5000); clearOnAuthChange removes bug-reports keys` | R5 (PII in memory) |
| `data/release-match.test.ts › reported+release → version, environment, no guess` | AC4 |
| `data/release-match.test.ts › inferred+release → version + "Guess" label + explanation` | AC4 |
| `data/release-match.test.ts › none → "No release"` | AC4 |
| `data/release-match.test.ts › reported/inferred + release null → "Linked release deleted" (kind deleted, differs from none); inferred+null keeps the "was a guess" note` | AC4 |
| `data/release-match.test.ts › unknown release_match value → kind unknown, neutral "Unknown link", no throw` | AC4 (API: tolerate unknown values) |
| `bug-reports-table.test.tsx › loading: table aria-busy and "Loading bug reports…" status` | AC7 |
| `bug-reports-table.test.tsx › renders rows in API order (newest first is the API's) with Created, App, Description, Reporter, Status, App version, Release` | AC2 |
| `bug-reports-table.test.tsx › reporter cell shows display_name, or the short reporter id when display_name is null; the email is not in the list DOM` | AC2, R5 |
| `bug-reports-table.test.tsx › release column shows version, "Guess", "No release" and "Linked release deleted"` | AC4 |
| `bug-reports-table.test.tsx › empty: "No bug reports yet."; filtered-empty: "No bug reports match these filters." with Reset` | AC7 |
| `bug-reports-table.test.tsx › error: alert "Couldn't load bug reports." + Retry refetches` | AC7 |
| `bug-reports-table.test.tsx › 422: "The API rejected these filters." + Reset clears filter keys` | AC2 |
| `bug-reports-table.test.tsx › 403: page ForbiddenPanel, no rows, no filters` | AC1, AC7 |
| `bug-reports-table.test.tsx › filters: status select, app key text, release id text, from/to dates write status/app/release/from/to to the URL, reset page, and the request carries status/app_key/release_id/from/to` | AC2 |
| `bug-reports-table.test.tsx › invalid app key / release id text shows a linked field error and is not sent` | AC2, R10 |
| `bug-reports-table.test.tsx › inverted date range: alert, no request` | AC2 |
| `bug-reports-table.test.tsx › pagination: next page sends offset 20` | AC2 |
| `bug-reports-table.test.tsx › opening a report sets search.report to its id; closing removes it; focus returns to the row's description button` | AC3, R10 |
| `bug-reports-table.test.tsx › after filtering and opening a report, JSON.stringify(search) contains no '@' and no request URL contains '@'` | AC2, R5 |
| `bug-report-detail-sheet.test.tsx › shows every BugReportRead field: id, app_key, status, created_at, updated_at, reporter display name + email + id, org_id, app_version, release (version, environment, status, deployed_at, git sha, PR / run links), release match label, page_url, user_agent, description, handler + handled_at, resolution_note, attachments count` | AC3 |
| `bug-report-detail-sheet.test.tsx › HTML/script text in description, resolution_note, display_name, app_version and user_agent is rendered as literal text (no img/script element in the sheet)` | AC3, R6 |
| `bug-report-detail-sheet.test.tsx › bidi (U+202E) and zero-width (U+200B) characters are stripped from displayed text; description newlines are preserved` | AC3, R6 |
| `bug-report-detail-sheet.test.tsx › page_url https://… → <a href=normalised> with target _blank, rel "noopener noreferrer", referrerpolicy no-referrer; javascript:alert(1), data:…, /relative → plain text, no anchor` | AC3, R6 |
| `bug-report-detail-sheet.test.tsx › release deployment_pr / deploy_run_url: http(s) → link; javascript: → text` | AC3, R6 |
| `bug-report-detail-sheet.test.tsx › inferred shows visible "Guess" and the explanation; deleted release shows "Linked release deleted"` | AC4 |
| `bug-report-detail-sheet.test.tsx › handler: open → "Not handled"; done with handler null → "Unknown (account deleted)"` | AC3 |
| `bug-report-detail-sheet.test.tsx › resolution_note null → "No note"; note is plain text; no edit control is rendered` | AC3 (slice-1 read-only) |
| `bug-report-detail-sheet.test.tsx › attachments missing or [] → "None"; 2 items → "2 images" and no image request is made` | AC3, PAN-047 boundary |
| `bug-report-detail-sheet.test.tsx › 404: "This bug report no longer exists." and no Retry` | AC7 |
| `bug-report-detail-sheet.test.tsx › 403: inline ForbiddenPanel` | AC1 |
| `bug-report-detail-sheet.test.tsx › other error: alert + Retry` | R8 |
| `nav-filter.test.ts › bug reports nav item: granted → shown, denied → hidden, unknown → shown` | AC1 |
| `src/lib/safe-external-href.test.ts` (cases listed in Files) | R6 |
| `src/lib/plain-label.test.ts › toPlainText …` | R6 |

## Approach
1. **Registry, route, nav (R4).** Add the route and `bugReports.view` entries to `registry.ts`. Use `perm()`, not `superOf()`: the operations have no `x-requires-super`. Add the thin route file and run the dev server/build so `routeTree.gen.ts` regenerates. Add the sidebar item to Governance. `RoutePermissionGuard` and `filterNavGroups` then handle the route and nav, so there is no new auth code. Fail-open on `unknown` is by design (ADR 0004).
2. **Search schema** (`data/search.ts`, R5). Copy the audit-log pattern. Every key uses `.optional().catch(undefined)`:
   - `page`, `pageSize`: numbers, as in audit-log. `pageSize` is caught to 20 when > 100 or < 1 (API `limit` ≤ 100).
   - `app`: `z.string().regex(APP_KEY_PATTERN)`
   - `status`: `z.enum(['open','done'])`. Use `components['schemas']['BugReportStatus']` for the type and a `satisfies` check, not a hand copy.
   - `from`, `to`: `yyyy-MM-dd` days
   - `release`: `z.guid()` (maps to `release_id`)
   - `report`: `z.guid()` (the open detail)

   There is no free text, no email and no `reporter`. `release` is the key PAN-048 must use to link a release's reports (Q15).
3. **Queries** (`api/queries.ts`, R2):
   - `BugReportsListParams = NonNullable<paths['/api/v1/bug-reports']['get']['parameters']['query']>`.
   - `bugReportsKeys = { all: ['bug-reports'], lists(), list(params) (undefined entries dropped, as audit-log does), details(), detail(id) }`.
   - `toBugReportsListParams(search)`: uses `toPageParams` + `toAuditRange(from, to)` (local days, `to` = start of the next local day, exclusive, so the end day is included). It maps `app` → `app_key` only when it matches `APP_KEY_PATTERN`, `release` → `release_id` only when it is a uuid, and `status` as is.
   - `bugReportsQueryOptions(params, api = getApi())`: `GET /api/v1/bug-reports`, `placeholderData: keepPreviousData`, `gcTime: BUG_REPORTS_GC_TIME_MS` (5000, like the users sessions/picker keys, because rows carry reporter emails).
   - `bugReportQueryOptions(id, api = getApi())`: `GET /api/v1/bug-reports/{report_id}`, `staleTime: 0`, same `gcTime`.
   - Both use `unwrap` and the `// eslint-disable-next-line @tanstack/query/exhaustive-deps` comment, as in the existing features.
   - No persister and no zustand copy. `clearOnAuthChange` already clears all queries; a test pins it for these keys.
4. **Filters** (`bug-reports-filters.tsx`):
   - Use `role='search' aria-label='Filter bug reports'` and the exported `EnumFilter` (Status: Open/Done), `TextFilter` (App key, validated by `APP_KEY_PATTERN`; Release ID, validated as uuid) and `DateFilter` (From/To).
   - Show the time-zone hint "Dates use your time zone: … The end date is included.", the inverted-range alert linked with `aria-describedby`, and Reset when any filter is set.
   - Every change sets `page: undefined`.
   - The app filter is a text input, not an apps picker. `GET /api/v1/apps` needs `admin:apps:read`, which a bug-reports-only reader may lack, and audit-log uses the same control.
   - The release filter is a uuid input. There is no release list until PAN-048, and the release endpoints are `admin:*`. When the current page's rows have `release.id === search.release`, the filter shows a hint "Release <version>" as plain text.
5. **Table** (`bug-reports-table.tsx`): mirror `audit-log-table.tsx`.
   - `useTableUrlState` for paging, `queryView(q)`, page `ForbiddenPanel` on 403, the 422 "API rejected these filters" + Reset branch, the inverted-range guard (`enabled: !inverted`), `ensurePageInRange`, and an sr-only `role=status` announcer ("N reports, page X of Y" / empty copy).
   - `Table aria-label='Bug reports'`, no sorting control (the API order is `created_at DESC, id DESC`).
   - Columns:
     - Created: `formatDateTime`.
     - App: `app_key` text.
     - Description: `toPlainLabel(description_preview)` in a `<button>` with `dir='auto'`, one line truncated with CSS (`truncate max-w-*`). Its accessible name is the preview text. It opens the detail.
     - Reporter: `toPlainLabel(display_name)` in `<bdi>`, else `shortId(reporter.id)` with sr-only "user". **No email in the list.**
     - Status: badge.
     - App version: `toPlainLabel` in `<bdi>`, else muted "—".
     - Release: compact `ReleaseMatchLabel`.

     Nothing goes into a `title` attribute.
   - Opening a row: `navigate({ search: prev => ({ ...prev, report: row.id }) })`. Remember the opener button (ref keyed by row id) so focus returns to it on close. The sheet is rendered when `search.report` is set. Closing sets `report: undefined`. The `report` key is not a filter: it is not in `RESET_KEYS` and does not reset the page.
6. **Detail sheet** (`bug-report-detail-sheet.tsx`). Decision: a **sheet driven by the `report` search param**, not a separate route. Reasons are under Specialist input.
   - `Sheet` + `SheetTitle` "Bug report {shortId(id)}" + `SheetDescription` "{app_key} · {formatDateTime(created_at)}". There is no email or description in the title.
   - `useQuery(bugReportQueryOptions(id, api))` through `queryView`:
     - 403: inline `ForbiddenPanel`.
     - 404: "This bug report no longer exists." with no retry. Also `invalidateQueries(bugReportsKeys.lists())` so the list drops the row.
     - Other errors: alert + Retry.
     - Pending: "Loading bug report…" with `aria-busy`.
   - Body, a `<dl>` of `Field`s (same `Field` shape as `users-detail-sheet.tsx`):
     - Status badge, then Report ID (`code`), App (`app_key`).
     - Reporter: display name (`toPlainLabel` in `<bdi>`, or "Unnamed user"), email in `<bdi>` (DOM only), and user ID (`code`).
     - Organization ID (or "None"), Created, Updated, App version.
     - Release: `ReleaseMatchLabel` full variant with version, environment, release status, deployed at, short git sha, and the PR / deploy-run links through `safeExternalHref`. It is plain text only: no link to a release screen until PAN-048, and that screen is `admin:*`.
     - Page URL: when `safeExternalHref` succeeds, `<a href={href} target='_blank' rel='noopener noreferrer' referrerPolicy='no-referrer'>` whose text is the normalised `href` (so the punycode host is visible), followed by muted "(opens a page reported by the app)". Otherwise `toPlainLabel(raw)` as text.
     - User agent: monospace, `break-all`, `toPlainLabel`.
     - Handler: open → "Not handled". Done with a handler → display name + `formatDateTime(handled_at)`. Done with `handler: null` → "Unknown (account deleted)".
     - Attachments: `(attachments ?? []).length` → "None" / "1 image" / "N images". No fetch: PAN-047 owns images.
   - Then sections "Description" and "Resolution note (staff only)". They render `toPlainText(…)` in `<p dir='auto' className='whitespace-pre-wrap break-words'>`. A null note shows "No note".
   - The sheet holds no write controls in slice 1.
7. **Release labelling** (`describeRelease`, AC4). The function is pure and does not use an exhaustive `never` switch, so an unknown value falls to `unknown` (R-6 in the API consult).
   - `reported` + release: "{version} ({environment})".
   - `inferred` + release: "{version} ({environment})" + a visible outlined "Guess" badge. The detail explanation is "Inferred: the app sent no known version, so the production release live at report time was linked."
   - `none`: "No release". The detail adds "The app did not report a version that matches a release, and none was inferred."
   - `reported`/`inferred` + `null`: "Linked release deleted". For inferred, the detail adds "(was a guess)".
   - Unknown value: "Unknown link".

   Version and environment strings go through `toPlainLabel`. The list compact variant shows the same text, so the "Guess" word is visible text and not colour or tooltip only (R10).
8. **R6 helpers.** Add `toPlainText` to `src/lib/plain-label.ts` next to `toPlainLabel`, and the new `src/lib/safe-external-href.ts` as shown in the appsec consult, returning `{ href: u.href, host: u.host }`. Never use `dangerouslySetInnerHTML`, never linkify description or note, and never put `page_url` in an admin-pan URL or a log.
9. **R5.** The email appears only as a text node in the detail sheet. It never appears in search params, query keys, `document.title`, toasts, status announcements, `title` attributes or console output. The test asserts that no `'@'` appears in the search state or request URLs.
10. Run `pnpm format` and all R8 checks.

Rules: R1 (only org-admin-api), R2 (generated types, `src/api` client), R4 (registry + guard + 403), R5 (no email in URL/keys/list), R6 (text nodes, scheme check, bidi strip), R7 (four filters only, read-only slice), R8 (tests above), R10 (labelled filters, semantic table, status region, focus return, text badges), R11 (no delete/notifications).

## Specialist input used
- **api-platform-engineer.**
  - Adopted: the contract as built (list fields have no description/page_url/note; `attachments` optional; `from` inclusive / `to` exclusive aware datetimes; end day + 1; `release_id` matches any match type; tolerate unknown `release_match`; deleted release = `reported|inferred` + `null`; untrusted fields list; CI URLs untrusted; no email filter; detail short `staleTime`).
  - Adopted: Q3, do not add `app_version` / `release_match` filters. Recorded as a follow-up.
  - Adopted: Q4, no link to the release screen in PAN-046.
  - Q1 (date rule): local days, same as audit-log.
  - Q2: show an attachments count only; CSP `blob:` stays in PAN-047.
  - The PATCH/412/ETag findings are carried into the PAN-046b sketch.
- **frontend-developer.**
  - Adopted: the audit-log structure and patterns, `queryView`/`ForbiddenPanel`, `toAuditRange` reuse, a uuid input for release, a `report` search param for the detail sheet, the release view model as a pure tested function, a real button per row, text badges, empty vs filtered-empty, and the test list.
  - Q5: sheet, as recommended.
  - Q3: email in the detail only.
- **ux-architect.**
  - Adopted: Governance group + `Bug` icon, no badge/count, the column set (plus Created), labelled toolbar filters with reset-to-page-1 and "Clear"/Reset, the distinct empty states, release labelling copy (visible "Guess", "No release" with an explanation in the detail, deleted ≠ none), the `<dl>` detail, `whitespace-pre-wrap`, page_url host visible, `aria-busy` loading, and the live result count.
  - **Rejected:** a separate `/bug-reports/$reportId` route. Every existing feature (users, apps, organizations, roles, audit-log) uses a detail sheet. A `report` uuid search param gives the same deep link, reload and shareability, keeps the list context and filters behind the sheet, needs no second registry entry, and 404/403 are handled inside the sheet.
  - **Rejected:** a release *select* narrowed by app. No release list is available to `:read` holders (release endpoints are `admin:*`, screen is PAN-048), so a validated uuid input is used, with a version hint from the rows.
  - **Rejected:** an apps-list select for the app filter, because it needs `admin:apps:read` (identity consult). A validated text input is used, as in audit-log.
  - Deferred to PAN-046b: the note field inside the mark-done dialog. Slice 2 is planned to keep the status and note PATCHes separate.
- **identity-access-engineer.**
  - Adopted: a single route entry with `perm()`, no `superOf`, `bugReports.view`, the nav-filter test, `queryView` + `ForbiddenPanel`, no learned denial, no "my apps" client filtering, cross-links only when the target route isn't denied (in practice none in slice 1: release is plain text and the reporter is not linked to the user screen), and no persister or zustand copy.
  - Write-action ids (`bugReports.markDone`, `bugReports.reopen`, `bugReports.editNote`), the fail-closed missing-ETag rule and the `unknown`-source 403 test go to PAN-046b.
- **appsec-engineer.**
  - Adopted: `toPlainLabel` for single-line fields, a new multi-line `toPlainText`, `safeExternalHref` using the normalised `href` with the punycode host shown, its test cases, CI URLs through the same helper, the unknown `release_match` → neutral label, the `report` uuid validated before any request (zod drops it, so no call is made), the email kept out of the list and out of all URLs/keys/titles/toasts, short `gcTime`, the crafted-search test, and the CSP untouched (PAN-047).
  - Q4 (page_url clickable?): clickable after the scheme check with a visible "opens a page reported by the app" hint. The API already strips query and fragment at submit (`text.reduce_page_url`), which limits the token risk.
  - The fail-closed `If-Match` rule goes to PAN-046b.
- **CORS (orchestrator note) verified.** `/home/user/mmlabs-online/org-admin-api/app/core/cors.py:45-48`: the admin policy allows `Authorization, Content-Type, If-Match` and exposes `Retry-After, ETag, X-Request-ID, …`. The ETag risk raised by three consults is therefore not a blocker for PAN-046b.

## Assumptions
- **Split accepted by the orchestrator.** If it prefers one ticket, slice 2 below is already designed and can be appended. The rule-2 guide (> ~500 lines) is clearly exceeded: about 1,500 production lines plus tests for the whole ticket.
- Date range uses browser-local days, with the end day included (`to` = next local midnight), and the hint is shown in the UI. This is the established audit-log rule, not an owner question.
- The list shows no reporter email (data minimisation, spec §5.8 Privacy). The detail shows it as text. Triage staff can still read it in the detail.
- Page size options and the default (20) follow `DataTablePagination` / audit-log.
- Exporting the three filter primitives from `audit-log-filters.tsx` is an accepted minimal touch. **Follow-up (admin-pan):** lift `EnumFilter`/`TextFilter`/`DateFilter` to `src/components/filters/` and the day helpers (`toAuditRange`, `parseDay`, `formatDay`, `isRangeInverted`, `localZoneLabel`) to `src/lib/day-range.ts`.
- **Follow-up (admin-pan):** extra list filters `app_version`, `release_match` and `reporter_id` (uuid only). The API supports them; they are left out of this ticket (R7).
- **Follow-up (PAN-048):** link the release in the bug-report list/detail to the release screen when that route exists, gated on its requirement (`admin:*`). PAN-048 links back with `/bug-reports?release=<uuid>`.
- **Follow-up (org-admin-api, low):** the 412 response's OpenAPI headers do not list `ETag`, although the description says it carries it (doc gap).
- Out of scope, API-owned: per-app access (Q16). The UI does no client-side app scoping and has no copy implying per-app grants.

## Blocking questions
None.

## Split proposal
**Slice 1 — this plan (PAN-046):** read side. AC1 (read), AC2, AC3, AC4, and AC7 list states, filters, detail 404/403.

**Slice 2 — proposed PAN-046b "Bug reports: mark done, reopen and resolution note (If-Match)":** AC1 (write), AC5, AC6, and AC7 done, reopen, note edit and clear, 412, PATCH 404, read-only user. Depends on PAN-046. Design to carry forward:
- `src/api/client.ts`: `unwrapWithEtag(result) → { data, etag: string | null }` reading `result.response.headers.get('ETag')` (R2: only `src/api` reads headers), with a client test.
- Detail `queryFn` returns `{ report, etag }`.
- PATCH sends `params.header['If-Match'] = [etag]`, with a test pinning the exact single header value.
- **Fail closed:** with no ETag, no PATCH. Controls are disabled with "Can't save safely. Reload the report." Never send `*`, never omit the header.
- `useUpdateBugReportMutation(api, options)` with vars `{ id, etag, body }`: `retry: false`, `meta.handlesOwnErrors`, not optimistic. On 200 it `setQueryData(detail, { report, etag })` from the response and invalidates `bugReportsKeys.all`. On 404 or an unknown outcome it invalidates all. On 412 it does not auto-refetch.
- Registry: `bugReports.markDone`, `bugReports.reopen`, `bugReports.editNote` = `perm('admin:bug-reports:write', 'PATCH /api/v1/bug-reports/{report_id}')`. Gate them with `Can disable` ("Requires admin:bug-reports:write").
- Done/Reopen use `ConfirmDialog`, titled "Mark bug report {shortId} as done?" / "Reopen bug report {shortId}?", with the app key and created date in the body and no email or description. Reopen copy: "The handler is cleared; the note is kept." (`staff_service.py:151-157`). The body is `{status}` only. A 412 in the dialog shows "This report was changed by someone else." with Reload, which refetches the detail and closes the dialog.
- Note editor: a separate `{resolution_note}` body. zod trims, requires 1–5000 characters and rejects control characters except `\n\r\t` (`text.py:21-37`). Save is disabled when the value is unchanged. "Clear note" sends `null`. The draft is kept on 412/403/422, with a `role=alert` banner and Reload. The saved note stays visible beside the draft.
- Announcements: a sonner toast **and** a sheet `role=status` region ("Bug report {shortId} marked done." / "reopened" / "Note saved." / "Note cleared."), with focus returned to the action button.
- **ADR `docs/adr/0009-if-match-and-etag.md`:** the ETag/If-Match/412 pattern that PAN-044 will reuse.
- Tests: header sent, body has only the changed field, confirm/cancel, no optimistic change, 412 keeps the draft + reload, PATCH 404/403, read-only user (`granted: ['admin:bug-reports:read']` → disabled, data shown), `unknown` source + PATCH 403 handled inline, missing ETag → no request.

## Screens
| Route | Permission | States (loading / empty / error / 403 / happy) | User actions → mutation | Invalidates |
|---|---|---|---|---|
| `/bug-reports` (search: `page`, `pageSize`, `app`, `status`, `from`, `to`, `release`, `report`) | `admin:bug-reports:read` (route guard + nav) | Loading: `aria-busy` table + "Loading bug reports…". Empty: "No bug reports yet." Filtered-empty: "No bug reports match these filters." + Reset. Error: "Couldn't load bug reports." + Retry. 422: "The API rejected these filters." + Reset. Inverted range: "Fix the date range to load reports." 403: page `ForbiddenPanel`. Happy: table + pagination + live count. | Filter changes → URL only (page reset). Row description button → `report=<id>` (opens sheet). No mutations in slice 1. | — |
| Detail sheet (same route, `report=<uuid>`) | `admin:bug-reports:read` (`bugReports.view`) | Loading: "Loading bug report…". 404: "This bug report no longer exists." Error: alert + Retry. 403: inline `ForbiddenPanel`. Happy: all fields read-only. | Close → `report` removed, focus back to the opener. No mutations in slice 1. | On 404: `bugReportsKeys.lists()` |

## API calls used
| Method | Path | Params / body | Response type (generated schema) | Error codes handled | org-admin-api ticket |
|---|---|---|---|---|---|
| GET | `/api/v1/bug-reports` | query: `limit` (≤100), `offset`, `app_key?`, `status?` (`open`\|`done`), `from?` (aware ISO, inclusive), `to?` (aware ISO, exclusive), `release_id?` (uuid). Not sent: `reporter_id`, `app_version`, `release_match`. | `components['schemas']['Page_BugReportListItem_']` | 401 (client → auth gate), 403 `permission_denied` (page panel), 422 `validation_error`/`unprocessable` (reset filters), 5xx/network (retry) | ADM-029, ADM-038 (merged) |
| GET | `/api/v1/bug-reports/{report_id}` | path `report_id` (uuid, validated before the call) | `components['schemas']['BugReportRead']` (ETag header ignored in slice 1) | 401, 403 (inline panel), 404 `not_found` (gone + list invalidated), 422 (unreachable: id pre-validated; generic error), 5xx/network (retry) | ADM-029, ADM-038 (merged) |
| PATCH | `/api/v1/bug-reports/{report_id}` | — | — | — | Slice 2 (PAN-046b) |
