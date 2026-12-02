## Findings

**API (src/api/schema.d.ts, snapshot)**
- `GET /api/v1/releases`: query `app` (key), `environment` (production|staging), `status` (pending|deployed|failed), `created_from` (inclusive), `created_to` (exclusive), both on `created_at`, `sort` (`created_at`|`deployed_at`), `limit`, `offset`. It returns `Page_ReleaseSummary_`, newest first. Summaries have no `images` or `changes` bodies, only `changes_count`.
- `GET /releases/live`: query `app`, `environment`, `limit`, `offset`. It returns `Page<ReleaseSummary>`, ordered by app key then environment. One row per app and environment, and it is "the latest `deployed_at` among deployed". It is paginated, so the live view must page or use limit=100 and show a "more" state. Don't assume one page holds everything.
- `GET /releases/{id}` returns `StaffReleaseDetail`, which has everything in `ReleaseDetail` plus `bug_reports: {open, done}`. Fields that can be null are `git_sha`, `has_migrations` (null means unknown, show "Unknown", not "No"), `deployment_pr`, `deploy_run_url`, `deployed_at` (null unless the status is deployed), `risk` and `ticket_id` on a change. `images` is `{name, digest}[]`.
- `DELETE /releases/{id}` returns 204, 403, 404 or 422. There is no ETag or If-Match, so this is a plain delete with no concurrency header.
- Untrusted CI text: `ReleaseChange.title`, `pr_url`, `deploy_run_url`, `deployment_pr`, `ticket_id`, and image names and digests. `version` is CI-supplied too.

**Permissions**
- All four endpoints need `admin:*`. The registry has no `admin:releases:*` keys, and the `ADMIN_PERMISSIONS` list needs no change because `admin:*` is already in it.
- The existing pattern for `admin:*` is `perm('admin:*', ...)`. `users.viewSessions` is an example. `superOf` is for "base permission plus super", and doesn't apply here.
- Add `'/_authenticated/releases/': perm('admin:*', 'GET /api/v1/releases', 'GET /api/v1/releases/live', 'GET /api/v1/releases/{release_id}')`.
- Add ACTIONS entries such as `releases.delete: perm('admin:*', 'DELETE /api/v1/releases/{release_id}')`.
- `ROUTE_PERMISSIONS` is typed `satisfies Record<AuthenticatedRouteId, ...>`, so a new route fails typecheck until it is added. `registry.test.ts` checks each entry against `x-permission` in `src/api/openapi.json`.
- Check that openapi.json and schema.d.ts are current. 38 release mentions exist in openapi.json, so the snapshot looks present.

**Reusable patterns (bug-reports)**
- Route: `src/routes/_authenticated/bug-reports/index.tsx` is thin: `validateSearch` plus the component. `src/features/bug-reports/index.tsx` is the Header, Main and table shell, and it uses `getRouteApi`.
- Table: `bug-reports-table.tsx` is the template for server paging.
  - It uses `useTableUrlState` for paging only, `queryView(q)` to get pending, error and forbidden, `ForbiddenPanel variant='page'`, `isRangeInverted`, and `keepPreviousData` with a short gcTime.
  - A `role=status` sr-only live region announces the state. It has loading, error (with Retry), and 422 (with Reset) rows, an empty row with Reset, and `ensurePageInRange`.
- Search schema: `data/search.ts` uses zod with `.catch(undefined)` on every key, and `day` is YYYY-MM-DD.
  - `toBugReportsListParams` in `api/queries.ts` converts days to instants through `toAuditRange` (from audit-log). Reuse it for `created_from` and `created_to`.
  - `APP_KEY_PATTERN` comes from `features/apps/data/app-schema`.
  - The query-key factory strips undefined values.
- `src/lib/safe-external-href.ts` accepts http and https only, and returns `{href, host}`. Show the host next to the link. The AC says "https scheme check". The helper also allows http, so either use it as is and flag it, or add a stricter `https` option. See the open questions.
- `src/lib/plain-label.ts` has `toPlainLabel` for single lines and `toPlainText` for multi-line text.
- `describeRelease` in `bug-reports/data/release-match.ts` already shows the release as "version (environment)" in the bug-report detail.
- Delete dialogs follow `features/roles/components/role-delete-dialog.tsx` and `users/.../user-session-revoke-dialog.tsx` (ConfirmDialog). The bug-report status dialog is the reference for handling 403 and 404 and for focus. It doesn't suit delete, because it uses If-Match.
- Link target: `?release=<uuid>` already exists in `bugReportsSearchSchema` (`z.guid()`), and the list sends it as `release_id`. A filter chip with `releaseHint` is already shown. Use `<Link to='/bug-reports' search={{ release: id }}>`. Don't also send `status`, because the counts are open and done separately. You could link "Open (n)" with `status: 'open'` and "Done (n)" with `status: 'done'`, plus "All". Q15 only asks for a filtered list.

