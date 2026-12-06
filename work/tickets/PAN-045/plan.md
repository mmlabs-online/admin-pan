Status: READY

# Plan — PAN-045: Export the audit log as CSV

## Scope summary
- Ticket goal: "Let staff download the filtered audit log as CSV through the API export (the client-side export was removed in PAN-016)."
- Ticket spec reference: "`docs/spec-v1.md` §5.5. Export is not named there; owner put it in scope on 2026-11-30. Separate from Reports (§5.7, PAN-021)."
- `docs/spec-v1.md:90` (§5.5): "Read-only, filterable list (actor, action, target, time) with before/after detail; links from users/orgs to their history." Export is not in the spec. **Scope conflict, flagged:** the ticket's owner note (2026-11-30) is the only scope source. See Assumption A1.
- API contract (`src/api/schema.d.ts:8157-8227`, `src/api/openapi.json:14641-14660`): `GET /api/v1/audit-logs/export`, `x-permission: admin:audit:read`. Query: `actor_user_id, actor_kind, action, target_type, target_id, app_key, org_id, outcome, from, to`. 200 description: "The audit log as CSV, newest first, at most 10,000 rows. When truncated (`X-Export-Truncated: true`), narrow with `to` = the last row's `occurred_at`. `limit`/`offset` are not accepted. Each export is audited (`audit_log.exported`)." The 200 headers are `Content-Disposition`, `X-Export-Row-Count`, `X-Export-Truncated` ("true" | "false"), `Cache-Control` and `X-Request-ID`. Errors are 401, 403 and 422 ("Invalid filter, or from after to") as `ErrorEnvelope`.
- org-admin-api `main` (orchestrator note in `consult-security-architect.md:83-87`):
  - CORS `ADMIN_POLICY` exposes `Content-Disposition, X-Export-Truncated, X-Export-Row-Count, X-Request-ID`.
  - `escape_cell` neutralises formula-leading cells.
  - The 200 is `text/csv; charset=utf-8` with `Content-Disposition: attachment; filename="audit-log-<UTC stamp>.csv"` and `Cache-Control: no-store`.
  - The CSV has no UTF-8 BOM.
- `work/decisions.md`: nothing on export or audit.
- Rules that apply: R2 (only `src/api/` does HTTP, types from the schema), R3/R5 (token in the header only, never in a URL, no PII in logs), R4 (`admin:audit:read`, 403 handled), R6 (untrusted filename, no HTML sinks), R8, R10.

## Acceptance criteria → verification
| # | Criterion | How the reviewer verifies it |
|---|---|---|
| 1 | An Export CSV action on `/audit-log` sends the current filters with the Bearer header through `src/api/`; no token in a URL (R5). | `audit-log-export.test.tsx › sends the current filters as export params, without limit/offset/page`; `audit-export.test.ts › goes through bearerFetch with Authorization: Bearer and no token in the URL`; `toAuditExportParams` unit tests; `no-http-outside-api.test.ts` still green. Code read: there is no `fetch`, `window.open`, `location.href` or `<a href>` to the API URL in `src/features/`. |
| 2 | The file is saved under the API's `Content-Disposition` name or a fixed safe fallback. | `audit-export.test.ts › parseExportFilename …` cases (quoted name, `filename*=UTF-8''`, `../x.csv`, `a.exe`, control characters, too long, missing header lead to `audit-log-export.csv`); `audit-log-export.test.tsx › saves the blob under the API filename` and `› falls back to audit-log-export.csv` (the anchor `download` attribute and the blob bytes equal the API body). |
| 3 | When `X-Export-Truncated` is true, staff are told how many rows were exported and that they must narrow the date range. | `audit-log-export.test.tsx › truncated: a persistent role=status notice with the row count and "narrow the date range"`; `› truncated header missing: shows the could-not-confirm-complete warning`; `audit-export.test.ts › parses X-Export-Truncated strictly and the row count as 0..10000`. |
| 4 | The action is gated by `admin:audit:read` and says each export is recorded in the audit log. | `registry.test.ts` (existing) passes with the new `audit.export` entry; `audit-log-export.test.tsx › hidden when admin:audit:read is denied`; `› shows visible "Each export is recorded in the audit log." linked by aria-describedby`. |
| 5 | Tests: filters sent, download, truncated notice, 403, 422, network error, double click blocked. | The tests in `## Tests to write`, and `pnpm test` is green. Also run `pnpm typecheck && pnpm lint && pnpm format:check && pnpm build`, and the API-types check `pnpm api:types && git diff --exit-code src/api/schema.d.ts`. |

