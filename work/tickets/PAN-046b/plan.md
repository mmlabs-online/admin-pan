Status: READY

# Plan — PAN-046b: Bug reports: mark done, reopen and resolution note (If-Match)

> Slice 2 of PAN-046. It adds the write side to the slice-1 detail sheet (`src/features/bug-reports/`). The design comes from the "Split proposal" in `work/tickets/PAN-046/plan.md`, refined by the five consults in this folder. Where this plan differs from the split proposal, the change is marked **(changed)** and the reason is under Specialist input.

## Spec summary
`docs/spec-v1.md` §5.8 (owner, 2026-11-30):
> - **Detail:** … handler, resolution note … Text from apps and users is untrusted: plain text only, links only after a scheme check (R6).
> - **Actions:** mark done, reopen, edit the staff-only resolution note; `If-Match` is sent and 412 handled.
> - **Access (owner, 2026-11-30):** super admin and the admins of each app. Super admin works today (`admin:*`). **Gap:** … Per-app access waits on org-admin-api (Q16).
> - **Privacy:** the reporter's email is PII; never in URLs, logs or error reports (R5).
> - **Not in v1:** delete, video, notifications, dashboard tile.
>
> API: … `GET/PATCH /api/v1/bug-reports/{id}` … (`admin:bug-reports:read` / `:write`; seeded but granted to no role …).

API contract, checked in the org-admin-api source:
- `PATCH /api/v1/bug-reports/{report_id}` has `x-permission: admin:bug-reports:write` and no `x-requires-super` (`src/api/openapi.json:18083`).
- Body `BugReportUpdate` (`schema.d.ts:2265`): "Absent field: unchanged. `resolution_note: null` clears the note; a blank note is 422." `status` is `BugReportStatus` = `"open" | "done"` (`schema.d.ts:2260`).
- Header `"If-Match"?: string[] | null` (`schema.d.ts:9798`). The 200 response has an `ETag` header (`openapi.json:18138`). The 412 is at `openapi.json:18210`.
- Server order (`staff_service.py:124-176`): 404, then the 412 check, then the no-op check (a no-op returns 200 with the current row and ETag). Done sets `handled_by = actor` and `handled_at = now()`. Reopen clears both and keeps the note (`:151-157`). Body validation (422) runs before the service.
- `parse_if_match` (`app/core/etag.py:67-91`): a blank header means **unconditional**, a lone `*` means **match any**, and a weak or malformed tag gives 412. The ETag is `version_etag(updated_at)` = `"<digits>"` (`:52-58`).
- Note rule (`text.py:21-37`): `strip()`, then 1–5000 Python characters (code points), then reject `[\x00-\x08\x0b\x0c\x0e-\x1f\x7f-\x9f\ud800-\udfff]`.

Ticket acceptance criteria are quoted in the table below. UI language is English (Q3, ADR 0008).

## Acceptance criteria → verification
| # | Criterion (ticket) | How the reviewer verifies it |
|---|---|---|
| 1 | "Done, reopen and note need `admin:bug-reports:write` (R4); without it the controls are disabled with a reason; a 403 is handled inline." | `registry.ts` has `bugReports.markDone`, `bugReports.reopen`, `bugReports.editNote` = `perm('admin:bug-reports:write', 'PATCH /api/v1/bug-reports/{report_id}')`; `registry.test.ts` passes (snapshot `x-permission` check). `bug-report-detail-sheet.test.tsx › read-only user: data shown, Mark done / Edit note / Clear note disabled, "Requires admin:bug-reports:write" visible and linked by aria-describedby, no PATCH sent`. `› unknown permission source + PATCH 403: controls start enabled, inline forbidden panel shows the required permission, no toast, status unchanged`. `bug-report-note.test.tsx › PATCH 403 keeps the draft and shows the inline forbidden panel`. |
| 2 | "Done and reopen ask for confirmation naming the report; not optimistic; `If-Match` is sent and a 412 keeps the typed note and offers a reload (R9). With no ETag no PATCH is sent (fail closed)." | `bug-report-status-dialog.test.tsx › title names "Mark bug report {shortId} as done?"; body has app key + date, no email/description`, `› Cancel sends no request`, `› status badge unchanged while the PATCH is held`, `› 412 shows the stale alert + Reload; Reload refetches, closes, the next confirm sends the new ETag`. `queries.test.ts › PATCH sends exactly one If-Match equal to the ETag, byte for byte`. `bug-report-note.test.tsx › 412 keeps the draft (toHaveValue), role=alert banner with Reload; after Reload the latest saved note shows beside the draft and Save sends the new ETag`. `etag.test.ts` (missing, `''`, `' '`, `*`, `W/"1"`, `""`, `"1", "2"` → null). `queries.test.ts › missing or invalid ETag → mutation rejects, seen is empty`. `bug-report-detail-sheet.test.tsx › GET without ETag: controls disabled with "Can't save safely. Reload the report.", no PATCH`. |
| 3 | "After a change the list and detail queries are invalidated and the result is announced (R10)." | `queries.test.ts › success: cancels the detail query, writes {report, etag} from the PATCH response, invalidates bugReportsKeys.all`. `bug-report-detail-sheet.test.tsx › success announces "Bug report {shortId} marked done." / "reopened." in the persistent role=status region; focus is back on the action button`. `bug-report-note.test.tsx › "Note saved." / "Note cleared." announced`. |
| 4 | "Note: edit and clear (`resolution_note: null`); 1–5000 characters, no control characters except newline, return and tab." | `note-schema.test.ts` (table-driven; see Tests). `bug-report-note.test.tsx › Save sends {resolution_note: "<trimmed>"} only`, `› Clear note asks for confirmation naming the report, then sends {resolution_note: null}`, `› Save disabled when unchanged; empty draft shows the field error, no request`. |
| 5 | "Tests: done, reopen, note edit and clear, 412, PATCH 404, 403, read-only user, missing ETag → no request." | All tests listed under `## Tests to write`. |
| R8 | Checks are green. | `pnpm typecheck && pnpm lint && pnpm format:check && pnpm test && pnpm build`. |

