## Consult: PAN-046 Bug reports (frontend / UI)

### Findings

**Reference patterns (copy these)**
- Read-only paged list with URL filters: `src/features/audit-log/` is the closest model.
  - `api/queries.ts` has a keys factory, `toAuditListParams(search)`, and `queryOptions` with `keepPreviousData`. It takes an injected `api: ApiClient = getApi()` and carries the `// eslint-disable-next-line @tanstack/query/exhaustive-deps` comment.
  - `data/search.ts` is a zod search schema where every field uses `.optional().catch(undefined)`. It has only enums, uuids, app keys and days, never free text (R5).
  - `components/audit-log-table.tsx` uses `useTableUrlState` for paging only, `queryView(q)` for the pending / error / forbidden states, and `ForbiddenPanel` for 403. It has an `sr-only role=status` announcer, a 422 "API rejected these filters, Reset" branch, an inverted date-range guard, and `ensurePageInRange`.
  - `audit-log-filters.tsx` resets to page 1 on any filter change. The route file is thin: `validateSearch` plus the component.
- Mutations: `src/features/apps/api/queries.ts` has a `useMutationOptions` helper.
  - It sets `meta.handlesOwnErrors`, is never optimistic, invalidates on success, refetches on 404/409, and takes `MutationSuccessOptions` for toasts (`src/lib/mutation-success.ts`).
  - `apps/components/app-status-dialog.tsx` is the confirm-dialog pattern: `ConfirmDialog`, an `inFlight` ref against double submit, no close while pending, `mutation.reset()` on close, errors mapped through `data/errors.ts` into `forbidden` / `message`.
- Permissions (R4): `src/lib/permissions/registry.ts`.
  - `ADMIN_PERMISSIONS` already contains `admin:bug-reports:read` and `admin:bug-reports:write`.
  - `ROUTE_PERMISSIONS` is `satisfies Record<AuthenticatedRouteId,...>`, so adding the route file forces a new entry `'/_authenticated/bug-reports/': perm('admin:bug-reports:read', 'GET /api/v1/bug-reports')`.
  - `ACTIONS` needs `bugReports.view` (GET `/api/v1/bug-reports/{report_id}`) and `bugReports.update` (PATCH, `:write`), or separate setStatus and setNote actions. `registry.test.ts` checks these against `x-permission` in `src/api/openapi.json`.
  - The nav item goes in `src/components/layout/data/sidebar-data.ts`, next to the audit-log entry.
- Generated types already exist in `src/api/schema.d.ts`: `BugReportListItem`, `BugReportRead`, `BugReportUpdate`, `BugReportReleaseMatch`, `ReleaseSummary`, and the `If-Match` header on PATCH. Do not hand-write copies (R2).

**List contract** (`list_bug_reports`)
- Query params: `app_key`, `status`, `reporter_id`, `from` (inclusive), `to` (exclusive), `release_id`, `app_version`, `release_match`, `limit`, `offset`. The API sorts newest first.
- The audit-log `toAuditRange` helper (local day to instant, exclusive end) fits `from` / `to` directly. Reuse it, or lift it into `src/lib`.
- `reporter_id` exists. Use the uuid only, never the email, if a "reporter" filter or link is wanted.
- The list item has `description_preview`, `reporter {id, display_name, email}`, `handler`, `release`, `release_match`, `app_version`, `status`.
- The list item carries no `resolution_note`, `page_url`, `user_agent` or attachments. Those come from the detail GET, so detail needs its own query.

**If-Match is new in this repo**
- No feature code uses `If-Match` or `ETag` yet. Only `src/api/openapi-snapshot.test.ts` asserts the header is optional. PAN-019 deliberately skipped it.
- PAN-046 is the first consumer, so it sets the pattern.
- `unwrap()` returns only `data`. The PATCH 200 carries an `ETag` header, and the GET presumably does too, but nothing reads it.
- The openapi-fetch result includes `response`, so `result.response.headers.get('ETag')` is available. Either write a small helper next to `unwrap`, or return `{data, etag}` from the detail queryFn.
- The typed header is `"If-Match"?: string[] | null`. Pass `[etag]` and check how openapi-fetch serializes the array. A single strong tag must go out as one header value.
- The 412 response "carries the current ETag". The `ApiError` class holds no headers, only `details`. So after a 412, the reload path has to refetch the detail GET. Do not try to recover the tag from the error.

### Recommendations

1. **Structure** (R7: stay in plan). Create `src/features/bug-reports/`:
   - `index.tsx`, `data/search.ts`, `api/queries.ts`
   - `components/bug-reports-table.tsx`, `bug-reports-columns.tsx`, `bug-reports-filters.tsx`, `bug-report-detail-sheet.tsx`, `bug-report-status-dialog.tsx`, `bug-report-note-form.tsx`
   - `lib/safe-url.ts`, `data/errors.ts`
   - Route: `src/routes/_authenticated/bug-reports/index.tsx` (list). Make the detail URL-addressable, e.g. a `report` search param holding a uuid, so deep links and a reload work. Do not put it in a path with email. (AC1, AC2)
