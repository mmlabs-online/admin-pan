## Attempt 1 — 2026-12-03
Verdict: PASS

Scope: slice 1 only (AC1–AC5 and the non-delete AC7 tests), as stated in plan.md and the ticket notes. Delete (AC6 and the delete tests in AC7) is PAN-048b and was not reviewed.

### Checks (run by reviewer)
- `pnpm format:check`: "All matched files use Prettier code style!" (exit 0)
- `pnpm typecheck && pnpm lint`: `tsc -b` exit 0; `eslint .` exit 0, no warnings
- `pnpm api:types && git diff --exit-code src/api/schema.d.ts`: exit 0, no diff
- `PLAYWRIGHT_CHROMIUM_PATH=/opt/pw-browsers/chromium pnpm test`: Test Files 146 passed (146), Tests 1382 passed (1382), exit 0. This matches impl-log.
- `pnpm build`: exit 0, "built in 3.75s"; working tree clean afterwards (routeTree.gen.ts in sync)
- `pnpm e2e`: not required (the plan lists no e2e tests; the diff adds one route but does not touch routing infrastructure or auth flows)

### Acceptance criteria
- [x] AC1: route and nav item need `admin:*`, and a 403 is handled. Evidence: `src/lib/permissions/registry.ts:105-110` (`perm('admin:*', GET /releases, /releases/live, /releases/{release_id})`); `registry.test.ts` passes (it checks the registry against openapi `x-permission`); `sidebar-data.ts:91-96` uses `RP['/_authenticated/releases/']`; `nav-filter.test.ts › releases nav item: admin:* → shown; none or admin:bug-reports:read only → hidden; unknown → shown`; `route-permission-guard.test.tsx › releases route without admin:* renders the fallback naming admin:*; with it renders the page`; API 403 is covered by `releases-table.test.tsx › 403 renders the page ForbiddenPanel; no rows`, `releases-live.test.tsx › 403 shows the inline ForbiddenPanel` and `release-detail-sheet.test.tsx › 403 shows the inline ForbiddenPanel; 500 shows alert and Retry`. All pass.
- [x] AC2: live view per app and environment, as the API returns it. Evidence: `releases-live.tsx` renders `view.data.items` in API order. Tests: `releases-live.test.tsx › rows render in API order (not re-sorted)`, `› request is GET /releases/live with limit=100 and offset=0`, `› follows the app and environment filters, never status or dates`, `› total > items shows "Showing the first N of M"`, plus loading, empty/filtered-empty and error + Retry. All pass.
- [x] AC3: server-paginated list; filters app, environment, status and date range; sort by created or deployed time; state in URL. Evidence: `data/search.ts` (zod schema; enums, app key pattern, days, guid only), `api/queries.ts:toReleasesListParams`. Tests: `releases-table.test.tsx › filters write URL keys, reset the page, and the request carries app/environment/status`, `› from/to days become created_from/created_to local-day instants`, `› inverted date range: alert and no list request`, `› sort select: Deployed writes sort=deployed_at …`, `› Reset clears filters but keeps sort`, `› invalid URL values … are ignored and not sent`, `› pagination: next page sends offset 20`; `queries.test.ts`, `search.test.ts`. All pass.
- [x] AC4: detail fields, null shown as unknown, titles as plain text, https-only links. Evidence: `release-detail-sheet.tsx` `DetailBody` (version, commit, migrations, deployed, images, changes, deployment PR, deploy run, bug-report counts); `HttpsLink` uses `safeExternalHref(raw, { httpsOnly: true })` and renders the normalised `safe.href` with `rel='noopener noreferrer'`. Tests: `› full record shows every field`, `› empty record: unknowns, none and empty lists`, `› http:, javascript: and data: URLs are plain text, not links`, `› an HTML title renders as text (no img element)`; `safe-external-href.test.ts` (httpsOnly). All pass.
- [x] AC5: bug-report counts link to Bug reports filtered by release (Q15). Evidence: `BugReportCounts` links to `/bug-reports` with `{ release, status }`; `bug-reports/data/search.ts:25,28` accepts `status` (`open`|`done`) and `release` (guid). Tests: `› counts link to /bug-reports filtered by release; a zero count is plain text`, `› done count links with status=done …`, `› 0/0 shows no link`. All pass.
- [ ] AC6: delete. Out of scope for this slice (PAN-048b).
- [x] AC7 (non-delete part): states (loading, empty, error, 403), filters, sort, live view, detail with empty fields, link, and detail 404 (`› 404 shows "This release no longer exists." and invalidates list and live`). All pass. Delete confirm, cancel and delete-404 are in PAN-048b.

Ming verification after merge (not reviewer items; carry them into the PR):
- Against the real API, signed in as a super admin, once something reports releases: "Live now" matches what is deployed per app and environment, and a count link opens the matching bug reports. Until then the "No releases reported yet" empty states are expected.
- Signed in as staff without `admin:*`: no Releases nav item, no command-palette entry, and `/releases` shows the forbidden panel.

### Issues
None.

### Rules (CLAUDE.md)
No violations found. Notes on the checks requested because no security consult ran:
- R2: every call goes through `getApi()`/`ApiClient` in `src/features/releases/api/queries.ts`, and the types come from the generated schema (`paths`, `components`). There is no `fetch` in the feature.
- R4: the route, the nav item (and with it the command palette) and the registry all declare `admin:*`, matching the API. A 403 from the list, the live view and the detail is handled.
- R5: URL search state holds only enums, an app key, days and uuids. There is no free text and no email. Nothing is logged.
- R6: no `dangerouslySetInnerHTML` or `innerHTML` in the feature (grep). CI text (`title`, `version`, `ticket_id`, image name/digest, `git_sha`) renders as React text via `toPlainLabel`. URLs become links only for `https:`; all other schemes are shown as text with "(not linked: not an https URL)". The default behaviour of `safeExternalHref` is unchanged for bug reports.
- R7: every changed source file is in the plan's file list except `version-button.tsx`, which impl-log justifies under Out-of-plan files (a new file inside the feature, split out to satisfy the react-refresh lint rule). The `work/` changes are orchestrator bookkeeping: board, PAN-047 MERGED, the PAN-048b split ticket, consults and plan. No High path changed.
- R10: semantic tables with headers and `aria-label`; sections labelled by their headings; `role=status`/`role=alert` for states; focus goes back to the opener when the sheet closes (tested).

### Blockers from review agents
None reported to me. The orchestrator copies any 🔴 finding from `a11y-review.md` here.

### Nits (do not block)
- `release-detail-sheet.test.tsx:178`: the test name says "done count links with status=done; 0/0 shows no link", but the 0/0 case is the separate test at line 188. Drop "; 0/0 shows no link" from the name.
- `release-detail-sheet.tsx` SheetDescription renders `release.app_key` raw while other CI/API strings go through `toPlainLabel`. This is safe (React text, and the API validates the app key), but it is inconsistent.
- The test run prints many "testing environment is not configured to support act(...)" console errors. These look pre-existing and suite-wide, not specific to this ticket.

### Follow-ups (out of scope)
- Plan follow-ups 1-4 stand: admin-pan `release.yml` release reporting; an ADR 0005 note about sorting with no direction; a `DateFilter` id derived from the label; a shared HttpsLink/SafeLink component.
- PAN-048b: delete (AC6 and the delete tests in AC7).
