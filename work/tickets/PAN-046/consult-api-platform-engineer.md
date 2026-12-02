Consult report (api-platform-engineer) for PAN-046, bug-report list, detail, done, reopen and note. This is read-only. I checked the shipped org-admin-api code (router.py, schemas.py, staff_service.py, repository.py, core/etag.py, core/errors.py, core/cors.py), plans ADM-029 and ADM-038, and admin-pan `src/api/schema.d.ts` and `client.ts`. I did not read the ADM-030 plan or ticket, and I did not diff `openapi.json` against the live API.

## Findings

### 1. Contract is stable and the snapshot is current
The `schema.d.ts` types already include everything PAN-046 needs:
- `BugReportListItem` and `BugReportRead` have `release_match`, `release` and `app_version`.
- `BugReportReleaseMatch` is `"reported" | "inferred" | "none"`.
- The `/api/v1/bug-reports` list has `release_id`, `app_version` and `release_match` filters.
- All three bug-report operations are generated (list, get, PATCH). The attachment content route is also there, but it belongs to PAN-047.

The ADM-038 additions are therefore in the snapshot. No API ticket is needed for the PAN-046 acceptance criteria.

### 2. Endpoints and permissions (as built, `router.py`)

| Call | Permission | Success headers | Errors |
|---|---|---|---|
| `GET /api/v1/bug-reports` | `admin:bug-reports:read` | `Cache-Control: no-store`, no ETag | 401, 403, 422 |
| `GET /api/v1/bug-reports/{report_id}` | `admin:bug-reports:read` | `ETag`, `no-store` | 401, 403, 404, 422 |
| `PATCH /api/v1/bug-reports/{report_id}` | `admin:bug-reports:write` | `ETag`, `no-store` | 401, 403, 404, 412, 422 |

- The list returns `Page<BugReportListItem>` with `{items, total, limit, offset}`. The sort is fixed: `created_at DESC, id DESC`. There is no sort parameter, which matches "newest first".
- The admin-pan `Page<T>` type in `page.ts` fits as is. Use `toPageParams` for `limit` and `offset`.
- The list item has `description_preview` (the first 200 characters), `app_version`, `release_match`, `release: ReleaseSummary | null`, `reporter {id, display_name, email}` and `handler {id, display_name} | null`. It has no `description`, `page_url`, `user_agent` or `resolution_note`; those are in the detail only.
- The detail adds `description`, `page_url`, `user_agent`, `resolution_note` and `attachments[]`. `attachments` is optional in the generated type (`attachments?:`), so handle `undefined` as an empty list.
- The reporter's `email` is non-null (`string`). `handler` has no email.

### 3. List filters (query parameter names)
- `app_key`: a string that must match the API's app-key pattern (`APP_KEY_RE`). An unknown key gives an empty page, not an error.
- `status`: `open` or `done`.
- `from` is inclusive and `to` is exclusive. Both are timezone-aware datetimes. A naive datetime gives 422.
- `from` > `to` gives 422 with `code: "unprocessable"` and `details: [{field: "from", reason: "after_to"}]`. The client type `UnprocessableDetail` in `errors.ts` fits this.
- `release_id`: a UUID. It matches any report linked to that release, whatever `release_match` is.
- `app_version`: 1 to 64 characters, exact and case-sensitive. The ticket does not ask for this filter, but it is available.
- `release_match` filter: also available and not in the ticket.
- `reporter_id` (a UUID) exists, so no email is needed as a filter. Per R5 there must be no email filter. There is none, and the UI must not add a free-text email search.

Two points need care with the date range:
- The ticket says "date range". The UI will probably use date inputs. Convert them to full ISO datetimes with an offset.
- For an inclusive end date, send `to` as the start of the next day. Otherwise `to` excludes the whole last day.
- Decide whether days are local or UTC and test it. A date-only value like `2026-12-01` is not a valid aware datetime and gives 422.

### 4. PATCH semantics (`BugReportUpdate`, `triage.py`, `staff_service.py`)
The body is `{status?: "open"|"done", resolution_note?: string|null}` and `extra="forbid"`.
- An empty body gives 422.
- `status: null` gives 422. The generated type allows `status?: ... | null`, but the server rejects an explicit null, so never send it.
- An absent `resolution_note` leaves it unchanged. `resolution_note: null` clears it.
- A blank or whitespace-only note gives 422. The note is stripped, limited to 5000 characters, and control characters are rejected (the same rule as the description).
- Do not send an empty string for "clear". The note editor must map an empty or whitespace-only field to `null`. Add a test for note clear. The ticket already asks for "note edit and clear".
- A note is allowed on an open report.
- Reopening keeps the note.
- Marking done sets the handler to the caller and `handled_at` from the DB clock.
- A request that changes nothing (the same status, the same note, or a done report marked done again) returns 200 with no write and no audit row. `updated_at` and the ETag stay the same. This means a stale "done" from another tab is not an error unless `If-Match` is sent, which is a good reason to send it.
- A PATCH with both status and note writes two audit rows. This is not visible to the UI.
- The 200 response body is the full `BugReportRead` plus a new `ETag` header. Use it to replace the detail cache directly (`setQueryData`), then invalidate the list.