## Files to create / modify
| File | Change | Required because |
|---|---|---|
| `src/api/etag.ts` (new) | `parseStrongEtag(raw: string \| null): string \| null`. `unwrapWithEtag(result) → { data, etag }`, which reads `result.response.headers.get('ETag')` and returns `unwrap(result)` plus the parsed tag. `ifMatchHeader(etag: string \| null): { 'If-Match': [string] }`, which throws a local `ApiError({ kind: 'config', status: 0, code: 'precondition_missing', … })` when `parseStrongEtag(etag)` is null. | AC2, R2: only `src/api/` reads HTTP headers. It is one place that builds `If-Match`. **(changed)** A sibling file instead of growing `client.ts`, because PAN-044 will reuse it. |
| `src/api/etag.test.ts` (new) | Unit tests (see Tests). | R8 |
| `src/api/index.ts` | Export `parseStrongEtag`, `unwrapWithEtag`, `ifMatchHeader`. | R2 |
| `src/api/openapi-snapshot.test.ts` | New case: the GET and PATCH `/api/v1/bug-reports/{report_id}` 200 responses declare an `ETag` header. | Pins the contract this slice relies on. |
| `src/test-utils/api.ts` | `json(body, status = 200, headers: Record<string, string> = {})`. The extra headers are merged after `content-type`. This is additive; existing calls are unchanged. | Tests need ETag response headers. |
| `src/lib/permissions/registry.ts` | Add the three actions `bugReports.markDone`, `bugReports.reopen` and `bugReports.editNote`, each `perm('admin:bug-reports:write', 'PATCH /api/v1/bug-reports/{report_id}')`. | AC1, R4 |
| `src/features/bug-reports/api/queries.ts` | Add the type `BugReportDetail = { report: BugReportRead; etag: string \| null }`. The detail `queryFn` now returns it via `unwrapWithEtag`. Add `bugReportsKeys.update(id)` (mutation key) and `useUpdateBugReportMutation(id, api, options)`. | AC2, AC3 |
| `src/features/bug-reports/api/queries.test.ts` | Update the detail test to the new shape. Add the PATCH tests. | R8 |
| `src/features/bug-reports/data/note-schema.ts` (new) | zod `noteSchema` and `countChars` (code points). | AC4 |
| `src/features/bug-reports/data/note-schema.test.ts` (new) | Table-driven tests. | R8 |
| `src/features/bug-reports/data/errors.ts` (new) | `bugReportActionError(error, target: 'status' \| 'note')` maps an error to an alert view model with fixed copy. | AC1, AC2, R5 |
| `src/features/bug-reports/data/errors.test.ts` (new) | One case per kind. | R8 |
| `src/features/bug-reports/components/bug-report-actions.tsx` (new) | Action bar at the top of the body: the status badge, one Mark done / Reopen button (gated by `Can`), the missing-ETag reason + Reload, and the "editing" reason. Owns the status dialog's open state and its captured snapshot. | AC1, AC2 |
| `src/features/bug-reports/components/bug-report-status-dialog.tsx` (new) | `ConfirmDialog` for done and reopen, using the captured ETag. Shows the 412 alert with Reload. | AC2, R9 |
| `src/features/bug-reports/components/bug-report-status-dialog.test.tsx` (new) | Dialog tests. | R8 |
| `src/features/bug-reports/components/bug-report-note.tsx` (new) | `useNoteEditSession()` (state that lives in the sheet), `BugReportNote` (view and edit modes, Save, Cancel, Clear note, stale/412 banner, "Latest saved note") and `ClearNoteDialog`. | AC2, AC4 |
| `src/features/bug-reports/components/bug-report-note.test.tsx` (new) | Note tests. | R8 |
| `src/features/bug-reports/components/bug-report-detail-sheet.tsx` | Read `view.data.report` / `.etag`. Hold `useNoteEditSession()` and the persistent `role=status` announcer outside the body switch. Render `BugReportActions` above the `<dl>` and replace the read-only note section with `BugReportNote`. Block Escape and outside-click close while the note draft is dirty. Put `role='status'` on "Loading bug report…". | AC1–AC4, R10 |
| `src/features/bug-reports/components/bug-report-detail-sheet.test.tsx` | Replace slice-1 test `note is shown as text and no edit controls exist` with the read-only-user test. Add a `granted` option to `show`, and ETag headers to `withReport`. Add the integration tests below. | R8 |
| `docs/adr/0009-if-match-and-etag.md` (new) | The ADR (content in Approach §9). | Rule 7: a decision PAN-044, roles and entitlements will reuse. |