## Ming verification after merge
- Against the real API on the deployed admin, with a real `admin` origin:
  - Export downloads a file named `audit-log-<stamp>.csv`, not the fallback. This proves `Content-Disposition` is exposed through CORS.
  - A wide range (> 10,000 rows) shows the truncated notice with the count.
  - The export appears in the audit log as `audit_log.exported`.
- Open the file in Excel to confirm that non-ASCII text renders. No BOM is sent, so it may be garbled; that is an org-admin-api follow-up, see A5.

## Files to create / modify
| File | Change | Required because | High path? |
|---|---|---|---|
| `src/api/audit-export.ts` (new) | Contents:<br>- `AUDIT_EXPORT_PATH`<br>- `isAuditExportPath(url)` (pathname exactly `/api/v1/audit-logs/export`)<br>- `EXPORT_TIMEOUT_MS = 120_000`<br>- `MAX_EXPORT_BYTES = 50 MiB`<br>- `EXPORT_FALLBACK_FILENAME = 'audit-log-export.csv'`<br>- `parseExportFilename(header)`<br>- `parseExportMeta(headers)` returning `{ rowCount: number \| null, truncated: boolean \| null }`<br>- `exportAuditLogs(api, query, signal)` returning `{ blob, filename, rowCount, truncated }`<br>- refusal error code `export_refused` and `isExportRefused` | AC1-AC3, R2: the HTTP call and header parsing belong in `src/api/`. Same pattern as `attachments.ts`. | No |
| `src/api/client.ts` | Two changes:<br>1. Lines 76-84: add a second narrow bypass. It applies only when all hold: `request.method === 'GET'`, status 200, `isAuditExportPath(request.url)`, and `normalizeContentType(content-type) === 'text/csv'`.<br>2. Lines 38-41: the default timeout becomes `EXPORT_TIMEOUT_MS` when `timeoutMs` is unset and the request is a GET on the export path. All other paths keep 15 s / 30 s, and an injected `timeoutMs` still wins. | Today a `text/csv` 200 throws `invalid_response` (client.ts:85-103), and 15 s is too short for 10,000 rows (security finding 5). | No. Not in `High paths` in `loop.config.md` or `.github/risk-tiers.yml`; only `src/api/auth-client.ts` and `src/api/public-auth.ts` are High there. Tier: medium (default). |
| `src/api/index.ts` | Re-export `exportAuditLogs`, `isExportRefused`, `EXPORT_FALLBACK_FILENAME` and the result type. | Features import from `@/api`. | No |
| `src/api/client.test.ts` | New `describe('audit export bypass')` block next to `attachment content bypass` (line 320). | R8: the bypass must be tested exactly, including the negative cases. | No |
| `src/api/audit-export.test.ts` (new) | Unit tests for the parsers and `exportAuditLogs`. | R8, AC1-AC3. | No |
| `src/features/audit-log/api/queries.ts` | Changes:<br>- Add `AuditExportParams` (`NonNullable<paths['/api/v1/audit-logs/export']['get']['parameters']['query']>`).<br>- Extract the filter mapping at lines 35-48 into a shared `auditFilterParams(search)`. `toAuditListParams` becomes `{ ...toPageParams(...), ...auditFilterParams(search) }`.<br>- Add `toAuditExportParams(search)`, which returns only `auditFilterParams(search)` (`satisfies AuditExportParams`) and never adds paging. | AC1: export what the user filters by, and never send `limit`/`offset` (security finding 3). | No |
| `src/features/audit-log/api/queries.test.ts` | Add `toAuditExportParams` tests. The existing `toAuditListParams` tests must still pass unchanged. | R8 | No |
| `src/features/audit-log/lib/save-blob.ts` (new) | `saveBlob(blob, filename)`: create an object URL, append a hidden `<a download={filename} rel='noopener'>`, click it, remove it, and revoke the URL after 60 s. | AC2. Security finding 7 (revoking early aborts the download in some browsers). Kept out of `src/api/` because it does no HTTP. | No |
| `src/features/audit-log/components/audit-log-export.tsx` (new) | The `AuditLogExport` component (`search`, `api`, `disabled`). It contains:<br>- `<Can action='audit.export'>`<br>- an "Export CSV" button (lucide `Download` icon)<br>- the visible note "Each export is recorded in the audit log." linked by `aria-describedby`<br>- a `useMutation` with `meta: { handlesOwnErrors: true }`<br>- a synchronous `inFlight` ref plus `isPending` that disable the button and set `aria-busy`<br>- an AbortController that is aborted on unmount<br>- a persistent `role='status'` result line<br>- an inline `role='alert'` error line<br>- a success toast "Exported N rows"<br>- `invalidateQueries({ queryKey: auditLogsKeys.lists() })` on success | AC1, AC3, AC4, R4, R9 (not optimistic; invalidate after success), R10. | No |
| `src/features/audit-log/components/audit-log-export.test.tsx` (new) | Component tests (see the test table). | AC5, R8 | No |
| `src/features/audit-log/components/audit-log-table.tsx` | Render `<AuditLogExport search={search} api={api} disabled={inverted} />` next to `<AuditLogFilters>` (line 138), in a flex row aligned to the end. | AC1 places the action on `/audit-log`. The table already holds the parsed `search` and the injected `api`. | No |
| `src/features/audit-log/components/audit-log-table.test.tsx` | Replace `has no export button and no sortable headers` (lines 338-347) with `has an Export CSV button and no sortable headers`. | That test asserts the PAN-016 state, which this ticket deliberately changes. | No |
| `src/lib/permissions/registry.ts` | Add `'audit.export': perm('admin:audit:read', 'GET /api/v1/audit-logs/export')` after `audit.view` (line 253). | AC4, R4. `registry.test.ts:33-44` checks it against `openapi.json:14641`. | No |
| `docs/spec-v1.md` | §5.5: add one line: "Export: CSV of the filtered list via `GET /api/v1/audit-logs/export` (`admin:audit:read`, max 10,000 rows, each export audited) — owner, 2026-11-30, PAN-045." | Resolves the scope conflict flagged above (CLAUDE.md: spec is the source of truth). See A1. | No (low tier) |

