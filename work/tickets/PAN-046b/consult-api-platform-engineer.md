## PAN-046b consult (api-platform-engineer): PATCH /bug-reports/{id}, ETag / If-Match / 412

I checked the contract in org-admin-api (router.py, staff_service.py, triage.py, text.py, schemas.py, etag.py, cors.py) and admin-pan's src/api/client.ts, errors.ts and schema.d.ts. I did not run anything. node_modules is not installed in this sandbox, so I could not read the openapi-fetch source (see Risks).

### Findings

**Contract**
1. `PATCH /api/v1/bug-reports/{report_id}` needs `admin:bug-reports:write`.
   - Body `BugReportUpdate` has `extra="forbid"`: unknown keys give 422.
   - At least one field is required, and `status` must not be null.
   - `status` is `done` or the open value. Reopen clears `handled_by` and `handled_at` and keeps the note.
   - `resolution_note` is absent (unchanged), `null` (clear) or a string.
2. The note rule is `_clean_text`. It strips outer whitespace first, then requires 1–5000 characters. That is the length after trimming, so a whitespace-only note is 422.
   - The control-character regex allows `\n`, `\r` and `\t`, and rejects C0, C1, DEL and lone surrogates.
   - The client check must mirror this. Trim first, then check length and `/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f-\x9f\ud800-\udfff]/`.
   - Python counts code points. JS `.length` counts UTF-16 units, so an emoji-heavy note near 5000 differs. Count with `[...s].length`, or let the API win and show its 422.
3. Order of checks on the server:
   - Permission 403.
   - 422 body validation. This runs before the service, so a bad note gives 422 even when the ETag is stale.
   - 404, then the 412 check, then the no-op check.
   - A 404 therefore beats a 412.
   - A request that changes nothing returns 200 with the current row and its current ETag, and writes nothing. A same-status or same-note PATCH is harmless.
4. `If-Match` is optional on the server. When it is absent the update is unconditional. Fail-closed is therefore purely a client rule. Do not rely on the API to reject a missing header.
5. ETag format is `"<epoch-microseconds>"`, a strong tag derived from `updated_at`.
   - The server accepts a comma-separated list of strong tags, or a lone `*`. Weak tags (`W/`) and malformed values give 412.
   - `*` is accepted. Never send it.
   - The ETag is set on GET and on PATCH 200, including the no-op 200.
   - The PATCH 200 ETag is the new version.
6. On 412, `PreconditionFailedError` carries the current ETag in a response header, but the OpenAPI 412 entry does not list it. A follow-up for org-admin-api is already recorded in plan.md.
   - The 412 uses the standard envelope, code `precondition_failed`.
   - Reading the 412's ETag is not needed, because the design reloads via GET.
7. CORS is fine. The admin policy allows `If-Match` and exposes `ETag`, so `response.headers.get('ETag')` works cross-origin (cors.py:45-48).
8. Generated types in `src/api/schema.d.ts`:
   - The header param is `"If-Match"?: string[] | null` (line ~9798). It is an array, not a string.
   - The 200 response has `headers: { ETag?: string }`, so the header is typed but optional. A null ETag from a missing header is a real case.

**Client**
9. `createApiClient` throws ApiError from `middleware.onResponse` on every non-ok response. `ApiError` holds no headers by design. For `onResponse` on ok responses it returns `undefined`, so the original `Response` reaches the caller.
   - `unwrap()` takes `{ data, response }` and has `response.headers`.
   - A new `unwrapWithEtag` can read the header there without touching the middleware.
   - The 412 path never reaches `unwrap`, so there is no ETag from a 412 unless `errorFromResponse` is changed. Don't change it (R2 and the ApiError "no headers" rule).
10. The client sends `credentials: 'omit'`, `cache: 'no-store'` and `redirect: 'error'`, and builds a new `Request` in `timedFetch`. Custom request headers survive `new Request(req, …)`. A PATCH has a 30 s timeout.
11. The detail query (`queries.ts:73-87`) uses `unwrap` and discards the ETag. The query key is `bugReportsKeys.detail(id)` with `staleTime: 0`. Slice 2 changes its return shape.
    - Every consumer of that data must change in the same PR: the detail sheet and its tests.
    - Prefer returning `{ report, etag }` from the queryFn over `select`, so the pair is always consistent.

### Recommendations