No other files change. Cross-feature import: `isUnknownOutcome` from `@/features/apps/data/errors`. That import pattern already exists in the repo, and the follow-up to lift it is in Assumptions.

## Tests to write
All UI tests run in Vitest browser mode on `fakeApi` / `json` / `apiError` / `testQueryClient` (network-layer mock, ADR 0005). Permission states use `WithPermissions`; "unknown" means no provider. A held PATCH is a handler that awaits a manually resolved promise. Every test that asserts "no request" checks that `seen` contains no `PATCH`.

| Test (file › name) | Covers |
|---|---|
| `src/api/etag.test.ts › parseStrongEtag accepts "123" and "a1b2" (opaque strong tags)` | AC2 |
| `src/api/etag.test.ts › parseStrongEtag rejects null, '', ' ', '*', '""', 'W/"1"', '"1", "2"', '"a b"', '123' (unquoted), '"é"' (non-ASCII), and a 70-character tag` | AC2 (fail closed) |
| `src/api/etag.test.ts › unwrapWithEtag returns data + parsed tag; weak or missing header → etag null; data still returned` | AC2 |
| `src/api/etag.test.ts › ifMatchHeader("\"7\"") → { 'If-Match': ['"7"'] }; null / '*' / weak → throws ApiError code precondition_missing` | AC2 |
| `src/api/openapi-snapshot.test.ts › bug report GET and PATCH 200 declare an ETag header` | contract |
| `data/note-schema.test.ts › accepts "a", "\tline\nline\r\n", 5000 ASCII chars, 5000 emoji (10000 UTF-16 units), "<img src=x onerror=alert(1)>", U+202E` | AC4 |
| `data/note-schema.test.ts › rejects "", "   \n ", 5001 code points, "\u0000", "\u001b", "\u007f", "\u0085", a lone "\uD800"; output is trimmed` | AC4 |
| `data/note-schema.test.ts › countChars("😀a") === 2` | AC4 |
| `data/errors.test.ts › 412 → stale; 404 → gone; 403 permission_denied → forbidden with copy; 422 on note → invalid with the note copy; network/timeout/5xx/invalid_response → unconfirmed; precondition_missing → missing_etag; other → fixed fallback copy; server message never in the output` | AC1, AC2, R5 |
| `api/queries.test.ts › detail queryFn returns { report, etag } from the GET's ETag header` | AC2 |
| `api/queries.test.ts › PATCH /api/v1/bug-reports/{id} sends exactly one If-Match equal to the ETag, byte for byte (seen[0].headers.get('if-match') === '"1733"')` | AC2 |
| `api/queries.test.ts › body is exactly {"status":"done"} / {"status":"open"} / {"resolution_note":"x"} / {"resolution_note":null}` | AC2, AC4 |
| `api/queries.test.ts › etag null, '*' or 'W/"1"' → mutation rejects with precondition_missing and seen is empty` | AC2 |
| `api/queries.test.ts › success: detail cache becomes { report, etag } from the PATCH response (new ETag), then bugReportsKeys.all is invalidated (list and detail refetch)` | AC3 |
| `api/queries.test.ts › success without an ETag in the PATCH response stores etag null (never the request's If-Match) and the detail refetches` | AC2 |
| `api/queries.test.ts › cache cleared mid-flight (clearOnAuthChange), then PATCH resolves → detail key stays undefined` | R3/R5 (cross-account) |
| `api/queries.test.ts › 404 → invalidates all; network error → invalidates all; 412 → no refetch (seen has no GET after the PATCH)` | AC2, AC3 |
| `api/queries.test.ts › a PATCH 403 still refreshes me/permissions with createQueryClient() although meta.handlesOwnErrors is set` | AC1 (ADR 0004 refresh) |
| `bug-report-status-dialog.test.tsx › open report: "Mark bug report {shortId} as done?"; body has app key and created date; email, display name and description markers absent` | AC2, R5 |
| `bug-report-status-dialog.test.tsx › done report: "Reopen bug report {shortId}?"; body says the handler is cleared and the note is kept` | AC2 |
| `bug-report-status-dialog.test.tsx › Cancel and Escape send no request` | AC2 |
| `bug-report-status-dialog.test.tsx › while the PATCH is held: dialog stays open, "Marking done…" status, second click sends nothing, Escape does not close, sheet badge still "Open"` | AC2 (not optimistic) |
| `bug-report-status-dialog.test.tsx › sends the ETag captured at open, even after the detail is refetched with a new ETag while the dialog is open` | AC2 (no silent rebase) |
| `bug-report-status-dialog.test.tsx › 412: role=alert "This report was changed by someone else…", focus on Reload; Reload refetches, closes, and the next confirm sends the new ETag` | AC2 |
| `bug-report-status-dialog.test.tsx › 404: "This bug report no longer exists." and the sheet shows its gone state` | AC5 (PATCH 404) |
| `bug-report-status-dialog.test.tsx › network failure: "We couldn't confirm the change…" and the detail is refetched` | R9 |
| `bug-report-note.test.tsx › Add note → labelled textarea (Resolution note), counter "0 / 5000" linked by aria-describedby; Save sends {resolution_note: trimmed}; "Note saved." announced; view mode shows the saved note from the response; focus on "Edit note"` | AC3, AC4 |
| `bug-report-note.test.tsx › Save disabled while the draft equals the saved note; whitespace-only draft → field error "Enter a note. To remove the note, use Clear note." with aria-invalid, no request` | AC4, R10 |
| `bug-report-note.test.tsx › 5001 emoji → field error, no request; 5000 emoji → request sent` | AC4 |
| `bug-report-note.test.tsx › Clear note: ConfirmDialog "Clear the resolution note of bug report {shortId}?"; Cancel sends nothing; confirm sends {resolution_note: null}; "Note cleared." announced; "No note" shown; focus on "Add note"` | AC4, R9 |
| `bug-report-note.test.tsx › 412 on Save: draft kept (toHaveValue), role=alert banner with Reload; Reload shows "Latest saved note" beside the draft; Save then sends the new ETag` | AC2 |
| `bug-report-note.test.tsx › stale before Save: the detail refetches with a new ETag and note while editing → banner appears at once, Save disabled, no request; draft kept` | AC2 (base ETag frozen) |
| `bug-report-note.test.tsx › base ETag is captured at "Edit note": the PATCH carries it, not a later one` | AC2 |
| `bug-report-note.test.tsx › 422: field error "The API rejected this note. Use 1–5000 characters without control characters.", draft kept, server details never rendered` | AC4, R5 |
| `bug-report-note.test.tsx › PATCH 403: inline ForbiddenPanel, draft kept, no toast` | AC1 |
| `bug-report-note.test.tsx › note text with "<b>x</b>" and U+202E renders as text, no <b> element; bidi stripped` | R6 |
| `bug-report-detail-sheet.test.tsx › read-only user (granted ['admin:bug-reports:read']): every field shown; Mark done, Edit note and Clear note disabled; "Requires admin:bug-reports:write" visible and in each control's aria-describedby; no textarea; no PATCH` | AC1 |
| `bug-report-detail-sheet.test.tsx › unknown permission source + PATCH 403: controls enabled first; inline panel shows required admin:bug-reports:write; status unchanged` | AC1 |
| `bug-report-detail-sheet.test.tsx › GET without ETag (and with W/"1"): all write controls disabled; "Can't save safely. Reload the report." visible and linked; Reload refetches; after a GET with an ETag the controls are enabled; no PATCH ever sent` | AC2 (fail closed) |
| `bug-report-detail-sheet.test.tsx › mark done end to end: confirm → status Done, handler from the response, "Bug report {shortId} marked done." in role=status, focus on the same action button now labelled "Reopen"` | AC2, AC3, R10 |
| `bug-report-detail-sheet.test.tsx › reopen end to end: status Open, "Not handled", note kept, "…reopened." announced` | AC2, AC3 |
| `bug-report-detail-sheet.test.tsx › done, then save note: the second If-Match equals the first PATCH response's ETag` | AC2 |
| `bug-report-detail-sheet.test.tsx › no-op 200 (same status) is announced like a change` | AC3 |
| `bug-report-detail-sheet.test.tsx › while the note is being edited, Mark done is disabled with "Save or cancel the note first."` | AC2 |
| `bug-report-detail-sheet.test.tsx › dirty draft: Escape does not close the sheet; the Close button does` | R9 (draft safety) |
| `bug-report-detail-sheet.test.tsx › a failed background refetch then a successful retry keeps the draft` | AC2 (412 keeps note) |
| `bug-report-detail-sheet.test.tsx › PII: after success, 412, 403 and 404 on each action, the email, display name, description and note markers are absent from role=status, role=alert, dialog titles, toasts and document.title` | R5 |
| `bug-report-detail-sheet.test.tsx › loading text is a role=status region` | R10 |

