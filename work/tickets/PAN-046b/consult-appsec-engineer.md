## Consult: appsec-engineer, PAN-046b (mark done, reopen, resolution note, If-Match)

I read the PAN-046b ticket and the "Split proposal" in `work/tickets/PAN-046/plan.md`, plus my earlier `consult-appsec-engineer.md` and `security-review.md` for PAN-046. In admin-pan I checked `src/api/client.ts`, `src/api/errors.ts`, `src/lib/handle-server-error.ts`, `src/lib/query-client.ts`, `src/features/bug-reports/api/queries.ts`, the PATCH operation in `src/api/schema.d.ts`, and the installed `openapi-fetch` `mergeHeaders`. On the server side I read these files in `/home/user/mmlabs-online/org-admin-api/`: `app/core/etag.py`, `app/core/cors.py`, `app/modules/bug_reports/text.py` and `staff_service.py`. I ran no code and edited nothing.

### Findings

1. **CORS is not a blocker.** `cors.py` ADMIN_POLICY allows the `If-Match` request header and exposes `ETag` (and `X-Request-ID`). The fail-closed path is still needed: if the origin is not registered, a proxy strips the header, or a 200 comes back without `ETag`, the UI must not save.

2. **The server treats several `If-Match` values as "no check" or "matches anything" (most important finding).** `parse_if_match` (`app/core/etag.py:67-91`) joins the values with `,`:
   - If the result is blank or whitespace, it returns `None`, so the update is **unconditional**.
   - If the result is exactly `*`, it returns `any=True`, so the update **always matches**.
   - A weak tag, a malformed tag or a value over 2048 characters gives 412.

   So an `If-Match` header can be present and still give no protection. "Is the ETag non-null" is not enough as the fail-closed check: `''`, `' '` and `'*'` all get through it.

   The installed `openapi-fetch` `mergeHeaders` also behaves badly here:
   - `'If-Match': null` deletes the header.
   - `'If-Match': []` sends no header.
   - `'If-Match': ['']` sends an empty header.

   All three fail open on the server.

3. **The server's ETag format is fixed and simple.** It is `"<1–18 digits>"`, strong, from `version_etag(updated_at)`, so the client can check it exactly.

4. **Background refetches can quietly defeat `If-Match` (new).** The detail query has `staleTime: 0`, and in production `refetchOnWindowFocus` is on (`src/lib/query-client.ts:44`). If the mutation reads the *current* cached ETag when the user clicks Save, this can happen:
   - A user starts a note draft on version v1.
   - Someone else saves v2.
   - The user switches tabs and comes back. The refetch puts v2's ETag (and v2's note) in the cache.
   - The draft, which was written against v1, is saved with `If-Match: v2` and overwrites the other change with no 412.

   The same applies to a confirm dialog that stays open across a refetch. The ETag sent must be the one for the version the user actually based the action on.

5. **The server's note rules** (`text.py:21-37`, `clean_resolution_note`):
   - Python `strip()`, then 1–5000 characters. Python counts code points; JS `.length` counts UTF-16 units, so emoji count twice on the client.
   - These characters are rejected: `[\x00-\x08\x0b\x0c\x0e-\x1f\x7f-\x9f]` and lone surrogates (`\ud800-\udfff`).
   - Bidi and zero-width characters are **accepted** and stored as typed. Every read of the note therefore still has to go through the multi-line strip helper from slice 1.
   - A body with `status: null` counts as "absent" on the server, and a no-op PATCH returns 200 without writing anything.

6. **Error data**:
   - `ApiError` holds no headers, URL or body. The general toast cuts `message` to 200 characters and shows it as text. That is fine.
   - The 422 `validation_error` `details` can include pydantic's `input`. In that case it is the note text, which may contain PII.
   - The custom note validators do not echo the value, but standard pydantic errors (type, missing) can.

### Recommendations (all testable)

**Fail-closed If-Match (R2, R9)**