## Recommendations

1. **Structure** (R7, stay in the plan):
   - `src/routes/_authenticated/releases/index.tsx`, a thin route with a search schema.
   - `src/features/releases/` with `index.tsx`, `api/queries.ts` (keys: `all`, `live`, `lists`, `list`, `detail`; list, live and detail query options; `useDeleteReleaseMutation`), `data/search.ts`, and `components/` (`releases-live.tsx`, `releases-filters.tsx`, `releases-table.tsx`, `releases-columns.tsx`, `release-detail-sheet.tsx`, `release-delete-dialog.tsx`, `status-badge.tsx`).
   - Add a sidebar item "Releases" in the Governance group, or a new "Delivery" group, with `permission: RP['/_authenticated/releases/']`. Pick an icon such as `Rocket` or `PackageCheck`.
2. **URL search** (AC3): `page`, `pageSize`, `app`, `environment`, `status`, `from`, `to`, `sort` (enum, default `created_at`; drop it from the URL when it is the default), and `release` (the open detail id, a guid). Name this key `release` for the detail, as bug-reports uses `report`. All keys use `.catch(undefined)`. The sort order is fixed, descending, because the API has no order param. Show the sort as a select or toggle buttons labelled "Newest created" and "Latest deployed". Use `aria-sort` on headers only if the columns are clickable.
   - With `sort=deployed_at`, pending and failed rows have a null `deployed_at`. Ask the API owner, or just document, where nulls land. Show "-" for them.
3. **Live view** (AC2):
   - Put it above the list as a card or table with columns app, environment, version, status (always deployed), deployed_at, and an Open-detail button.
   - Show the API order as is, and do not re-sort or derive "live" client-side (R1: "as the API returns it").
   - Give it its own query and its own loading, empty ("Nothing is live yet") and error states, plus a labelled region `aria-labelledby`. It can share the app and environment filters or ignore the list's filters. Ignoring them is simpler, and I recommend it. Say so in the plan.
   - Use limit=100. If `total` is greater than the number of items shown, show "Showing 100 of N" or add pagination.
4. **List columns**: app, environment, version (plain label), status badge (text plus color, not color alone, R10), created, deployed, changes_count, migrations (Yes, No or Unknown), and a row Open button for the sheet. It needs a native `<button>` with an aria-label naming app, environment and version. Restore focus to the opener on close, as bug-reports does.
5. **Detail sheet**: use `GET /releases/{id}` with `staleTime: 0` and a short gcTime.
   - Version, status and environment.
   - The commit `git_sha`, as a monospace short sha with the full value available (title attribute or copy button). Don't link it, because the repo is not known.
   - Images as a name/digest list.
   - Changes as a list: `toPlainLabel(title)`, ticket_id as text, risk as a badge, and the PR link only through the scheme check. If the check fails, show the raw URL as text via `toPlainLabel`, or show "Link not shown (not an https URL)".
   - `deploy_run_url` and `deployment_pr` get the same treatment. Links use `rel='noopener noreferrer' target='_blank'` with the host shown.
   - Migrations: true is "Yes", false is "No", null is "Unknown".
   - Empty fields use "Not reported". Empty changes use "No changes reported".
   - Counts: "Open: n" and "Done: m" as links to bug reports with `release` set. Disable or omit the links when a count is 0, or keep a single "View bug reports" link.
   - The Delete button is in the sheet, and optionally a row action.
   - Handle detail 404 ("This release no longer exists"), 403 (`ForbiddenPanel`) and a generic error with Retry. Copy `bug-report-detail-sheet.tsx` for the states.