## Approach
1. **ETag helper (`src/api/etag.ts`, R2, AC2).**
   - `STRONG_ETAG = /^"[\x21\x23-\x2B\x2D-\x7E]{1,64}"$/`. This accepts one opaque strong tag in printable ASCII, with no `"` and no `,` inside and a length of 1–64. It covers the version tag `"<digits>"` and the hash tag (32 hex) that other org-admin-api resources use. Anything else returns `null`: absent, empty, whitespace, `*`, `""`, `W/…`, lists, non-ASCII, or too long.
   - `ifMatchHeader(etag)` is the **only** builder of the header. It returns `{ 'If-Match': [etag] }` (the typed array shape) or throws `precondition_missing`. Feature code never writes the header literal.
   - Never pass `null`, `[]` or `''`. openapi-fetch drops or empties those (appsec finding 2), which the server treats as unconditional.
   - `unwrapWithEtag` reads `response.headers.get('ETag')` on ok responses only. The 412's ETag is never read, and `ApiError` stays header-free.
2. **Detail query (`queries.ts`).** `queryFn` returns `{ report, etag } satisfies BugReportDetail`. The key, `staleTime: 0` and `gcTime` are unchanged. Nothing keeps the ETag outside the query cache (no module variable, zustand or storage), so `clearOnAuthChange` drops it with the report.
3. **Mutation hook `useUpdateBugReportMutation(id, api = getApi(), options?: MutationSuccessOptions<BugReportDetail, Vars>)`.**
   - `Vars = { etag: string | null; body: { status: BugReportStatus } | { resolution_note: string | null } }`, with the body checked by `satisfies components['schemas']['BugReportUpdate']`. The type allows status *or* note, never both, and never `status: null`.
   - `mutationKey: bugReportsKeys.update(id)`, `retry: false`, `meta: { handlesOwnErrors: true }`, no `onMutate`. It is never optimistic (R9).
   - `mutationFn`: `const header = ifMatchHeader(etag)` (throws before any network call), then `api.PATCH('/api/v1/bug-reports/{report_id}', { params: { path: { report_id: id }, header }, body })`, then `unwrapWithEtag`, and returns `{ report, etag }`.
   - `onSuccess`, in order:
     1. `await qc.cancelQueries({ queryKey: detail(id) })`.
     2. If `qc.getQueryData(detail(id)) !== undefined`, `setQueryData(detail(id), data)`. The PATCH's new ETag, or `null` (fail closed until the refetch), is stored. The request's `If-Match` is never reused.
     3. `void qc.invalidateQueries({ queryKey: bugReportsKeys.all })`. That covers the list and the detail (AC3).
     4. `options?.onSuccess?.(data, vars)`, for the announcement and editor exit. It runs while the mutation is still pending, so the editor's stale check never fires on our own write.
   - `onError`:
     - 404 → invalidate `all`. The sheet's existing gone branch then shows.
     - `isUnknownOutcome` → invalidate `all`.
     - 412, 403, 422 and `precondition_missing` → no refetch.
   - In-flight guard: `useIsMutating({ mutationKey: bugReportsKeys.update(id) }) > 0` disables every write control in the sheet, so there is one outstanding write per report. Each dialog also has an `inFlight` ref, as in `app-status-dialog.tsx`.