- **`src/api/` (`unwrapWithEtag` or a sibling helper).** Return `etag` only if it fully matches a strong-tag pattern. The best fit is the server's exact form, `/^"[0-9]{1,18}"$/`. A looser RFC 9110 alternative is `/^"[\x21\x23-\x7E\x80-\xFF]*"$/` with the empty `""` rejected. Anything else becomes `null`: missing, empty, `*`, `W/"…"`, values containing a comma, values over the length limit.
  - Unit tests for: `null`, `''`, `' '`, `'*'`, `W/"1"`, `"1", "2"`, a valid `"123"`.
- **Build the PATCH header in one place,** for example a `patchBugReport(api, { id, etag, body })` wrapper in the feature `api/` file:
  - Check the ETag again with the same guard. If it fails, throw a local `ApiError({ kind: 'config', code: 'precondition_missing' })` **before** calling `api.PATCH`.
  - Pass exactly `header: { 'If-Match': [etag] }`, one entry.
  - Never pass `null`, `[]` or `'*'`.
  - Tests:
    - With the network mocked, `If-Match` equals the tag byte-for-byte.
    - With no ETag, **the fetch spy is never called**.
    - With a malformed or `*` ETag, there is also no request.
- **Freeze the ETag when the user commits to an action.**
  - Store `baseEtag` (and the baseline note) in component state when the note editor is first changed, or when the user enters edit mode.
  - Store it when the Done or Reopen dialog opens.
  - Mutation variables take this frozen value, never a fresh read of the cache.
  - If a background refetch brings a different ETag while a draft or dialog is open:
    - Do **not** change the frozen value.
    - Optionally show "This report changed since you started editing", with Reload.
  - Test: open the editor, then the detail refetches with a new ETag and a new note. Save must send the *old* ETag; the server mock answers 412, and the draft is kept.
  - The other option is to turn off `refetchOnWindowFocus` and `refetchInterval` for the detail query while a draft or dialog is open. That is weaker, because invalidations from other mutations still refetch.
- **Reload after a 412.**
  - Refetch the detail and adopt the new ETag as the new base.
  - Keep the draft and show the newly saved note next to it, so the user merges the two on purpose.
  - Never retry automatically with the new ETag.
  - `retry: false` on the mutation, as the plan already says.
- **After a 200.**
  - If the response carries a valid ETag, `setQueryData(detail, { report, etag })`.
  - If it does not, store `etag: null`, so the controls fail closed. Then invalidate the detail query instead of keeping the old ETag.
  - Never re-use the request's `If-Match` value as the new ETag.
- **Body.** Send only the changed field. Never send `status: null`. Done is `{status: 'done'}`, reopen is `{status: 'open'}`, the note is `{resolution_note: string | null}`. Test the exact JSON body.
- **ADR 0009.** Record the three server cases (blank means unconditional, `*` means any, a list is allowed) and the client rules: a guard in one helper, an exact strong tag, the frozen base ETag, and no automatic retry. PAN-044 and the roles and entitlements screens have the same `If-Match` header and will copy this ADR.

**Note input validation (zod; R1: mirror the API, do not invent rules)**

- `z.string().transform(s => s.trim())`, then:
  - Length 1–5000 counted in **code points** (`[...s].length`), to match the server's Python `len`.
  - Reject `/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F-\x9F]/`.
  - Reject lone surrogates: `!s.isWellFormed()`, or `/[\uD800-\uDFFF]/u` (with the `u` flag this matches only unpaired surrogates).
