## Findings

- The sidebar (`/home/user/admin-pan/src/components/layout/data/sidebar-data.ts`) has the groups General, Identity & access, Governance and Other. Governance holds Audit log and Bug reports (icon `Bug`, `permission: RP[...]`). The route permission registry is `src/lib/permissions/registry.ts`. Bug reports uses `perm('admin:bug-reports:read', 'GET /api/v1/bug-reports')`.
- The Bug reports feature is the pattern to copy:
  - `index.tsx` is a thin page: Header, Main, h2 and a one-line description, then `<…Table search navigate />`.
  - `data/search.ts` is a zod search schema with `.catch(undefined)` on every key. It has `page`, `pageSize`, `app` (APP_KEY_PATTERN), `status`, `from` and `to` (YYYY-MM-DD), `release` (guid) and `report` (the open detail). `FILTER_KEYS` drives Reset.
  - The filters component reuses `TextFilter`, `EnumFilter` and `DateFilter` from `audit-log/components/audit-log-filters`, plus `formatDay`, `isRangeInverted` and `localZoneLabel` from `audit-log/lib/format`. Any filter change resets `page`. It has a "dates use your time zone" hint and an inverted-range alert.
  - The table shows `ForbiddenPanel` on 403 and empty copy that depends on whether filters are set: "No bug reports match these filters." or "No bug reports yet."
  - The detail is a sheet driven by the `report` search param.
  - The `release` key is already in the Bug reports search schema and filters, so the PAN-048 link only needs to navigate to `/bug-reports?release=<id>`. Optionally add `status` (see Recommendations).
  - The Release ID filter is a raw UUID text box with a `releaseHint` showing the version.
- API types are already generated:
  - `ReleaseSummary` has `app_key`, `version`, `environment` (production or staging), `status` (pending, deployed or failed), `created_at`, `deployed_at` (null unless deployed), `git_sha` (nullable), `has_migrations` (nullable), `deploy_run_url`, `deployment_pr`, `changes_count` and `created_via`.
  - `StaffReleaseDetail` adds `images` (name and digest), `changes` (`pr_url`, `title`, `ticket_id`, `risk`) and `bug_reports` as `{open, done}`.
  - Sort is `created_at` or `deployed_at`.
  - `/releases/live` is a paginated page, filterable by app and environment, ordered by app key then environment. An unknown app gives an empty page.
  - `pr_url` and `title` are explicitly untrusted. `deployment_pr` and `deploy_run_url` are not flagged but also come from CI.
  - `created_via` (app or deployer) says whether the record came from the app or from a deploy report.
- Nothing else exists yet for releases. `registry.ts` has no release route entry.

## Recommendations

1. **Nav placement (AC1).** Add "Releases" to the Governance group, after Bug reports. Use the `Rocket` icon (or `Tag`) and url `/releases`. Add `'/_authenticated/releases/'` to `ROUTE_PERMISSIONS` as `perm('admin:*', 'GET /api/v1/releases')`.
   - Check how the registry and its tests treat `admin:*`. The `admin:*` permission is not in the permission list at registry.ts line 12, so you may need to add it. Do the same for the detail and delete actions, with `DELETE /api/v1/releases/{release_id}`.
   - Do not put it under Identity & access. It is not identity data.
2. **Layout (AC2, AC3).** Use one page, `/releases`, with two stacked sections and no tabs.
   - Section "Live now" is a compact card or table grid with one row per app and environment. It has no pagination UI. Fetch with `limit=100` and show a "showing first 100" note only if the page is full. The API has no `total`-based loop, so check the `Page<T>` shape before choosing.
   - Section "All releases" is the filtered, paginated table below it.
   - Why sections: the live view is the first thing staff want, and tabs would hide it and add URL state. The live view and list should fail separately: each section gets its own loading, error and 403 state. A shared `ForbiddenPanel` is fine when either returns 403.
   - The live view should follow the app and environment filters if those are set. This is cheap, because the API supports the same two params. Otherwise say clearly that it ignores them.
   - Show the live view exactly "as the API returns it". Do not recompute "latest" client-side.
   - If tabs are preferred (the ticket allows either), use `?view=live|list` in the URL and a Radix tabs component for keyboard support.