4. **Error mapping (`data/errors.ts`).** Fixed copy only. `error.message` and `details` are never rendered (R5: a 422 `details[].input` can echo the note).
   - `stale` (412): "This report was changed by someone else. Reload to see the latest, then try again."
   - `gone` (404): "This bug report no longer exists."
   - `forbidden` (`isForbidden`): `forbiddenCopy(error)`.
   - `invalid` (422): note → "The API rejected this note. Use 1–5000 characters without control characters."; status → "The API rejected this change."
   - `unconfirmed`: "We couldn't confirm the change. The report was reloaded; check it before trying again."
   - `missing_etag`: "Can't save safely. Reload the report."
   - Fallback: "Couldn't save the change. Try again."
5. **Registry and gating (R4, AC1).**
   - Add the three action ids. Each control is wrapped in `<Can action=… disable>`. The status button uses one `Can` whose `action` is `markDone` or `reopen` by status. Edit note and Clear note share one `Can action='bugReports.editNote'`, so there is one reason line per section.
   - `disabled = permDisabled || !etag || isMutating || (status button && session.editing)`.
   - `aria-describedby` joins every applicable visible reason id: the `Can` id; the missing-ETag text "Can't save safely. Reload the report." (shown once in the action bar, with a Reload button that calls `q.refetch()`); and for the status button while editing, "Save or cancel the note first."
   - No reason is tooltip-only (R10). Read-only users see the note as a `<p>` and never get a disabled textarea.
   - Dialog and draft state live outside the `Can` render prop, so a permission flip after a 403 does not drop them.
6. **Action bar and status dialog (`bug-report-actions.tsx`, `bug-report-status-dialog.tsx`, R9).**
   - The bar is the first child of the body, above the `<dl>`: status badge on the left, **one** button on the right. The label is "Mark done" when `open` and "Reopen" when `done`. It is the same element in the same position, so React keeps the DOM node and Radix returns focus to it after the dialog closes. The Status row in the `<dl>` stays.
   - On click, capture `{ etag, status, id, app_key, created_at }` into state, then open the dialog. The dialog uses only this snapshot, so a background refetch cannot change the title, target status or ETag mid-dialog (frontend finding 5, appsec finding 4).
   - Mark done dialog:
     - Title: "Mark bug report {shortId} as done?"
     - Body: "{app_key}, reported {formatDateTime(created_at)}. The status changes to done and you are recorded as the handler. To add a resolution note, save it separately."
     - Confirm "Mark done", pending "Marking done…", not destructive.
   - Reopen dialog:
     - Title: "Reopen bug report {shortId}?"
     - Body: "{app_key}, reported {date}. The status returns to open. The handler is cleared and the note is kept."
     - Confirm "Reopen", pending "Reopening…".
   - Neither dialog ever shows an email, display name, description or note. `app_key` goes through `toPlainLabel`.
   - Body: `{ status: 'done' }` / `{ status: 'open' }`.
   - Success: the hook-level `onSuccess` announces "Bug report {shortId} marked done." / "Bug report {shortId} reopened.". The mutate-level `onSuccess` closes the dialog.
   - Errors go in the `ConfirmDialog` `error` slot, inside a `role='alert'` block:
     - forbidden → `ForbiddenPanel variant='inline'`
     - stale → copy + **Reload** button. Focus moves to Reload when the stale error appears. Reload does `await q.refetch()`, then `mutation.reset()`, closes the dialog and announces "Bug report {shortId} reloaded.". If the refetch fails, the sheet's error branch takes over.
     - gone, unconfirmed and the others → copy.
   - Closing is blocked while pending (existing `ConfirmDialog` behaviour plus the `handleOpenChange` guard).