## Data model / migration
None.

## API contract
| Method | Path | Request | Response | Codes | Permission |
|---|---|---|---|---|---|
| GET | `/api/v1/audit-logs/export` (consumed, not changed) | Query: `action, target_type, actor_kind, outcome, app_key, actor_user_id, target_id, from, to` (`org_id` exists but the UI has no org filter, so it is never sent). Headers: `Authorization: Bearer` (via `bearerFetch`), `Accept: text/csv, application/json`. | 200 `text/csv; charset=utf-8` with `Content-Disposition`, `X-Export-Row-Count`, `X-Export-Truncated`, `X-Request-ID` and `Cache-Control: no-store`. | 200, 401, 403, 422 (envelope) | `admin:audit:read` |

## Tests to write
All tests use Vitest browser mode with the injected fake `fetch` from `src/test-utils/api.ts` (ADR 0005, no MSW, never a real server). Every mocked export 200 carries `content-type: text/csv; charset=utf-8`, `Content-Disposition`, `X-Export-Row-Count`, `X-Export-Truncated` and `Access-Control-Expose-Headers` with those names, as the security consult asked.

| Test (file › name) | Covers |
|---|---|
| `src/api/client.test.ts › audit export bypass › a text/csv 200 on GET /api/v1/audit-logs/export is returned as an ArrayBuffer and not rejected` | client.ts bypass |
| `… › a text/csv 200 on any other path (e.g. /api/v1/audit-logs) is still invalid_response` | Bypass stays narrow (R2/R6) |
| `… › a text/html 200 on the export path is still invalid_response` | Bypass is type-scoped |
| `… › a lookalike path (/api/v1/audit-logs/export/x, /api/v1/audit-logs/exportx) is still invalid_response` | Exact path match |
| `… › 403/422 envelopes on the export path still map to ApiError with code and message` | Error path unchanged |
| `… › export GET without timeoutMs uses EXPORT_TIMEOUT_MS; other GETs keep 15 s` (assert on the computed timeout through an exported pure helper `defaultTimeoutMs(req)`; fake timers are not needed) | Per-path timeout |
| `src/api/audit-export.test.ts › parseExportFilename accepts attachment; filename="audit-log-20261206T060800Z.csv"` | AC2 |
| `… › parseExportFilename decodes filename*=UTF-8''… strictly and prefers it over filename=` | AC2 |
| `… › parseExportFilename falls back for ../x.csv, a\\b.csv, a.exe, name with control chars or spaces, > 100 chars, malformed percent-encoding, and a missing header` | AC2, R6 |
| `… › parseExportMeta: truncated only for exactly "true"; "false" gives false; missing or other gives null` | AC3 |
| `… › parseExportMeta: row count only for /^\d+$/ and ≤ 10000; otherwise null` | AC3 |
| `… › exportAuditLogs sends the query, Accept: text/csv, application/json, and returns blob, filename, rowCount, truncated` | AC1-AC3 |
| `… › the blob bytes equal the response body exactly and the blob type is text/csv;charset=utf-8` | No UI rewrite of API data (security) |
| `… › goes through bearerFetch with Authorization: Bearer and no token in the URL` (reuse the `bearerSetup` pattern from `client.test.ts:207-222`) | AC1, R3/R5 |
| `… › a body over MAX_EXPORT_BYTES is refused (isExportRefused)` | Size cap |
| `… › an auth epoch change during the request discards the data (ApiError kind aborted)` | Mid-download sign-out (security) |
| `src/features/audit-log/api/queries.test.ts › toAuditExportParams maps every filter like toAuditListParams` | AC1 |
| `… › toAuditExportParams has no limit, offset, page or pageSize keys` (`Object.keys` check, not only `satisfies`) | AC1, security finding 3 |
| `… › toAuditExportParams drops an invalid actor/target UUID and app key` | 422 avoidance |
| `src/features/audit-log/components/audit-log-export.test.tsx › sends the current filters as export params, without limit/offset/page` | AC1, AC5 "filters sent" |
| `… › saves the blob under the API filename` (stub `URL.createObjectURL`/`revokeObjectURL` and spy on `HTMLAnchorElement.prototype.click`; assert the `download` attribute and the blob text) | AC2, AC5 "download" |
| `… › falls back to audit-log-export.csv when Content-Disposition is unsafe` | AC2 |
| `… › success: toast "Exported N rows", no truncation notice, audit list queries invalidated` | AC3, R9 |
| `… › truncated: a persistent role=status notice with the row count and "narrow the date range"` | AC3, AC5 "truncated notice" |
| `… › truncated header missing: shows the could-not-confirm-complete warning` | AC3 (security: unknown is not complete) |
| `… › 403 shows the forbidden copy with Required permission: admin:audit:read in role=alert` | AC5 "403", R4 |
| `… › 422 shows the API message in role=alert` | AC5 "422" |
| `… › network error shows a retryable message; Export CSV works again` | AC5 "network error" |
| `… › double click sends exactly one request; button disabled with aria-busy while pending` | AC5 "double click blocked" |
| `… › hidden when admin:audit:read is denied` (`WithPermissions` from `src/test-utils/permissions.tsx`) | AC4, R4 |
| `… › shows visible "Each export is recorded in the audit log." linked by aria-describedby` | AC4, R10 |
| `… › disabled when the date range is inverted` | Avoids a guaranteed 422 |
| `… › unmount during the request aborts it and nothing is saved` | Abort on leave |
| `src/features/audit-log/components/audit-log-table.test.tsx › has an Export CSV button and no sortable headers` (replaces the test at line 338) | Placement on `/audit-log` |