3. **Filters and sort (AC3).** Search schema keys: `page`, `pageSize`, `app`, `environment`, `status`, `from`, `to`, `sort` (`created_at` or `deployed_at`, default `created_at`), `order` only if the API offers one (check openapi), and `release` for the open detail sheet.
   - Reuse `TextFilter`, `EnumFilter` and `DateFilter`. Use enums for environment (Production, Staging) and status (Pending, Deployed, Failed).
   - Date range semantics: say which timestamp the range applies to (created or deployed). Check the OpenAPI description for `from` and `to` and mirror its wording in the helper text. Reuse the time-zone hint and the inverted-range alert.
   - Sort controls: use a Select "Sort by: Created / Deployed" rather than column-header sort, to keep one server-side sort.
   - `deployed_at` is null for pending and failed rows. State in the UI that those rows sort last or first as the API does. Check the API text before writing copy.
   - Reset clears the filters but not the sort, as in `FILTER_KEYS`.
   - Name the detail param something other than `release`, for example `id`, to avoid confusion with Bug reports' `release` filter. Choose one and keep it consistent.
4. **Columns.** App, Environment, Version, Status badge, Deployed (or "Not deployed"), Created, Changes count, Migrations (Yes, No or Unknown). Show a short git sha with the full sha in the sheet. Row click opens the detail sheet. Mark status with text as well as colour (R10).
5. **Detail sheet (AC4).** Show:
   - Header: app, environment, version and a status badge.
   - Commit: full sha as plain text with a copy button, and "Unknown" if null (record created from a deploy report).
   - Images: a name and digest list.
   - Changes: an ordered list. The title is plain text. The PR link is shown only if `https:` passes the scheme check (otherwise show the text of the URL unlinked). Show the ticket id and risk label.
   - Deploy run and deployment PR, as scheme-checked links, or "None".
   - Migrations: Yes, No or "Unknown" (null).
   - Timestamps: created, deployed and updated, plus "Created via".
   - Bug reports: counts "N open · M done" (see 6).
   - Empty states: "No changes recorded", "No images recorded".
   - Add a small shared `safeHttpsUrl()` helper with unit tests. Check whether Bug reports already has one for the page URL (it says links only after a scheme check). Reuse it, don't copy it.
   - Fetch the detail with `GET /releases/{id}`, because the list rows lack images, changes and counts. Handle 404 with a "no longer exists" state like Bug reports' gone state.
6. **Bug-report link (AC5, Q15).** Render the open and done counts as links to `/bug-reports?release=<id>` (plus `status=open` for the open count and `status=done` for the done count). Link text: "3 open", "2 done". A zero count is plain text, not a link. Add a "View all bug reports for this release" link if both are non-zero. Bug reports needs no change except confirming that `status` and `release` combine. The release-ID filter shows a version hint only when a loaded row has it, so an empty result will show only the UUID. That is acceptable but worth knowing.
   - Note that `admin:bug-reports:read` is granted to nobody but `admin:*`. Since releases need `admin:*` as well, the link always works. Still keep the Bug reports 403 handling in place.
7. **Delete (AC6).** Use `ConfirmDialog` or the same pattern as the Bug reports status dialog. Do not make the call optimistic.
   - Title: "Delete release".
   - Body: "Delete **my-app** **production** **v1.4.2**? This removes the release record only; it does not change anything that is deployed. A CI job that retries its report may recreate this record."
   - Buttons: "Cancel" and "Delete release" (destructive). The default focus is on Cancel.
   - States: pending text while the call runs. Errors are shown inline. 404 closes the dialog, closes the sheet and shows "already deleted", then refetches. 403 shows the forbidden panel.
   - On success: invalidate the list, live and detail queries and any bug-report queries that reference the release. Announce "Release deleted" through a toast and a live region, and move focus to the table.
   - Warn when deleting the release that is currently live, since it changes the live view: "This is the live release for this app and environment." Optional, but cheap because you have the data.