### 5. If-Match, ETag and 412 in detail
- The ETag is strong, quoted, and holds the microsecond epoch of `updated_at`, for example `"1764700000123456"`. It is derived from the stored row, not from the response bytes.
- The 412 check happens after the row lock and before the no-op short-circuit, so a stale `If-Match` always gives 412, even for a no-op.
- `If-Match` accepts a list of strong tags or `*` alone. A weak tag (`W/"..."`), a malformed tag or a `*` inside a list gives 412.
- The generated header type is `"If-Match"?: string[] | null`. Pass `[etag]` (a one-element array). Check that openapi-fetch serializes the header correctly and add a client-level test for the exact header value.
- On 412 the body is `{error:{code:"precondition_failed", message:"Resource was modified; re-fetch and retry", details:null}}`. The status is 412.

**Gap in admin-pan: the ETag is lost on a 412.**
- `ApiError` in `errors.ts` deliberately holds no headers (only `status`, `code`, `message`, `details`, `retryAfter`).
- The API puts the current ETag in the 412 response header, but the generated 412 type does not list `ETag` (only `X-Request-ID`).
- The client cannot read the current ETag from a 412. That is fine if the reload simply refetches the detail (which returns the ETag), so PAN-046 does not need the 412 header.
- So the "reload" action must be a refetch of `GET /{id}`. Do not try to read the 412 header, and do not retry the PATCH automatically with a new ETag. The user must see the new state first.