- Do not reject bidi or zero-width characters (the server accepts them). Strip them on display.
- "Clear note" is a separate action that sends `null`. A draft that is blank after trimming does not turn into a clear on its own; it shows a field error.
- Save is disabled when the trimmed draft equals the saved note.
- The error message is linked to the textarea (`aria-describedby`, `aria-invalid`). The copy is fixed: "Note must be 1–5000 characters and contain no control characters." Never echo the value.
- Use `maxLength` on the textarea only as a convenience. It counts UTF-16 units, so the zod rule is what actually decides.
- Unit tests:
  - `\t\n\r` are allowed.
  - `\x00`, `\x1b` and `\x85` are rejected.
  - 5000 emoji are accepted; 5001 are rejected.
  - A lone `\uD800` is rejected.
  - A whitespace-only note is rejected.
  - `<img src=x onerror=…>` is accepted and rendered as text.

**No PII in dialogs, toasts or announcements (R5)**

- Dialog titles and announcements use only the short ID (the first 8 hex characters of the UUID), `app_key` (already restricted by the app-key regex, but still render it through `toPlainLabel`) and the formatted created date.
  - Never the email, display name, description, `page_url` or note text.
  - That includes `document.title`, toast `description`, `aria-live` text, `console.*` and query/mutation `meta`.
- Test: render a report whose email, description and note contain unique markers. Run each action (success, 412, 403, 404). Then assert that none of the markers appear in:
  - the toast container text
  - the `role=status` / `role=alert` regions
  - the dialog
  - `document.title`
- Do not put the note draft in the URL, `sessionStorage` or a zustand store. It stays in form state only and is lost when the sheet unmounts, which is acceptable.

**Error display**

- Use fixed copy for the expected codes:
  - 412: "This report was changed by someone else."
  - 404: "This bug report no longer exists." Also invalidate the list.
  - 422 on the note: the fixed field copy above. Do not render `details[].msg`, `details[].input` or `loc` as text.
  - 403: `forbiddenCopy`, inline, using the same path as slice 1.
- For anything else, fall back to `error.message.slice(0, 200)` as a React text child, as `handleServerError` already does.
- The mutation uses `meta.handlesOwnErrors`, so each error produces exactly one toast plus the inline alert. A test asserts there are not two toasts.

**R4**

- Done, Reopen and Note are disabled with the reason "Requires admin:bug-reports:write" when the user lacks write permission.
- The read-only note is still shown, through the multi-line strip helper.
- A 403 on PATCH for a user the UI thought could write (`unknown` permission source) is handled inline and keeps the draft.

### Risks

- **High: an `If-Match` that is present but empty or `*` makes the write unconditional.** This happens if the guard only checks for null, or if `openapi-fetch` drops or empties the header. Only exact-tag validation plus a "no fetch" test closes it.
- **Medium: lost updates through a focus refetch** that refreshes the ETag under an open draft or dialog (Finding 4). Easy to miss, because every mock-based happy-path test passes.
- **Medium: client and server limits disagree.** If the client counts UTF-16 units, staff hit "too long" on notes the server would accept. A looser client rule (for example, allowing `\x85`) gives confusing 422s. Neither is a security hole, but both push developers to show the raw `details`, which can echo PII.
- **Low: a staff note containing bidi characters** can make the note text look different from what it really is to other staff. Mitigated by stripping on display.
- **Low: the 412 response carries the new ETag, but `ApiError` drops all headers.** Reload by refetching, as planned. Do not widen `ApiError` to carry headers for this ticket.

### Open questions

1. Should the client pin the exact server ETag shape (`"digits"`) or accept any strong RFC tag? Pinning is stricter and simpler to test, but it couples the client to how org-admin-api builds the tag. I recommend a generic strong-tag check plus rejecting empty and `*`, and recording the choice in ADR 0009.
2. When a background refetch changes the ETag under an open draft: should the UI only freeze the base ETag silently (it then gets a 412 on save), or also show a banner straight away? This is a UX call. The security requirement is only that the frozen base ETag is the one sent.
3. Should the empty, whitespace-only and `*` cases in `parse_if_match` be raised with org-admin-api as a follow-up? For example, return 428 or 412 for a blank header when a client meant to send a precondition. This is out of scope here (R7). The client-side guard is enough for admin-pan.
