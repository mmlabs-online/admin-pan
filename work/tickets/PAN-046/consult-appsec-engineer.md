## Consult: appsec-engineer, PAN-046 (Bug reports)

I read the ticket and spec §5.8, then checked the frozen OpenAPI snapshot (`/home/user/admin-pan/src/api/openapi.json`, `schema.d.ts`), `src/api/client.ts` and `errors.ts`, `src/lib/plain-label.ts`, `src/lib/handle-server-error.ts`, `nginx/security-headers.conf`, `src/routes/__root.tsx` and `src/features/users/api/queries.ts`. I ran no code.

### Findings

1. **Every text field is untrusted, and the contract says so.** These fields are marked "Untrusted plain text … may contain HTML metacharacters and invisible or bidi characters": `description`, `description_preview`, `page_url`, `user_agent`, `app_version`, `resolution_note`, `reporter.display_name`, `handler.display_name`. `ReleaseSummary.deployment_pr` and `deploy_run_url` come from CI and are untrusted too (§5.9). React's text escaping handles HTML. Bidi and invisible characters still need stripping. `src/lib/plain-label.ts` (`toPlainLabel`) already strips them, but it also turns newlines into spaces, so it is wrong for `description` and `resolution_note`, which have more than one line.
2. **`page_url` must be checked again before it becomes a link.** The schema says "http(s) only (enforced at submit); re-check the scheme before rendering it as a link." The repo has no helper for this yet (`src/lib/safe-redirect.ts` handles same-origin redirects, not outside links).
3. **`If-Match` can be skipped without anyone noticing (most important finding).** `PATCH /bug-reports/{id}` treats `If-Match` as optional: if the header is absent, the update goes through with no check. The `ETag` comes back on GET and PATCH. The API is a different origin (`api.mmlabs.online`), and `ETag` is not a CORS-safelisted response header. Unless org-admin-api sends `Access-Control-Expose-Headers: ETag`, `response.headers.get('ETag')` returns `null`. A careless implementation would then send no `If-Match`, so later edits could silently overwrite each other and the R9 / acceptance criterion would fail without any error. Nothing in `src/` uses `If-Match` or `ETag` yet, so this ticket sets the pattern.
4. **Reporter email is PII.** `BugReportReporter.email` is required, and the list response carries it on every row. The API sends it `no-store` and does not audit reads. The list endpoint has no email filter, only `reporter_id` (uuid), so the main way to leak email is the UI: URL params, query keys, toasts, `document.title`, confirm dialog text or console output.
5. **List filters come from the URL, which an attacker can craft.** The API constrains them: `app_key` must match `^[a-z][a-z0-9-]{1,31}$`, `status` is `open|done`, `release_id` and `reporter_id` are uuids, `from` and `to` are date-times (`to` is exclusive), `app_version` is 1–64 characters, `release_match` is an enum, `limit` is 1–100. Anyone can send staff a crafted admin-pan link.
6. **No problems in the existing groundwork.** Devtools load only when `MODE === 'development'`, there is no query persister, and `handleServerError` already handles 403 through `forbiddenCopy` and cuts API messages to 200 characters. The current CSP (`img-src 'self' data:`) is fine for this ticket. `blob:` belongs to PAN-047.

### Recommendations (all testable)

**R6: rendering**
- Render every field in Finding 1 only as a React text child. No `dangerouslySetInnerHTML`, no markdown, no linkifying of `description` or `note`.
- Single-line fields (`app_version`, `user_agent`, display names, `description_preview`, release version) go through `toPlainLabel` inside `<bdi>`.
- Add one multi-line helper, e.g. `toPlainText` in `src/lib/plain-label.ts`. It strips the same bidi and zero-width set and C0/C1 controls except `\n` (and `\t`), turns `\r\n` into `\n`, and is shown with `whitespace-pre-wrap break-words` (`overflow-wrap:anywhere`). Add a unit test that covers `<img onerror>`, `‮`, `​` and newlines being kept.
- Shared helper `safeExternalHref(raw): string | null` in `src/lib/`:
  ```ts
  try { const u = new URL(raw); return u.protocol === 'http:' || u.protocol === 'https:' ? u.href : null } catch { return null }
  ```
  - Use the normalised `u.href` as the `href`, never the raw string. Leading whitespace or control characters and `JaVaScRiPt:` are handled by parsing first and then checking `protocol`.
  - Render `<a href={href} target="_blank" rel="noopener noreferrer">`.
  - If the result is `null`, show the raw value as plain text, and nothing clickable.
  - Show the host next to the link, taken from `u.host`, which `URL` gives in punycode, so a lookalike (homograph) domain is visible.
  - Unit tests: `javascript:`, `data:`, `vbscript:`, ` javascript:` with a leading space or tab, `//evil.com`, a relative path, `https://` with an IDN host, and an empty string.
- Use the same helper for any `deployment_pr` or `deploy_run_url` shown in the linked-release block. Simpler: show only release version and environment as text here and leave release links to PAN-048.
- `release_match`: map known values. For anything else (the contract says "tolerate unknown values"), show a neutral "Unknown link" label, never the raw value as markup. `reported` or `inferred` with `release: null` should read "linked release was deleted". `inferred` should be labelled as a guess.
- Check `report_id` from the route with zod `.uuid()` before calling the API. If it fails, show the not-found state without making a request.