7. **Note editor (`bug-report-note.tsx`, AC4).**
   - **Session state lives in the sheet.** `useNoteEditSession()` is called in `BugReportDetailSheet` and holds:
     - `editing`, `baseEtag`, `baseNote`, `banner: null | 'stale' | 'conflict' | alert`
     - the react-hook-form instance (`zodResolver(noteSchema)`, `defaultValues` set at start, never the `values` prop)

     The sheet replaces the body with error, forbidden or loading on a failed background refetch (`queryView` checks errors first). Holding the draft above that switch means the draft survives the swap.
   - **View mode:**
     - Heading "Resolution note (staff only)".
     - The note as `toPlainText` in `<p dir='auto' class='whitespace-pre-wrap break-words'>`, or "No note".
     - Buttons "Edit note" (label "Add note" when there is no note; one stable element) and "Clear note" (only when a note exists).
   - **Start editing** captures `baseEtag = live etag` and `baseNote = report.resolution_note`, and resets the form to `baseNote ?? ''`. Focus moves to the textarea.
   - **Edit mode:**
     - `<Textarea>` with the visible label "Resolution note", `dir='auto'` and no `maxLength`.
     - Helper "Staff only. Not shown to the reporter." and the counter "{countChars(value.trim())} / 5000", both linked by `aria-describedby` (the counter is not live).
     - Field error linked with `aria-invalid`.
     - Buttons "Save note" and "Cancel". Cancel discards and returns focus to "Edit note".
   - **Save:**
     - Disabled when `value.trim() === (baseNote ?? '')`, while a write is in flight, or while `banner` is stale or conflict.
     - On submit, zod validates and sends `{ resolution_note: parsed }` (trimmed) with `etag: baseEtag`.
     - Success (hook options): exit edit mode, `reset` from the **response** note, announce "Note saved.", focus "Edit note".
   - **Stale detection:**
     - While editing and not mutating, if the live query ETag differs from `baseEtag`, set `banner = 'stale'`.
     - The `role=alert` copy is "This report changed since you started editing. Your draft is kept. Reload to see the latest saved note, then save again."
     - Nothing is sent and there is no silent rebase.
   - **412** (`conflict`) uses the same banner with the stale copy from §4.
   - **Reload** (both cases):
     - `await q.refetch()`.
     - Set `baseEtag` and `baseNote` from the fresh data and clear the banner. The draft stays untouched.
     - Show a "Latest saved note" block (plain text, or "No note") under the draft while the draft differs from it.
     - Focus the textarea.
   - **403, 422, unconfirmed and fallback:** the banner or field error from §4. The draft is always kept and `reset` is never called on failure.
   - **Clear note:**
     - `ClearNoteDialog` (`ConfirmDialog`, `destructive`). It captures the ETag at open.
     - Title: "Clear the resolution note of bug report {shortId}?"
     - Body: "{app_key}, reported {date}. The note is removed for all staff. Status and handler do not change."
     - Confirm "Clear note", pending "Clearing…".
     - Sends `{ resolution_note: null }`. It is never triggered by a blank draft.
     - Success announces "Note cleared." and focus returns to the (now "Add note") button.
     - Error handling is the same as the status dialog.
   - The draft is never put in the URL, storage, zustand, logs or announcements (R3/R5).
8. **Sheet changes (`bug-report-detail-sheet.tsx`, R10).**
   - `report = view.data.report`, `etag = view.data.etag`.
   - Add one always-mounted `<p role='status' aria-live='polite'>` with visible small text at the top of the sheet body, outside the body switch. It carries the success and reload messages, and is cleared when the next action starts.
   - **No sonner toast.** The sheet is modal, Radix sets `aria-hidden` on content outside it (the Toaster included), and a second channel would double-announce. Errors use `role=alert` only.
   - `SheetContent onEscapeKeyDown` / `onInteractOutside`: `preventDefault()` while `session.editing && form.formState.isDirty`. The Close (X) button still closes and discards.
   - The loading paragraph gets `role='status'`. This is the a11y finding from slice 1 and a one-line change in a file this ticket already rewrites.
9. **ADR `docs/adr/0009-if-match-and-etag.md`** (Status: Accepted, 2026-12-02, PAN-046b). It records:
   - Server facts: the ETag is from `updated_at`; blank `If-Match` means unconditional and `*` means match any; weak or malformed tags give 412; 404 beats 412; a no-op is a 200.
   - Client rules:
     1. Only `src/api/etag.ts` parses ETags and builds `If-Match`.
     2. Strong single tag only, else `null`, and the controls are disabled ("Can't save safely"). `*`, empty and weak values are never sent, and the header is never omitted on a versioned write.
     3. The base ETag is captured when the user commits to an action (dialog open, edit start). The live cache value is never read at submit, and the client never silently rebases.
     4. 412 means keep the user's input and Reload (re-GET). The 412's ETag is never read and nothing auto-merges or retries.
     5. A 200 stores the response's ETag only; without one, store `null` and refetch.
     6. `setQueryData` only when the key still exists (auth-change guard).
     7. `retry: false`.
   - Ops note: Cloudflare can weaken strong ETags on compressed responses; the UI then fails closed (see Assumptions).

   PAN-044 and the roles and entitlements writes reuse this ADR.