## Approach
1. **Params.**
   - In `queries.ts`, extract `auditFilterParams(search)` from `toAuditListParams` (lines 35-48) and rebuild `toAuditListParams` on top of it. Its output must not change; the existing tests prove this.
   - Add `toAuditExportParams` typed against the export operation. It sends no paging and no `org_id`, because there is no UI filter for it.
2. **API module** (`src/api/audit-export.ts`, modelled on `attachments.ts`).
   - Call `api.GET('/api/v1/audit-logs/export', { params: { query }, parseAs: 'arrayBuffer', headers: { Accept: 'text/csv, application/json' }, signal })`, then `unwrap`.
   - Check that `data instanceof ArrayBuffer`, that the normalised content type is `text/csv`, and that `byteLength ≤ MAX_EXPORT_BYTES`. Otherwise throw the `export_refused` `ApiError` (`kind: 'invalid_response'`).
   - Capture `currentAuthEpoch()` before the call. If the epoch differs afterwards, throw an `aborted` `ApiError` and drop the bytes.
   - Build `new Blob([data], { type: 'text/csv;charset=utf-8' })` with a fixed type, never the response's type. Never alter the bytes.
   - `parseExportFilename`:
     - Prefer `filename*=UTF-8''<pct>`, decoded with `decodeURIComponent` inside a try block. Otherwise use `filename="…"` or a bare `filename=`.
     - Accept the name only if it matches `^[A-Za-z0-9._-]{1,100}\.csv$` and contains no `..`. Otherwise return `EXPORT_FALLBACK_FILENAME`.
   - `parseExportMeta`: `truncated` is `'true'` → true, `'false'` → false, anything else → null. The row count must match `/^\d+$/` and be ≤ 10000, otherwise null.
   - Never log the headers, the body or the error body.