**Where the ETag comes from.**
- The client types give `ETag` only through `response.headers` on the openapi-fetch result. `unwrap()` returns `data` only, so the detail hook needs a variant that returns `{data, etag}`. This is the first use of `If-Match` in `src/features`: the grep found it only in the snapshot test (`openapi-snapshot.test.ts:50`) and the schema.
- The API exposes `ETag` through CORS (`Access-Control-Expose-Headers` has `ETag`) and allows the `If-Match` request header, so the browser can read and send both. In tests with a mocked network layer, also set the expose header, or the test passes for the wrong reason. I could not confirm that the real origin `admin-portal.mmlabs.online` is registered with the API CORS list. The AC for the real API depends on that.
- The ETag is tied to `updated_at` only. Fields that are not part of the row (attachments, the joined release link and the reporter's display name) can change without a new tag. This does not matter for the PATCH check.

**Note on the typed note.**
- After a 412 the server state has changed, the user's typed note must stay in the form, and "Reload" must refetch without clearing local form state until the user decides. Offer "Apply my note on the latest version" (refetch, then resend with the new ETag) as a separate explicit action.

### 6. Release link semantics (ADM-038, as shipped)
- `release_match = none`: `release` is null and nothing was linked.
- `reported`: the app's version string equals a release version of that app, and the report links to that release record.
- `inferred`: no version or an unknown version was sent, and the API linked the production release that was live at submit time. The UI must label this as a guess.
- `reported` or `inferred` with `release: null` means the linked release was deleted afterwards (the FK sets null). The `release_match` value is kept. This is the case the AC calls "a linked release that was deleted". Show it as "linked release deleted", not as "none".
- The stored match never changes later, so a redeploy does not move it.
- `release` is a `ReleaseSummary`: `id`, `app_key`, `environment`, `version`, `status`, `git_sha`, `deployed_at`, `deployment_pr`, `deploy_run_url`, `has_migrations`, `changes_count`, `created_at`, `updated_at`.
- I only read the top of the type, so check the field list in `schema.d.ts` (around line 3425) when you plan the "linked release" cell.
- The doc says clients should tolerate unknown `release_match` values. Render an unknown value as plain text, do not throw.
- `deployment_pr` and `deploy_run_url` come from CI and are untrusted (R6). Apply the same http(s) check before making a link. The detail of a release is `admin:*` only and PAN-048 owns the release screen, so a link from a report to a release page must not assume the user can open it. Q15 in the spec is answered "yes" and refers to the release-to-reports link, which is PAN-048's.

### 7. Untrusted text
The API returns these verbatim and marks them untrusted in the OpenAPI description: `description`, `description_preview`, `page_url`, `app_version`, `user_agent`, `resolution_note` and `display_name` (reporter and handler). They may contain `< > & " '` and bidi or invisible characters.
- Render as React text only.
- Truncate `description_preview` with CSS, not by cutting the string again.
- The API recommends making invisible and bidi characters visible. This is a UI choice, so decide it in PLAN, and do it in a shared helper that also covers the display name and `app_version`.
- `page_url` is "http(s) only, enforced at submit", but the API says to re-check the scheme before rendering a link. The AC already requires it. Use `new URL()` and check `protocol` is `http:` or `https:`. Add `rel="noopener noreferrer"` and `referrerPolicy="no-referrer"`. Never put the report's `page_url` in an admin-pan URL or a log.
- The reporter's email is shown in the UI only. It must not go into the list's search params (R5). The only reporter filter is `reporter_id`, which is a UUID.

### 8. Errors for this feature
The envelope is `{error:{code,message,details}}`, which `errors.ts` already parses.
- 401: `unauthorized`. The client already sends it to the auth gate.
- 403: `permission_denied`, with `details` an object. R4 says it must be shown.
- 404: `not_found`, "Bug report not found". It applies to the detail and the PATCH, for example when the report was deleted or the id is wrong. A non-UUID id is 422.
- 412: `precondition_failed` (see above).
- 422 from FastAPI is `validation_error` with `details: [{type, loc, msg}]` (the `ValidationErrorDetail` shape). 422 from the service is `unprocessable` with `details: [{field, reason}]`. The note form must handle both.
- The OpenAPI says the 422 description covers both codes. Do not parse `msg` for the user.
- No 409 or 429 is documented for these routes. A global 429 or 5xx can still occur, so use the shared error handler.

### 9. Query hooks and types
- Use `paths['/api/v1/bug-reports']['get']['parameters']['query']` and `components['schemas']['BugReportRead']` etc. Do not hand-write the types (R2).
- The generated query types are `string | null`, so the hook should drop `undefined` and empty values before calling. The URL search schema (zod) should hold app, status, from, to, release_id (and offset/limit), and map them in one place.
- A query key should include the filters and page. After PATCH, invalidate both the list and the detail keys (AC). Because the PATCH response is the full detail, `setQueryData` on the detail and `invalidateQueries` on the list.
- The generated 403 for list/detail/PATCH is typed as `ErrorEnvelope`, and the error is thrown by the middleware, so hooks never see it as `data`.

## Recommendations (tied to AC and rules)
1. **AC1 (R4):** gate the nav item and route on `admin:bug-reports:read`, and the done, reopen and note controls on `admin:bug-reports:write`. The registry already has both keys (`src/lib/permissions/registry.ts:12-13`). Handle a 403 on each call even if the control is shown.
2. **AC2:** keep the filter state in the URL as `app_key`, `status`, `from`, `to`, `release_id`, plus `offset`/`limit`. Use ISO datetimes with an offset, convert date inputs once (end date + 1 day as exclusive `to`), and never put an email in the URL. Validate the search with zod and drop invalid values rather than crashing.
3. **AC2 (list columns):** show `app_key`, `description_preview`, reporter (`display_name`, with email only in the cell, not in the URL or `title` attribute that gets logged), status, `app_version`, and the linked release (`release.version`, or "deleted"/"none" states).
4. **AC3 and AC4 (detail and release states):** render every field of `BugReportRead`. Make a small `ReleaseLink` component for the three `release_match` values plus the `reported|inferred` with `release: null` case, with "inferred" labelled as a guess, and tolerant of unknown values.
5. **AC5 (R9):** done and reopen go through a confirm dialog that names the report (short id plus app key; avoid putting the description or email in the title). Send `If-Match` with the ETag of the detail the user is looking at. It is not optimistic: update the cache from the 200 response only. Reuse the shared `confirm-dialog`.
6. **412 handling:** keep the form state (typed note) and show a message with a "Reload" button. Reload refetches the detail and does not clear the note. Do not auto-retry. Test that the note text survives a 412.
7. **AC6 (R10):** announce the success or failure with an `aria-live` status message (sonner alone may not be enough for a screen reader, so check how other features do it). Invalidate the list and detail queries.
8. **Note field:** map empty or whitespace-only to `null` only when the user explicitly clears. Show a clear action. Use the 5000 limit (the same as the server) in the zod schema, but let the server decide. Send only the changed fields so a note edit does not send `status`.
9. **Tests (AC7):** mock the network, not the client, and cover list loading, empty, error and 403, filters in the URL, done, reopen, note edit and clear, 412 (typed note kept, reload refetches), 404 on the detail and on PATCH, and a read-only user (has `:read` only). Add a client-level test that `If-Match` is sent as expected. Add a test that a report with `release_match: 'reported'` and `release: null` shows "deleted". Add XSS and bad-URL cases for `page_url` (`javascript:`, `data:`, relative, and a very long string).
10. **PAN-047 boundary:** the detail's `attachments` array may be non-empty. PAN-046 should only show a count (or nothing) and leave image loading to PAN-047, so the two tickets do not conflict. Decide this in PLAN.
11. **Follow-ups for admin-pan (not this diff):** if a later screen needs the current ETag from a 412, `ApiError` would need to expose a few safe headers. The API also does not list `ETag` on the 412 in OpenAPI, which is a doc gap in org-admin-api, low priority.

## Risks
- **R-1 (medium): a stale detail view.** The detail ETag comes from the last fetch. If the detail is cached by TanStack Query with a long `staleTime`, `If-Match` will be stale, so the user sees 412 more often. Use a short `staleTime` (or refetch on open) for the detail.
- **R-2 (medium): the no-op PATCH.** The server returns 200 for "done on done" without writing. A user who confirms done on a report that was already marked done by another admin gets success with the other admin's name as handler. Without `If-Match` this is silent. Always send `If-Match`, and show the handler from the response, not from the form.
- **R-3 (medium): the list is not versioned.** The list has no ETag and `no-store`, so it cannot be conditionally refetched. Do not rely on it for a pre-write check.
- **R-4 (medium): `from`/`to` day boundaries.** Local day versus UTC and the exclusive `to` can silently drop or add a day. Pick one rule and test it.
- **R-5 (low-medium): PII exposure.** The API sends the reporter's email in the list for every `:read` holder. The UI must keep it out of URLs, logs, analytics and error reports (R5), and out of dialog titles that may be copied into toasts. Also confirm the toast text for 412 and 403 does not echo the response body or email.
- **R-6 (low): enum drift.** The API says clients should tolerate unknown `release_match` values. A TypeScript union that exhausts three values with `never` will break at runtime on a new value.
- **R-7 (low): header array serialization.** `If-Match` is typed `string[]`. If openapi-fetch serializes it unexpectedly (for example as comma-joined or repeated headers), the API joins repeated values with commas, so a single tag is fine. Test it.
- **R-8 (low): access scope.** The spec §5.8 and Q16 say the API has no app-scoped read. Granting `admin:bug-reports:read` to a per-app admin role would show them every app's reports, including reporter emails. Per the ticket this is out of scope, but the permission label and any docs in admin-pan must not suggest it can be given to app admins.
- **R-9 (low): the ADM-038 plan versus code.** The plan says "environment from the version grammar" (spec default) and the Origin alternative was an open question. I did not check which won. It affects only how the API links, not the contract the UI reads.

## Open questions
1. **Date range UI:** local time or UTC for the day boundaries, and is the end date inclusive in the UI (so `to` = the next day's start)? Not decided in the ticket.
2. **Attachments in PAN-046:** should the detail show an attachment count or a placeholder until PAN-047, and should the CSP/`img-src blob:` work wait for PAN-047? (The spec §5.8 says the CSP must allow `img-src blob:`.)
3. **Extra filters:** should the UI also expose `app_version` and `release_match` filters (they exist and are cheap), or only the four the ticket lists? R7 says stay inside the ticket, so I recommend not adding them and recording a follow-up. Your call.
4. **Release link target:** should the linked release in the list or detail link to the Release log screen (PAN-048)? If that screen is `admin:*` only, a link may lead non-super-admins to a 403 page. Decide whether to link only when the user holds `admin:*`, or not at all in PAN-046.
5. **How to announce status:** which existing mechanism do other features use for aria-live announcements (R10)? I did not check, and sonner alone may not satisfy it.
6. **CORS origin:** is `admin-portal.mmlabs.online` (and the local dev origin) registered on app `admin` so the browser can read `ETag`? Needed before the real-API tests mean anything.

Relevant files:
- /home/user/admin-pan/work/tickets/PAN-046/ticket.md
- /home/user/admin-pan/src/api/schema.d.ts (bug-report schemas near lines 2063-2272; operations near 9653-9880)
- /home/user/admin-pan/src/api/client.ts, errors.ts, page.ts
- /home/user/admin-pan/src/lib/permissions/registry.ts
- /home/user/mmlabs-online/org-admin-api/app/modules/bug_reports/router.py, schemas.py, staff_service.py, repository.py
- /home/user/mmlabs-online/org-admin-api/app/core/etag.py, errors.py, cors.py