**R5: PII**
- Reporter column in the list: `display_name` through `toPlainLabel`. If that is empty, fall back to a neutral "Unnamed user". Show the email only on the detail page, as text in `<bdi>`. Better still, hide the email in the list entirely.
- A "more from this reporter" action, if built, uses `reporter_id` (uuid) in the URL, never the email.
- Never put the email or description text into `document.title`, toast text, live-region announcements, query-key `meta`, error messages, or `console.*`. A confirm dialog or announcement names the report by app + created date + short id, e.g. "Mark report 3f2a… (stoktok, 2 Dec 2026) as done?", not by email or description.
- Give the list and detail queries a short `gcTime`, like the users sessions keys do, and make sure `clearOnAuthChange` clears the `bug-reports` keys. Add a test.
- Test: render a list containing an email, then assert that `window.location.href` and the route search do not contain it.

**R2/R9: concurrency**
- In `src/features/bug-reports/api/`, the detail `queryFn` returns `{ report, etag }`, with `etag` taken from `result.response.headers.get('ETag')`. The PATCH mutation also reads the new ETag from its 200 response and writes `{ report, etag }` into the detail cache.
- **Fail closed.** If `etag` is null, do not send the PATCH. Disable the actions or show "Can't safely save: reload", and add a test for it. Never send `If-Match: *`, and never leave the header out.
- On 412 `precondition_failed`: keep the note text in form state and do not reset the form. Offer "Reload" (refetch the detail, keep the draft) and announce it.
- Not optimistic. After success, invalidate the list and detail keys.
- 422 (blank note): the zod schema trims the note. A note that is empty after trimming becomes `resolution_note: null` when the user chooses "Clear note". Otherwise block the save with an error message linked to the field. Cap the note length on the client only if the API has a cap; the schema shows none, so ask.

**Filters (URL search schema)**
- In the route's `validateSearch`, use zod with `.catch(undefined)` per key, so a bad value is dropped instead of breaking the page:
  - `app_key`: the regex above
  - `status`: enum
  - `release_id` and `reporter_id`: uuid
  - `from` and `to`: dates
  - `app_version`: max 64 characters
  - `page` and `pageSize`: `pageSize` ≤ 100
- Turn date-only values into full date-times with an explicit time zone. Make the "to" date inclusive for the user by sending the next day's midnight, since the API's `to` is exclusive. Pass values only as openapi-fetch `query` params, which encodes them; never build URLs by joining strings.
- Show filter values from the URL only as text (they echo back in chips or inputs).
- Tests: a crafted search such as `?app_key=<script>&release_id=x&pageSize=10000` gets cleaned and sends a valid request.

**R4**
- The route guard and nav item require `admin:bug-reports:read`. The write controls require `admin:bug-reports:write`; without it they are hidden, and the note is shown read-only.
- 403 on the list, the detail or the PATCH goes through `handleServerError` / `forbiddenCopy`. Add a test for a read-only user getting a 403 on PATCH as well.

### Risks
- **Unconditional updates (high).** If `ETag` is not exposed by CORS and the client does not fail closed, the "If-Match is sent" criterion passes only against mocks and breaks in production. Tests need a network mock that copies CORS behaviour, i.e. a mock where `ETag` is missing.
- **`page_url` is reporter-controlled (medium).** Even with an http(s) scheme it can point to phishing or lookalike domains, or carry one-time tokens or the reporter's PII in its query string. Opening it as staff could consume a token. Mitigations: `noreferrer` (the global `Referrer-Policy: no-referrer` already applies), show the punycode host, and consider a "this opens a page supplied by the reporter" label.
- **Bidi / zero-width spoofing (medium).** Text in `description` or display names could make a report appear to come from another app or person, or hide text, if the strip helpers are skipped on any field. The multi-line field is the easy one to miss.
- **Over-broad read permission (medium, process).** `admin:bug-reports:read` shows every app's reports and reporter emails. Granting it to a per-app admin as a stopgap would leak PII across apps. Spec Q16 forbids this; keep any role grant UI from implying otherwise.
- **PII in memory (low).** The list holds many emails in the TanStack cache. A short gcTime plus clearing on auth change limits this.

### Open questions
1. Does org-admin-api send `Access-Control-Expose-Headers` that includes `ETag` (and `X-Request-ID`) for the `admin` app origins? If not, an org-admin-api follow-up is needed before the If-Match criterion can be met for real. The planner should check its CORS config or ADM-024.
2. Should the list show the reporter's email at all, or only `display_name` with the email on the detail page? Data minimisation suggests detail only. This is an owner or UX decision.
3. Does the API cap `resolution_note` length (not in the schema)? If it does, the zod schema should match it so users see an error on the field rather than a 422 toast.
4. Should `page_url` links show a warning that the page comes from the reporter and may contain user data or tokens? Or should they be copy-only rather than clickable?
5. Which time zone do the date-range filters use (browser local or UTC)? This affects what `from` and `to` mean and the tests.

No out-of-scope changes are proposed. The CSP `img-src blob:` change stays in PAN-047.