10. Run `pnpm format` and all R8 checks.

Rules:
- **R1:** org-admin-api only; no UI workaround for the server's lenient blank/`*` handling. A follow-up is proposed.
- **R2:** headers are read and built only in `src/api/`, with generated types.
- **R4:** registry, `Can` and inline 403.
- **R5:** short id, app key and date only in titles and announcements.
- **R6:** the note is shown via `toPlainText`.
- **R7:** status and note only; no delete or notifications (R11).
- **R8:** the tests above.
- **R9:** confirmations naming the report, not optimistic, the API error shown, invalidation after success.
- **R10:** labelled textarea, linked errors and reasons, persistent status region, focus return.

## Specialist input used
- **api-platform-engineer.**
  - Adopted: the contract findings (no-op 200, 404 before 412, header array type, PATCH 200 ETag is the new version), `[...s].length`, mirror `_DESCRIPTION_CONTROL`, separate status and note PATCHes, body = only the changed field, `retry: false`, unknown outcome → invalidate, the one-write-at-a-time guard, the snapshot test for the ETag response header, and the ADR content.
  - Changed: its `/^"\d{1,18}"$/` is replaced by a generic strong-tag pattern. Pinning the server's exact shape would break PAN-044 on hash-style tags; empty, `*`, weak, lists and whitespace are still rejected, which is what the appsec risk needs.
  - Its Q1 is answered: the open value is `'open'` (`schema.d.ts:2260`), used through the generated type. Q2 (note on open reports) is decided: allowed, because the API and spec treat the note as independent of status. Q3 (a separate message for a 412 after our own timeout): no extra state; the unconfirmed path already refetches, and a later 412 shows the reload copy.
- **frontend-developer.**
  - Adopted: `unwrapWithEtag`, the `{ report, etag }` query shape, the hook shape, a local error mapper with fixed copy, `<Can disable>`, a read-only `<p>` instead of a disabled textarea, the captured ETag per dialog and per edit, `defaultValues` rather than `values`, "Latest saved note", one stable action button, the hook-level announcement, the `json()` headers extension (its Q4: yes, additive), `cancelQueries` before `setQueryData`, and the test list.
  - **Corrected:** its combined control regex has `\uD800-\uDFFF` without the `u` flag, which would reject every emoji (surrogate pairs). The plan uses a separate `/[\uD800-\uDFFF]/u` for lone surrogates.
  - **Changed:** a PATCH 200 without an ETag stores `etag: null` (appsec) rather than skipping `setQueryData`. Skipping would keep the old ETag usable, which is a guaranteed 412 at best.
  - Its Q1–Q3 are decided below.
- **ux-architect.**
  - Adopted: the action bar above the `<dl>` with one button, visible reason text, missing-ETag text distinct from read-only text, the editor inside the note section with Edit/Clear, the helper text and the code-point counter, the dialog copy (the handler copy is confirmed by `staff_service.py:152-154`: done sets the caller as handler), the 412 banner with "Latest saved note", focus rules, the persistent status region, and the loading `role=status` fix.
  - Its Q4 (same status) is answered: a 200 no-op, announced as success.
  - Not adopted: the 412 Reload "close without a retry prompt if the reloaded status already equals the target". Reload always closes the dialog, and the flipped button label shows the state.
- **appsec-engineer.**
  - Adopted: the strict strong-tag check (empty, `' '`, `*`, weak and lists → null), one header builder that throws before the network, the frozen base ETag, no auto-retry, a PATCH 200 without an ETag → null + refetch, the exact-body tests, the zod rules (code points, `\x85` rejected, lone surrogates, bidi accepted and stripped on display), fixed error copy with no `details` rendered, and the PII marker test.
  - Its Q1 (exact or generic tag): generic strong, recorded in ADR 0009. Q2 (banner or silent freeze on a background change): banner at once and Save disabled. Q3: proposed as an org-admin-api follow-up (Assumptions).
  - Changed: the fallback copy is fixed text, not `error.message.slice(0,200)`. That is stricter and matches `forbidden.ts`.
- **identity-access-engineer.**
  - Adopted: the three registry ids with `perm()`, write controls only in the sheet (list rows have no ETag), combined `aria-describedby` reasons, state outside the `Can` render prop, the `unknown` + 403 test, the refresher test, the ETag only in the query cache, the `getQueryData !== undefined` guard before `setQueryData` plus the mid-flight clear test, and `cancelQueries`. It is done in `onSuccess` rather than `onMutate`, because a focus refetch can start during the PATCH.
  - Its Q1 (Cloudflare): not blocking, see Assumptions. Q2: the note is allowed on open reports. Q3: one reason line per section by grouping Edit and Clear under one `Can`; no change to `Can`.
- **Decisions on the open points the orchestrator listed:**
  - **Clear-note confirmation: yes.** It is a destructive data removal under R9 ("Destructive … actions … need an explicit confirmation naming the target"). Saving a note is not confirmed.
  - **Toast vs status region: status region only.** It is persistent, visible and inside the modal sheet. There is no toast, because Radix hides outside content from assistive tech while the sheet is modal and a toast would double-announce.
  - **Discard-on-close:** no discard prompt. While a draft is dirty, Escape and outside-click do not close the sheet (they were the accidental-loss paths); the explicit Close button discards. A prompt is a follow-up.
  - **Cloudflare weakening:** fail closed (Assumptions).