3. **Client** (`client.ts`).
   - Import `isAuditExportPath` and `EXPORT_TIMEOUT_MS`. This mirrors the existing `attachments.ts` ↔ `client.ts` import pair: functions only, no top-level use, so the cycle is safe.
   - Add the 4-condition bypass after the image bypass.
   - Factor the default timeout into an exported `defaultTimeoutMs(req)` so it can be unit-tested.
   - No other behaviour changes. `credentials: 'omit'`, `redirect: 'error'`, `cache: 'no-store'` and `referrerPolicy` stay forced.
4. **Registry.** Add `audit.export` (R4).
5. **UI** (`audit-log-export.tsx`, `save-blob.ts`, `audit-log-table.tsx`).
   - **Layout.** The button sits next to the filters, with the note "Each export is recorded in the audit log." below it as visible text, linked by `aria-describedby` (R10: not a tooltip alone).
   - **Click handler.** If `inFlight.current` is set, return. Otherwise set it, create an `AbortController`, and call `mutate(toAuditExportParams(search))`. `onSettled` clears the ref.
   - **On success:**
     - Call `saveBlob(blob, filename)` and drop the blob reference.
     - Toast `Exported ${rowCount} rows` (count unknown → "Export saved").
     - Set the status line:
       - `truncated === true`: "Exported N rows. Exports stop at 10,000 rows — narrow the date range and export again." (N unknown → "the maximum number of rows").
       - `truncated === null`: "The export was saved, but the server did not confirm it is complete. Narrow the date range if rows are missing."
       - otherwise: clear the line.
     - Invalidate `auditLogsKeys.lists()`.
   - **On error** (`meta.handlesOwnErrors`, so the global toast does not double up), show an inline `role='alert'` message:
     - 401 / aborted: nothing (the session gate handles 401).
     - 403: `forbiddenCopy(error)` title, description and "Required permission: …".
     - 422: `error.message` (≤ 200 chars).
     - timeout / network: "Couldn't export. Check your connection and try again."
     - `export_refused` / `invalid_response`: "The server returned an unexpected file. Try again."
   - Use no CSV content in the DOM and no `dangerouslySetInnerHTML` (R6). Use `useMutation`, not `useQuery`, so the CSV never sits in the query cache (R5/PII).
6. **Tests** as listed. Then `pnpm format`, and run all checks from `loop.config.md`.
7. **Spec line** in §5.5 (A1).

Estimated size: about 290 lines of production code and about 380 lines of tests (see the split proposal).