2. **Search params** (AC2, R5): `page`, `pageSize`, `app` (`APP_KEY_PATTERN`), `status` (`open|done`), `from`, `to` (days), `release` (guid), and `report` (guid) for the open detail. Use only enums, uuids, keys and days, never email or free text. Consider `appVersion` and `releaseMatch` as optional extras only if the plan includes them. The ticket names only app, status, date range and release.
3. **App filter options**: reuse the apps list query, or a free app-key input like audit-log. Pick one in the plan. The `release` filter has no release list until PAN-048, so use a validated uuid input, not a picker.
4. **Detail query** (AC3): `GET /api/v1/bug-reports/{report_id}`, keyed `bugReportsKeys.detail(id)`. Render every `BugReportRead` field as text nodes only.
   - **`page_url`**: parse with `new URL()` and render `<a href>` only if the protocol is `http:` or `https:`. Add `rel='noopener noreferrer'`, `target='_blank'`, and show the URL as text. Otherwise render plain text. Unit test this (`javascript:`, `data:`, malformed, `HTTP://`, and bidi characters).
   - Render the other text fields in elements that preserve whitespace (`whitespace-pre-wrap break-words`). They are untrusted and may hold bidi or invisible characters, so consider `dir='auto'` or `<bdi>`.
   - **Reporter email**: the API returns it, and the spec marks it PII. Showing it in the detail is acceptable, but keep it out of URLs, query keys, toasts and logs. Mask or omit it in the list if not needed. Show `display_name` first.
   - **Attachments** are PAN-047. Do not render or fetch them. Optionally show "N images" as a count.
5. **Release states** (AC4): derive a view model from `release_match` and `release`.
   - `reported`: "Release <version>", linked.
   - `inferred`: label it "Likely release (guess)" or similar, not as fact.
   - `none`: "No release".
   - `reported` or `inferred` with `release: null`: "Linked release was deleted".
   - Unknown future `release_match` values: show a neutral "Unknown" (the API says to tolerate them).
   - Put this in a pure function with a table-driven unit test. Check the `ReleaseSummary` field names for the version label (version/status are further down at schema.d.ts ~3465).
6. **Mutations** (AC5, AC6, R9). Write one `useUpdateBugReportMutation(api, options)` taking `{ id, etag, body }`, which sends the `If-Match` header.
   - Mark done and reopen use `ConfirmDialog` and name the report (short id plus an app/preview snippet, not the email). Follow `app-status-dialog.tsx`: `inFlight` ref, `retry: false`, never optimistic, `meta.handlesOwnErrors`.
   - The note is an inline form (react-hook-form + zod, textarea). Since a blank note is a 422, "clear" must send `resolution_note: null` explicitly. Whitespace-only input maps to a clear action or a validation error, not a blank string. Add a maximum length matching the API (check `openapi.json`).
   - A save with an unchanged note should not send a request.
   - Reopen "keeps the note", so do not clear it in the UI.
   - The status body sends only `status`. The note body sends only `resolution_note`. The API treats an absent field as unchanged.
   - **412**: keep the typed note in form state (do not reset the form), and show an inline `role=alert` "This report changed since you opened it" with a "Reload" button. Reload refetches the detail and updates the stored ETag. The draft stays and the user resubmits. Decide whether to show the server value beside the draft. Do not auto-overwrite.
   - **404**: show "report no longer exists" and invalidate the list.
   - **403**: use `ForbiddenPanel variant='inline'`.
   - **422**: show the message.
   - Add `isUnknownOutcome`-style handling (network/timeout): refetch the detail, since the write may have landed.
7. **Invalidation and announcement** (AC6, R10). On success, invalidate `bugReportsKeys.all` (list and detail) and show a `sonner` toast. Also put the message into a persistent `role=status` live region. Toasts alone are not always announced. Copy such as "Report marked done." or "Note saved."
8. **Read-only users**: gate controls with the existing permission hook (see how `apps` row actions check `ACTIONS`). With read but not write, hide or disable done / reopen / note and show the note as read text. A 403 on PATCH must still be handled.
9. **Table a11y** (R10): semantic `<Table aria-label='Bug reports'>`. Each row needs a real button (e.g. on the preview) to open the detail, not a clickable `<tr>`. Status is a badge with text, not colour only. Reuse the filters pattern with labelled inputs, the sr-only status announcer, the inverted-range message with `aria-describedby`, and the empty-state split (filtered vs none).
10. **Tests** (R8, AC7). Follow `audit-log-table.test.tsx`, `apps/api/queries.test.tsx` and `app-status-dialog.test.tsx`, with the API mocked at the network layer and a client injected via an `api` prop.
    - List: loading, empty, filtered-empty, error + retry, 403, 422 reset, pagination, filters mapped to params (including `release_id`), and no email in the URL or query key.
    - Detail: all fields, the four release states, `page_url` safe/unsafe, and a 404 on open.
    - Mutations: done and reopen confirm and cancel, request headers and body (`If-Match` sent, only the changed field in the body), note edit, note clear (`null`), and 412 keeping the draft and reload.
    - Also test 404, 403 on write, a read-only user, and no optimistic change before the response.
    - Unit tests: `toBugReportsListParams`, the `safe-url` helper, the release-state mapper and the search schema. Also `registry.test.ts` entries and the openapi snapshot (the path list already includes bug-reports).