## Assumptions
- **Size.** This is one PR, per the orchestrator: about 650 production lines plus tests. The ticket is already the second slice, and splitting the note from the status actions would ship If-Match twice.
- **Cloudflare / real-browser check (manual, before release).** Against the deployed API, confirm in the browser that `GET /api/v1/bug-reports/{id}` exposes a **strong** `ETag` (CORS exposes it: `cors.py:45-48`). If Cloudflare weakens it (`W/"…"`), the UI correctly shows "Can't save safely" and no write works. **Follow-up (mmlabs-online/deployment or org-admin-api):** enable "Respect Strong ETags" on the zone, or send `Cache-Control: no-transform` on versioned resources. `fakeApi` cannot test this; the implementer records it as a manual step in impl-log.
- The note may be edited on open and done reports. The API allows both, and §5.8 lists the note as its own action.
- Mark done does not include a note field. The status and note PATCHes stay separate, so a note 422 never blocks a status change.
- Client validation is a convenience; the API is the authority. JS `trim()` and Python `strip()` differ on rare characters (e.g. U+FEFF, U+001C–U+001F). A mismatch surfaces as the fixed 422 copy.
- After a 403, the permission refresher may flip the trigger to disabled while the dialog is open. Radix then cannot return focus to the disabled button. This is an accepted minor limitation; the dialog stays open showing the 403 until the user cancels.
- **Follow-up (admin-pan):** a discard-draft confirmation when the sheet is closed with a dirty note.
- **Follow-up (admin-pan):** lift `isUnknownOutcome` from `features/apps/data/errors.ts` to `src/lib/` (it is used by four features).
- **Follow-up (org-admin-api, low):** treat a present-but-blank `If-Match` as 412 or 428 instead of unconditional (`etag.py:74-75`). Also list `ETag` in the 412 OpenAPI headers (already recorded in PAN-046).
- Out of scope, API-owned: per-app write access (Q16). No copy implies per-app grants.

## Blocking questions
None.

## Split proposal
None. This ticket is already slice 2 of PAN-046 (see `work/tickets/PAN-046/plan.md`).

## Screens
| Route | Permission | States (loading / empty / error / 403 / happy) | User actions → mutation | Invalidates |
|---|---|---|---|---|
| `/bug-reports?report=<uuid>` (detail sheet, slice 1) | Read: `admin:bug-reports:read` (`bugReports.view`). Writes: `admin:bug-reports:write` (`bugReports.markDone`, `bugReports.reopen`, `bugReports.editNote`). | Slice-1 states unchanged (the loading state is now `role=status`). New write states: **read-only** (controls disabled + "Requires admin:bug-reports:write"); **no ETag** (controls disabled + "Can't save safely. Reload the report." + Reload); **pending** (all write controls disabled, dialog pending text); **editing** (status button disabled + "Save or cancel the note first."); **stale/412** (role=alert + Reload, draft kept, "Latest saved note"); **403** (inline `ForbiddenPanel`); **404** (gone branch); **unconfirmed** (copy + refetch); **happy** (status region message, focus returned). | Mark done → confirm "Mark bug report {shortId} as done?" → `PATCH {status:'done'}` + `If-Match`. Reopen → confirm "Reopen bug report {shortId}?" → `PATCH {status:'open'}`. Save note → `PATCH {resolution_note: trimmed}` (no confirm). Clear note → confirm "Clear the resolution note of bug report {shortId}?" (destructive) → `PATCH {resolution_note: null}`. Reload → `GET` detail. | Success: `setQueryData(detail)` from the response, then `bugReportsKeys.all` (list + detail). 404 / unknown outcome: `bugReportsKeys.all`. 412: none (the user reloads). |

## API calls used
| Method | Path | Params / body | Response type (generated schema) | Error codes handled | org-admin-api ticket |
|---|---|---|---|---|---|
| GET | `/api/v1/bug-reports/{report_id}` | path `report_id` (uuid). The `ETag` response header is now read via `unwrapWithEtag`. | `components['schemas']['BugReportRead']` + `ETag` header → `BugReportDetail` | As in slice 1 (401, 403 inline, 404 gone, 5xx/network retry). A missing or weak ETag → write controls fail closed. | ADM-029 (merged) |
| PATCH | `/api/v1/bug-reports/{report_id}` | path `report_id`. Header `If-Match: [<strong etag>]` (exactly one, from `ifMatchHeader`; no request without it). Body `BugReportUpdate` with exactly one of `{status: 'done' \| 'open'}`, `{resolution_note: string}` (trimmed, 1–5000 code points) or `{resolution_note: null}`. | `components['schemas']['BugReportRead']` + `ETag` header (new version) | 401 (client → auth gate). 403 `permission_denied` (inline panel, me/permissions refresh). 404 `not_found` (gone + invalidate all). 412 `precondition_failed` (stale alert + Reload, draft kept). 422 `validation_error` (fixed note copy). 5xx / network / timeout / invalid_response (unconfirmed + invalidate all). | ADM-029 (merged) |
| GET | `/api/v1/bug-reports` | Unchanged from slice 1; refetched by invalidation. | `Page_BugReportListItem_` | As in slice 1. | ADM-029 |