## Specialist input used
- **frontend-developer**
  - Adopted:
    - API module in `src/api/` modelled on attachments (Rec 1).
    - `toAuditExportParams` without paging (Rec 2).
    - Temporary-anchor save (Rec 3).
    - `useMutation` with double-click guard and `aria-busy` (Rec 5).
    - Persistent `role=status` truncation notice rather than a toast only (Rec 5).
    - Visible audit note, not a tooltip only (Rec 5).
    - Invalidate `auditLogsKeys.lists()` (Rec 5).
    - Abort on unmount (Rec 5).
    - Registry entry `audit.export` (Rec 5).
    - Negative bypass tests (Rec 6).
  - Rejected:
    - "Narrow to last `occurred_at`" helper (open question). Not asked for by the ticket; the date filter works in whole days.
  - Other answers:
    - `org_id`: the search schema has no org filter (`search.ts:20-32`), so it is not sent.
    - Fallback name: used `audit-log-export.csv` from the security consult, so there is a single constant.
- **security-architect**
  - Adopted:
    - Exact method/path/type bypass (finding 1).
    - `Accept: text/csv, application/json`.
    - Fixed Blob type.
    - 50 MB cap.
    - Per-path 120 s timeout (finding 5).
    - Strict filename allowlist with forced `.csv` and the listed malicious cases.
    - Strict header parsing; a missing truncation header shows a warning (not "complete").
    - Bytes-unchanged test.
    - `useMutation` and no logging (PII).
    - Auth-epoch check before save.
    - Ref + `isPending` double-click guard.
    - Delayed revoke, `rel=noopener`, anchor removed (finding 7).
    - Expose-headers on every mocked response.
  - Resolved by the orchestrator note:
    - Formula injection is escaped server-side, so there is no UI rewrite.
    - CORS headers are exposed, so the ticket is not blocked.
  - Rejected:
    - Showing `X-Request-ID` in the 403 message. The existing `forbiddenCopy` pattern is used for consistency. The request id is not readily on `ApiError` and adds scope (R7). Follow-up if Ming wants it app-wide.

## Assumptions
- **A1 (Ming, spec conflict).** `docs/spec-v1.md` §5.5 does not mention export; only the owner note in the ticket (2026-11-30) puts it in scope. **Recommended default:** proceed, and add the one-line §5.5 entry in this PR so the spec matches. If Ming prefers to keep the spec untouched, drop that row; nothing else changes.
- **A2 (Ming, size).** The diff is likely around 650-700 lines, of which about 55% are tests, so it is above the ~400 guide. **Recommended default:** keep it as one ticket. The production code is about 290 lines in one cohesive feature, and splitting the client bypass from its only caller would ship dead code. The fallback split is in `## Split proposal`.
- **A3.** The fake-fetch test harness (`src/test-utils/api.ts`, ADR 0005) counts as "mocked at the network layer" for this repo. MSW is not introduced.
- **A4.** The UI language is English, matching the existing audit-log strings (ADR 0008).
- **A5 (follow-up, not this ticket).** org-admin-api: the export CSV has no UTF-8 BOM, so Excel may garble non-ASCII text. Propose an org-admin-api ticket to add a BOM or document it. The UI must not change the bytes.
- **A6 (follow-up, optional).** The audit entry `audit_log.exported` does not record the filters used. That is the API's concern (frontend consult, Risks).
- **A7 (hotspot).** `src/lib/permissions/registry.ts` is also edited by batch sibling PAN-043 (revoke invitation entry, per its frontend consult) and possibly PAN-039. Each adds one line in `ACTIONS`, so expect a trivial rebase. No ticket on the board is currently `IN_PROGRESS`, `REVIEW` or `DONE`.
- **A8.** `X-Export-Row-Count` is capped at 10,000 by the API (schema: "at most 10,000 rows"). The notice text uses that number.
- **A9.** If the user lacks `admin:audit:read`, the route guard already blocks `/audit-log`. The `<Can>` hide is defence in depth, and the API 403 is still handled.

## Blocking questions
None.

## Split proposal
None recommended (see A2). Fallback, only if Ming asks:
- **Slice 1:** `src/api/audit-export.ts`, the `client.ts` bypass and timeout, `toAuditExportParams` and their tests.
- **Slice 2:** the registry entry, the UI component, `save-blob.ts`, the table placement and the component tests.