8. **Empty state (notes).** Two distinct empty states:
   - Not filtered and no data: "No releases reported yet. Releases appear here once an app or its deployment workflow reports them." Do not say it is an error. It is expected, since admin-pan's own `release.yml` does not report yet.
   - Filtered: "No releases match these filters."
   - Live view empty: "Nothing is live yet. No app has reported a deployed release."
   - Do not mention admin-pan's own `release.yml` in the UI. Put it in the follow-ups list for PAN-022, so that this app is the first reporter.
9. **Tests (AC7).** Per R8: list loading, empty (both variants), error, 403 (live and list separately). Filters and Reset. Sort changes the request and the URL. The live view renders what the API returns. The detail with null git_sha, has_migrations, deployed_at and deploy_run_url, and with no changes or images. A non-https URL is not linked. The counts link target. Delete: confirm sends DELETE, cancel sends none, 404 and 5xx. The delete is not optimistic, and queries are invalidated.
10. **Structure.** Follow `features/releases/{index.tsx, api/queries.ts, data/search.ts, components/...}` and a thin route `src/routes/_authenticated/releases/index.tsx`. Regenerate `routeTree.gen.ts`. Keep the HTTP calls in `src/api` only (R2).

## Risks

- `admin:*` is not an ordinary permission in the registry. The route, nav, and hide-or-disable logic may not recognise it. Check that wildcard holders pass the check, and that the Search command palette does not show Releases to others.
- If the live and list queries run as one query, one 403 or 500 would hide both sections. Keep them separate.
- The live endpoint is paginated, so with many apps and two environments each, 20 rows (the default) would hide some. Request `limit=100` explicitly.
- CI-supplied strings (title, urls, version, image names) are untrusted. Render them as text only (R6). Truncate long digests with the full value in the sheet, not in a tooltip alone (R10).
- Two different meanings of "release" in URL params (Bug reports `release` filter vs this page's detail id). Naming them clearly avoids mistakes.
- Date range semantics are unclear (created vs deployed). Mislabelled filters would mislead staff.
- A deleted release may still be linked from bug reports. Confirm in the API spec what those reports show after the delete (probably an unlinked or "release deleted" state), and handle it on the Bug reports side only if it is a visible issue (follow-up, not in this diff, per R7).

## Open questions

1. Live view and filters: should the app and environment filters apply to the live section? (I recommend yes.)
2. Layout: sections on one page (recommended) or tabs?
3. Does the list endpoint accept an order direction, and which timestamp do `from` and `to` filter? Check the `/api/v1/releases` operation parameters in `src/api/openapi.json` (line 20828).
4. What does a bug report show for a release that has been deleted? Does the API null the link or return a dangling id?
5. Which icon and label does Ming want? "Releases" with `Rocket` is my proposal.
6. Should delete be offered for the live release at all, or only with the extra warning? (Q14 allows delete of a wrong record without a restriction.)

Files consulted: `/home/user/admin-pan/work/tickets/PAN-048/ticket.md`, `/home/user/admin-pan/docs/spec-v1.md` (§5.8, §5.9, Q14, Q15), `/home/user/admin-pan/src/components/layout/data/sidebar-data.ts`, `/home/user/admin-pan/src/features/bug-reports/index.tsx`, `/home/user/admin-pan/src/features/bug-reports/data/search.ts`, `/home/user/admin-pan/src/features/bug-reports/components/bug-reports-filters.tsx`, `/home/user/admin-pan/src/features/bug-reports/components/bug-reports-table.tsx`, `/home/user/admin-pan/src/api/schema.d.ts`, `/home/user/admin-pan/src/lib/permissions/registry.ts`.