(AC numbers refer to the ticket's acceptance-criteria list in order: 1 permission, 2 confirm/If-Match/412, 3 invalidate/announce, 4 note, 5 tests.)

1. **`unwrapWithEtag` in `src/api/client.ts` (AC2).**
   - Return `{ data, etag: string | null }`.
   - Validate the shape with `/^"\d{1,18}"$/`. The server's own regex is `"[0-9]{1,18}"`.
   - Anything else (missing, `W/…`, empty) gives `null`. This stops a proxy-rewritten weak tag from being echoed back as a guaranteed 412.
   - Add unit tests in `client.test.ts`: present, absent, weak, junk.
2. **Header value (AC2).**
   - Send `params: { header: { 'If-Match': [etag] } }`. This is the typed shape and needs no cast.
   - Never pass `null` or `undefined`. In openapi-fetch a null or undefined header value deletes the header, which would silently turn the request into an unconditional write.
   - Guard in the mutation function: `if (!etag) throw` a local fail-closed error before `api.PATCH` is called, so no request is made.
   - Assert in a test the actual outgoing `Request.headers.get('if-match')` equals the quoted etag exactly, one value, with no duplicate or comma-joined header.
3. **Request body (AC4).** Send only the changed field.
   - Done: `{ status: 'done' }`. Reopen: `{ status: 'open' }`. Take the open value from the enum in `schema.d.ts`.
   - Note: `{ resolution_note: string }` or `{ resolution_note: null }`.
   - Do not send both status and note in one call unless the UI really combines them. Then a note 422 would block a status change.
   - Send the trimmed note, because the server trims anyway. Make the UI disable Save for an empty or whitespace-only string. Clearing is a separate explicit "Remove note" action that sends `null`.
4. **Mutation hook (AC2, AC3).**
   - Vars are `{ id, etag, body }`, with `retry: false`.
   - 200: `setQueryData(detail, { report, etag })` from the response, which uses the NEW ETag from the PATCH response. Then invalidate `bugReportsKeys.all`.
   - Do not call `unwrapWithEtag` on a null ETag from a 200 and keep the old one. If the PATCH 200 has no ETag, drop the cached etag and refetch the detail. The next write is then fail-closed until the GET completes.
   - 412: no auto-refetch. Keep the draft. Offer a "Reload" button that refetches the detail. After the reload the user re-checks the draft against fresh data and resubmits.
   - 404: invalidate all and show "gone". 403: inline error, no retry. 422: show the field error.
   - Network error, timeout, or an abort after the request was sent: outcome unknown. Invalidate the detail and say "may have been applied; reload".
5. **Concurrency in the UI (AC2).**
   - Disable all three controls while a PATCH is in flight, so there is only one outstanding write per report.
   - After a 200, the next write must use the ETag from that response.
   - Do not let a background refetch replace `{ report, etag }` while the note draft is dirty if that changes the draft's base silently. At minimum show "Changed by someone else" and keep the draft text.
6. **Idempotent retries.** PATCH here is conditional, so a retry after a lost response gets 412 if the first one applied. Treat a 412 after a timeout as "possibly my own change": the reload shows the real state. Do not retry automatically.
7. **Tests (AC5).**
   - Header sent and exact value.
   - Body contains only the changed field.
   - Missing ETag gives zero requests. Assert the mock was never called.
   - 412 keeps the note text and shows Reload. Reload refetches and enables the controls.
   - 404, 403 (including permission source `unknown`, with the API 403 handled inline), 422 note.
   - Read-only user: disabled with a reason.
   - No-op 200: the UI still announces a result and updates the ETag.
8. **ADR 0009 (planned).** Record these decisions:
   - The ETag is parsed in `src/api/` only.
   - Fail-closed on a missing ETag.
   - The `*` header is never sent.
   - 412 means reload, never auto-merge.
   - No ETag from the 412 body or header.
   - The server treats a missing `If-Match` as unconditional, so the guard is client-side.
9. **Types.** Take the status type, the update body type and the header type from `schema.d.ts` (R2). Add an openapi snapshot test for the 200 `ETag` response header on both GET and PATCH. The existing test only pins that `If-Match` is optional (`openapi-snapshot.test.ts:55`).

### Risks

- **openapi-fetch header serialization is not verified.** `node_modules` is absent here, so I could not read the installed version. From memory its header merge appends each array item with `Headers.append` and deletes the header on a null or undefined value. The arrays-appended behavior is what makes `[etag]` work, and the null-deletes behavior is the silent-unconditional-write risk in Recommendation 2. The implementer must confirm both with a test against the real installed version before relying on them. Fallback: set the header in a per-call middleware or pass `headers: { 'If-Match': etag }` (the init `headers` field merges with the typed `params.header`).
- **The 412 response's ETag is dropped** (ApiError has no headers). That is fine for the reload design, but it means the UI cannot compare versions without a GET.
- **ETag is only the row version.** It is derived from `updated_at`. The note and the status share one version, so a status change by someone else makes a note save 412 and loses nothing but a reload. This is acceptable. State it to the user as "changed by someone else".
- **`updated_at` monotonicity.** `app/db/base.py:21` bumps by at least 1 µs, so two quick writes cannot share an ETag. Good for correctness. No client action.
- **Retention job.** `retention.py:128` leaves `updated_at` alone, so retention cleanup never invalidates ETags. No action.
- **Changing the detail `queryFn` return shape** breaks slice 1 consumers and tests if any are missed. Grep for `bugReportQueryOptions` and `useQuery(bugReportQueryOptions` when implementing.
- **`.length` vs code points** for the 5000 limit, described in Finding 2. The API is the final authority, so show its 422 message when the client check passes but the API rejects.
- **Control-character regex.** Make sure the client mirrors `_DESCRIPTION_CONTROL` and not the stricter `_CONTROL`. Otherwise newlines in notes are wrongly rejected.

### Open questions

1. What is the exact open value in the status enum? I did not confirm it in `schema.d.ts`. The implementer should take it from the generated type rather than a literal.
2. Should a note edit be allowed while the report is open, or only after it is marked done? The API allows both and keeps the note on reopen. The ticket text suggests a staff-only note that is independent of status. Confirm with the owner whether the UI should combine "mark done" with an optional note in one dialog. If it does, it needs one PATCH with both fields, which brings back the problem that a note 422 blocks the status change. I recommend keeping them as separate calls.
3. Should a 412 after the user's own timed-out request get its own message ("may already have been applied")? This is optional UX. Only decide it if the planner wants the extra state.
4. Org-admin-api follow-up (low, already in plan.md): list the `ETag` header in the 412 response's OpenAPI entry, so a future client could use it to skip the reload GET.
