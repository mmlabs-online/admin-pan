## Findings
- `GET /api/v1/audit-logs/export` is already in `src/api/schema.d.ts` (operation `export_audit_logs_api_v1_audit_logs_export_get`, around line 8157). It returns `text/csv`, at most 10,000 rows, newest first.
  - Its query filters are the list filters plus `org_id`. It has no `limit` or `offset`.
  - The 200 response carries `Content-Disposition`, `X-Export-Row-Count` and `X-Export-Truncated` ("true" or "false").
  - The documented error codes are 401, 403 and 422. The schema says each export is itself audited as `audit_log.exported`.
  - The schema says that when the result is truncated, staff should narrow with `to` set to the last row's `occurred_at`.
- The shared client blocks a CSV response today. In `src/api/client.ts` (lines 71-103) the `onResponse` middleware throws `invalid_response` for any 2xx body that isn't JSON. The only bypass is `isAttachmentContentPath` plus an image type. The client also sends `Accept: application/json` by default (line 128).
- `src/api/attachments.ts` is the model to copy. It uses a narrow, path- and type-scoped bypass, `parseAs: 'arrayBuffer'`, an `Accept` override, a check of the response `Content-Type`, and `ApiError` kind `invalid_response` for refusals. R2 and `no-http-outside-api.test.ts` mean the new code must live in `src/api/`.
- `toAuditListParams` in `src/features/audit-log/api/queries.ts` maps the URL search to the list params. It already drops invalid UUIDs and app keys and converts the date range with `toAuditRange`. Its output includes `limit` and `offset`, which the export would reject.
- `src/features/audit-log/index.tsx` renders the header and `AuditLogTable`, so there is no toolbar action yet.
- The permission registry has `audit.view` (`admin:audit:read`, mapped to `GET /api/v1/audit-logs`) and a route entry for `/_authenticated/audit-log/`. There is no export entry.
- PAN-016 and PAN-041 are both MERGED, and the ticket says ADM-022 is MERGED. I did not check the org-admin-api backlog myself.

## Recommendations
1. **API layer (AC1, AC2, R2, R5).** Add `src/api/audit-export.ts` with `exportAuditLogs(api, params, signal)`.
   - Call `api.GET('/api/v1/audit-logs/export', { params: { query }, parseAs: 'blob' or 'arrayBuffer', headers: { Accept: 'text/csv' }, signal })`.
   - The Bearer header comes from the existing fetch wrapper. Never put a token in a URL, and don't use an `<a href>` download of the API URL.
   - Extend the middleware bypass narrowly: status 200, pathname exactly `/api/v1/audit-logs/export`, and normalized content type `text/csv`. Anything else keeps the `invalid_response` check.
   - Return `{ blob, filename, rowCount, truncated }`.
   - Parse `X-Export-Truncated` strictly (`=== 'true'`). Parse `X-Export-Row-Count` as a non-negative integer, and treat a missing or invalid value as unknown.
   - Read `Content-Disposition` defensively. Prefer `filename*=UTF-8''...`, then `filename=`, and strip any path. Allow only `[A-Za-z0-9._-]` and a `.csv` suffix, and cap the length. Otherwise use a fixed fallback such as `audit-log.csv` (R6-style hardening).
   - Cross-origin note: the browser can only read `Content-Disposition` and the `X-Export-*` headers if the API lists them in `Access-Control-Expose-Headers`. Confirm that with the API. If it doesn't, the fallback name always applies, and the truncated notice cannot work.
2. **Params.** Add a `toAuditExportParams(search)` helper that reuses `toAuditListParams` and drops `limit` and `offset`, typed from the export operation's query type. Export what the user is filtering by, not the current page. Check whether the UI's `org` filter is covered, since the export accepts `org_id`.
3. **Save the file.** Use a helper that creates an object URL, clicks a temporary anchor with `download=filename`, then revokes the URL. Keep it out of `src/api/` unless it touches HTTP. Never render CSV content as HTML.
4. **CSV injection.** Excel can run cell text that starts with `=`, `+`, `-` or `@`. The API owns the CSV content. Ask in the ticket whether ADM-022 neutralises such cells. If not, record a follow-up for org-admin-api and don't patch the file in the UI.
5. **UI (AC3, AC4, AC1).** Add an "Export CSV" button to the table toolbar or the page header, next to the filters.
   - Gate it with `admin:audit:read` using the same registry pattern. Add a registry entry such as `audit.export` mapped to `GET /api/v1/audit-logs/export`, and check that the registry test still passes.
   - Show helper text such as "Each export is recorded in the audit log", via a tooltip or `aria-describedby` and also visible text. A tooltip alone is not enough for WCAG 2.2.
   - Use `useMutation`. Disable the button while `isPending`, and set `aria-busy`. Also ignore re-entry inside the handler so a double click can't send two requests.
   - Success toast (sonner): "Exported N rows".
   - Truncated: a persistent, non-toast notice. A toast alone vanishes and is poor for AA. For example: "Exported N rows. The export is limited to 10,000 rows, so narrow the date range and export again." Put it in an `role='status'` or `aria-live='polite'` region. N comes from the header; if it is missing, say "the maximum number of rows".
   - Errors:
     - 403: use the existing permission-denied display with `required: admin:audit:read`.
     - 422: show the API message, which covers `from` after `to`.
     - Network error and timeout: show a retryable message.
     - Cancel the request on unmount with the `AbortSignal`.
   - After the export, invalidate `auditLogsKeys.lists()`. The export writes an `audit_log.exported` row, so the list may be stale. This is not an optimistic update, so R9 is satisfied.
6. **Tests (AC5, R8).** Mock at the network layer.
   - Client tests: the bypass applies only to the export path and `text/csv`; a CSV response on any other path is still rejected; the header parsing cases; and `filename*` plus fallback name sanitising.
   - Component tests:
     - The filters are sent as the right query and `limit`/`offset` are absent.
     - The Authorization header is present.
     - The download is triggered, with `URL.createObjectURL` and the anchor stubbed.
     - The truncated notice shows the row count.
     - 403, 422 and network error each show the right message.
     - A double click produces exactly one request.
     - The button is hidden or disabled without `admin:audit:read`.

## Risks
- If the CORS expose-headers are missing on the API, the filename, row count and truncated flag are unreadable. The truncated notice, which is an acceptance criterion, would then silently never appear. Verify this against the real API, or fail loudly when the header is absent on a 200.
- Widening the JSON-only check in `client.ts` weakens R2/R6 if it's too broad. Keep it exact on method, path and type, and test the negative cases.
- Loading 10,000 rows into a Blob in memory is fine for CSV. Don't parse or render it.
- The audit log records the exporter but not the filters. That is the API's concern.
- A filename from `Content-Disposition` is untrusted input. A path or odd characters must not reach the anchor's `download` attribute unsanitised.

## Open questions
- Does the API expose `Content-Disposition`, `X-Export-Row-Count` and `X-Export-Truncated` via CORS?
- Does the CSV neutralise formula-leading cells?
- Should the UI offer a "narrow to before <last row's occurred_at>" helper? The API schema suggests `to` = the last row's `occurred_at`, but the response doesn't give that value in a header. The spec says staff only need to be told to narrow the date range, so I recommend not building one.
- Is the Export action also wanted anywhere else, for example on the user detail sheet links? I assume not (R7).
- Which UI filters map to `org_id`? Check the list search schema in `src/features/audit-log/data/search.ts` before wiring the export.