6. **Delete** (R9, AC6):
   - The dialog text: "Delete release {version} of {app_key} ({environment})? A retried CI write may recreate this record." Use `toPlainLabel` on the version.
   - The Cancel button gets initial focus. The confirm button is disabled during the request and shows pending text.
   - Not optimistic. On success: close the dialog and the sheet, clear `release` from the URL, call `invalidateQueries` on `releasesKeys.all` (list, live, detail), toast, and move focus to a sensible element, such as the list heading.
   - On 404: treat it as already gone. Show "no longer exists", invalidate, and close the dialog.
   - On 403: show an inline forbidden panel with the `admin:*` hint.
   - On other errors: show the API message inside the dialog (`role=alert`) and keep it open.
   - Use `meta: { handlesOwnErrors: true }` and `retry: false`, as the bug-report mutation does.
   - Also invalidate the `bug-reports` keys after delete, because their `release` summary becomes null and `release_match` shows "deleted". Do this with `invalidateQueries({queryKey: bugReportsKeys.all})`, or import it carefully to avoid feature-to-feature coupling, or put a shared key in `lib`.
7. **PII/R5**: releases hold no PII, so the gcTime can be the default. A short gcTime is still fine for consistency, but not required. Don't put commit messages or titles into URLs or logs. The URL carries only enums, a key, days and uuids.
8. **Tests** (R8; vitest browser mode, network-layer mocks as in `bug-reports-table.test.tsx` and `queries.test.tsx`):
   - List: loading, empty (filtered and unfiltered), 500 with retry, 403 panel, 422 reset, inverted range, and paging.
   - Filter params: each filter maps to the right query param. Sort sends `sort=deployed_at`. Invalid URL values are ignored.
   - Live: loading, empty, error, rows in API order, and a total greater than the page.
   - Detail: a full record, and an empty one (null sha, migrations null, no images, no changes, null urls). Also non-https and `javascript:` URLs rendered as text only, and a title with bidi or control characters, a title containing `<img onerror>` rendered as text, and the link to `/bug-reports?release=<id>`.
   - Delete: the confirmation names app, environment and version and shows the recreate warning. Cancel sends no request. Confirm sends one DELETE and refetches. A pending state shows no optimistic removal. 404, 403 and 500 handling.
   - Unit tests for `toReleasesListParams`, the search schema, and the safe-link helper. Add the registry entries, which `registry.test.ts` covers.
   - Route and nav: a user without `admin:*` doesn't see the nav item and gets forbidden on the route. See how `bug-reports` route guards work in the layout/route-guard tests.

## Risks
- The AC says "https scheme check", but `safeExternalHref` allows http too. A CI-reported `http:` link would render as a link. Decide before building.
- The list and live view might disagree briefly (separate queries). Invalidate both after delete. Also invalidate the live query on window refocus or a manual Refresh button, because it is operationally "what is live now". Consider `refetchOnWindowFocus` for the live query, with a "Last updated" hint.
- Sorting by `deployed_at` with nulls: the order of null rows is undefined in the contract. Check the API's implementation in /home/user/mmlabs-online/org-admin-api (ADM-033) before writing a test that depends on it.
- The date filter is on `created_at`, not `deployed_at`. Label it "Created from/to" to avoid misreading. `created_to` is exclusive, and `toAuditRange` handles the end-of-day conversion. Confirm that it yields an exclusive next-day instant, as for the audit log.
- The screen is empty until CI reports releases (ticket note). The empty copy should say so without implying an error, for example "No releases recorded yet. Apps and deployment workflows report them."
- A wrong delete is irreversible, and the bug-report links turn into "deleted". The dialog should say that linked bug reports lose their release link. It's accurate per the schema ("null for a deleted release").
- Dependency PAN-046: the target of the link exists (`release` in search schema), but verify that it's merged. `bugReportsSearchSchema` already has it, so it appears to be.
- Sheet and table row ids: a deleted release opened via a stale URL gives 404. The sheet must handle that gracefully and clear the param.

## Open questions
1. Should the https check be strict (https only) for the release links? If yes, add an option to `safeExternalHref` or a wrapper, with a test. If `http:` is acceptable, state it in the plan.
2. Should the live view follow the list's app and environment filters, or be independent? (I recommend independent, with its own optional app and environment selectors only if they are cheap.)
3. Should the live view and list be on one page with tabs, or one scrollable page? (I recommend one page: live on top, list below. This matches "Live view" and "List" in spec §5.9.)
4. Which nav group and icon? (I recommend "Governance", or a new group if the owner prefers.)
5. Should the bug-report counts link as a single link or as per-status links (Open/Done)? Q15 doesn't say. Per-status links use the existing `status` filter. I recommend per-status links plus a total link.
6. Does the API sort nulls last for `sort=deployed_at`? Verify in org-admin-api ADM-033.
7. Is a row-level Delete action wanted in the list, or only in the detail sheet? (I recommend detail only, to reduce accidental deletes.)