### Risks

- **ETag visibility over CORS (highest).** Browsers hide `ETag` from cross-origin JS unless the API sends `Access-Control-Expose-Headers: ETag`. The earlier consult notes (PAN-009) mention only `Retry-After` being exposed. If ETag is not exposed, `response.headers.get('ETag')` returns null and the UI cannot send `If-Match`, so AC5 fails silently. Verify against the real API or ask org-admin-api. Do not fall back to deriving the tag from `updated_at`, because the format is the API's business.
- **Missing ETag handling.** If the tag is absent, the options are to send no `If-Match` (an unconditional write, which breaks the 412 guarantee) or to block saving. Decide this explicitly. I recommend sending `If-Match` only when a tag is known, and logging that as a known degradation in the plan. Mark-done is the less risky case; a note edit is where lost updates matter.
- **ETag staleness.** The list can sit stale while the detail is open. Use the ETag from the detail GET (or the last PATCH response), never from the list. Update the stored tag from each PATCH 200 so a second edit in the same session does not 412 against itself. Keep the tag in the query data, not in a form default.
- **Serialization of `If-Match: string[]`.** openapi-fetch may join or repeat headers. Test the actual outgoing header value on a stubbed fetch.
- **Access gap.** Spec §5.8 says the permissions are granted to no role, so only `admin:*` holders see the screen. A per-app admin who is granted `:read` would see every app's reports. Nothing in the UI can scope this, so do not work around it. Spec Q16 is open.
- **PII.** The list response includes reporter emails. Check that query keys, error-report meta and the toast copy never contain them.
- **Stale 404/409 behaviour.** Apps refetches on 404/409. For reports, a 409 is not documented. Handle unknown errors generically.
- **Scope creep:** images (PAN-047), a release picker and release links (PAN-048), delete, and per-app scoping must stay out (R7, R11).

### Open questions

1. Does org-admin-api send `Access-Control-Expose-Headers: ETag` for `admin` origins? Does GET detail return an `ETag`, or only PATCH? (Blocks AC5.)
2. If there is no ETag, should the UI save unconditionally or block? Who decides? (Suggest: owner or planner; record it in the plan.)
3. How should the list identify and show the reporter: `display_name` only, or also email? The email is PII but useful for triage. Is it OK in the detail only?
4. Which filters beyond the four in the ticket (`reporter_id`, `app_version`, `release_match`)? Suggest none for v1 unless cheap.
5. Detail as a Sheet driven by a `report` search param (like audit-log's sheet but URL-backed), or a separate `/bug-reports/$id` route? The first needs no new route-registry entry. The second needs `AuthenticatedRouteId` coverage.
6. Maximum length and trimming rules for `resolution_note`: confirm in `openapi.json` (`BugReportUpdate` has no `maxLength` visible in the generated type).
7. Does the nav item need a "pending" or "forbidden" treatment when the user lacks `:read`? Follow the existing sidebar permission filtering, and confirm that `sidebar-data.ts` gates by `ROUTE_PERMISSIONS`.

Key files read:
- /home/user/admin-pan/work/tickets/PAN-046/ticket.md
- /home/user/admin-pan/docs/spec-v1.md (§5.8, lines 101-111)
- /home/user/admin-pan/src/features/audit-log/api/queries.ts
- /home/user/admin-pan/src/features/audit-log/data/search.ts
- /home/user/admin-pan/src/features/audit-log/components/audit-log-table.tsx
- /home/user/admin-pan/src/features/audit-log/components/audit-log-filters.tsx
- /home/user/admin-pan/src/features/apps/api/queries.ts
- /home/user/admin-pan/src/features/apps/components/app-status-dialog.tsx
- /home/user/admin-pan/src/api/client.ts
- /home/user/admin-pan/src/api/errors.ts
- /home/user/admin-pan/src/api/schema.d.ts (bug-report schemas, lines ~2059-2272; operations at ~9653 and ~9793)
- /home/user/admin-pan/src/lib/permissions/registry.ts
- /home/user/admin-pan/src/lib/mutation-success.ts
- /home/user/admin-pan/src/api/openapi-snapshot.test.ts
