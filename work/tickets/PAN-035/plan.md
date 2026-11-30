Status: READY

# Plan — PAN-035: User picker searches with POST /users/search (exact email), no email in the URL

## Spec summary
- `docs/spec-v1.md` §5.2: "List with email search and status filter (paginated), detail, enable/disable with confirmation." The picker is the other email search in the app. It is used by the role-assignment dialog.
- `docs/spec-v1.md` §5.4: "Apps registry …, roles and their permissions, role assignments per user (app scope or one org), revoke sessions." The user picker is how staff choose the target account when they assign a role from a role (PAN-015c).
- CLAUDE.md R5: "Never put tokens, passwords or full emails in logs, analytics, error reports or URLs."
- org-admin-api `docs/identity-architecture.md` D43 (main 1b0f03e): "`POST /api/v1/users/search` takes the same filters, `include` and `limit`/`offset` in a JSON body (<= 4 KiB) and answers 200 `Page[T]` … Bearer `admin:users:read`; no audit. Keeps the email out of URLs (proxy, uvicorn access log, browser history)." Also: "exact = `normalize_email` + CITEXT equality, 0 or 1 item, never 404; `email_match` without `email` -> 422 `email_required`."
- Owner, 2026-11-29 (ticket.md): "PAN-015c should switch to `POST /users/search` with `email_match: "exact"`." Other `GET /users?email=` callers are out of scope.

## Acceptance criteria → verification
| # | Criterion | How the reviewer verifies it |
|---|---|---|
| 1 | `userPickerQueryOptions` calls `POST /api/v1/users/search` with `{ email, email_match: "exact", limit, offset }`. No request from the picker puts the email in a URL or query string. | `queries.test.tsx` › "userPickerQueryOptions: POST /api/v1/users/search with {email, email_match:'exact', limit:10, offset:0}; no query string; …". `role-assign-dialog.test.tsx` › "the email travels only in the search request body: never in a URL or a toast": every request in `seen`, the search included, has no `@`, `%40` or `ann` in `r.url`; the search body carries the email. Code read: `queries.ts` has no `api.GET('/api/v1/users'` in the picker. |
| 2 | The picker still never auto-picks a result. It shows the single exact match, or a clear "No account with this email" empty state. | `role-assign-dialog.test.tsx` › "search fires on Search or Enter only, trims and never sends an empty email; the one exact match is not auto-selected" (Grant stays `aria-disabled`, no "Selected:" after 100 ms, no assignment POST). Also › "an email with no account shows 'No account with this email.'; a 403 shows the forbidden panel". |
| 3 | The query key does not hold the email in a form that ends up in URLs or logs (R5). Cached results are cleared on auth change, as today. | `queries.test.tsx` › "usersKeys.picker: memory-only key ['users','picker',{email, email_match:'exact', limit, offset}]; clearOnAuthChange removes it". Code read: the key is never logged or persisted (see "Needs owner's decision"). |
| 4 | Types come from a refreshed OpenAPI fragment for `POST /users/search` (R2). A 422 on the body is shown with fixed copy. | `git diff --numstat src/api/` shows insertions only (impl-log records commit 1b0f03e, the command and the stat). `pnpm typecheck` passes with no hand-written request or response type and no `as` cast on the response. `queries.test.tsx` › "drift: UserSearch body in openapi.json: email maxLength 254 = PICKER_EMAIL_MAX_LENGTH, email_match enum ['exact','contains']". `registry.test.ts` (existing) checks the new `users.search` action against `x-permission`. `role-assign-dialog.test.tsx` › "a 422 (validation_error or unprocessable email_required) shows fixed copy, no Retry and never the server text". |
| 5 | Tests: request method, path and body; exact-match and no-match states; 422 mapping. | The tests above, plus › "a non-422 error shows "Couldn't search." and Retry resends the POST". `pnpm typecheck && pnpm lint && pnpm format:check && pnpm test && pnpm build` all pass (R8). |

## Files to create / modify
| File | Change | Required because |
|---|---|---|
| `src/api/openapi.json` | **Insertions only**, copied by script from the org-admin-api 1b0f03e generator output (Approach §0). Add `paths['/api/v1/users/search'].post` exactly as generated: inline `requestBody`, `x-permission: admin:users:read`, and 200/401/403/411/413/415/422. Add the schemas that this operation references transitively and that are missing: expected `Page_UserWithAccessRead_`, `UserWithAccessRead`, `AppAccess`, `AccessRole`. Do **not** touch `GET /api/v1/users`, and do not add its new params `email_match`/`app`/`role_id`/`include` or the `EmailMatch`/`UserInclude` component schemas (the body is inlined by `inline_schema`, so the POST does not `$ref` them). | R2, AC4 |
| `src/api/schema.d.ts` | Output of `pnpm api:types` | R2 |
| `src/lib/permissions/registry.ts` | Add `'users.search': perm('admin:users:read', 'POST /api/v1/users/search')` next to `users.view` | R4: the picker's action names the endpoint it calls, and `registry.test.ts` then guards its `x-permission` |
| `src/features/users/components/role-assign-dialog.tsx` | Line 93: `useActionPermission('users.view')` becomes `useActionPermission('users.search')`. The permission is the same (`admin:users:read`), so the behaviour does not change. | R4 |
| `src/features/users/api/queries.ts` | Add `PICKER_EMAIL_MAX_LENGTH = 254`. Change `usersKeys.picker(email)` to `[...all, 'picker', { email, email_match: 'exact', limit: PICKER_PAGE_SIZE, offset: 0 }]` and rewrite its comment (memory-only rationale). In `userPickerQueryOptions`, the queryFn becomes `api.POST('/api/v1/users/search', { body: { email, email_match: 'exact', limit: PICKER_PAGE_SIZE, offset: 0 }, signal })`, typed to return `components['schemas']['Page_UserRead_']` (widening, no `as`). Keep `gcTime: PICKER_GC_TIME_MS` and no `placeholderData`. Update the doc comment. | AC1, AC3 |
| `src/features/users/api/queries.test.tsx` | Replace the picker GET test. Add the key/auth-clear test and the drift test. | AC1, AC3, AC4, AC5 |
| `src/features/users/components/assign-pickers.tsx` | `PickList` gets 3 optional props: `emptyText?: string` (default `No {noun} match.`), `hint?: string` (a visible `<p id={hintId}>` added first to the input's `aria-describedby`), `errorText?: (error: unknown) => string \| null` (when it returns text, render `<p role='alert'>{text}</p>` with no Retry, in place of "Couldn't search."). `UserPicker` passes `maxLength={PICKER_EMAIL_MAX_LENGTH}`, `hint='Enter the full email address.'`, `emptyText='No account with this email.'` and `errorText={(e) => isApiError(e, 422) ? USER_SEARCH_REJECTED : null}`, with `USER_SEARCH_REJECTED = 'This email can't be searched. Enter the full address, up to 254 characters.'`. Its doc comment changes from "substring search, 10 results" to "exact email, 0 or 1 result, explicit choice". `OrgPicker` is unchanged. | AC2, AC4, R10 |
| `src/features/users/components/assignment-test-data.ts` | Before the `/users/([^/]+)` regex, add a branch for `p === '/api/v1/users/search' && req.method === 'POST'`. It reads `await req.clone().json()`. Without `email` it returns `apiError(422, 'unprocessable', [{ field: 'email_match', reason: 'email_required' }])`. Otherwise it filters `users` with `u.email.toLowerCase() === body.email.trim().toLowerCase()` when `email_match === 'exact'` (substring otherwise) and honours body `limit`/`offset`. Keep the GET branch, because the Users list callers still use it. `writes()` now excludes `POST /api/v1/users/search`, because it is a read. Update the `users` option comment. | Without the branch the POST hits the `{user_id}` regex and returns a misleading 404. Without the `writes()` change, `posts(seen)` and `writes(seen,'POST')` would count the search. |
| `src/features/users/components/role-assign-dialog.test.tsx` | Adapt the role-target picker tests to exact match, full emails and the POST body (see Tests). Add the 422 and generic-error tests. Move the "More than 10 … Refine the search." assertion to the org picker. Update line 797 to the new accessible description. | AC2, AC5 |
| `src/features/roles/components/role-holders-sheet.test.tsx` | Line 253: search `'ada@example.com'` instead of `'ada'` | The exact-match fixture finds nothing for `ada` |

No other file. No ADR: this is not a decision that outlives the ticket. The key rationale goes in the code comment and in this plan.

## Tests to write
| Test (file › name) | Covers |
|---|---|
| `queries.test.tsx` › "userPickerQueryOptions: POST /api/v1/users/search with {email, email_match:'exact', limit:10, offset:0}; no query string; no placeholderData; gcTime 5000" | `seen[0].method === 'POST'`; `new URL(seen[0].url).pathname === '/api/v1/users/search'`; `new URL(seen[0].url).search === ''`; `seen[0].url` has no `ann@x.io` and no `%40`; `await seen[0].json()` toEqual `{ email: 'ann@x.io', email_match: 'exact', limit: 10, offset: 0 }` (exactly these keys, so no `include`/`status`); the data equals the page. AC1, AC5. |
| `queries.test.tsx` › "usersKeys.picker: memory-only key ['users','picker',{email, email_match:'exact', limit, offset}]; clearOnAuthChange removes it" | Key shape, and that it sits under `usersKeys.all`. After `fetchQuery` on a `new QueryClient()`, firing `clearOnAuthChange` leaves `getQueryData(options.queryKey)` undefined. AC3. |
| `queries.test.tsx` › "drift: UserSearch body in openapi.json: email maxLength 254 = PICKER_EMAIL_MAX_LENGTH, email_match enum ['exact','contains']" | Read `@/api/openapi.json?raw` `paths['/api/v1/users/search'].post.requestBody.content['application/json'].schema.properties`. Find the `anyOf` member with `maxLength` / `enum`. Same pattern as `members.test.ts`. AC4. |
| `role-assign-dialog.test.tsx` › "search fires on Search or Enter only, trims and never sends an empty email; the one exact match is not auto-selected" (rewrite of line 594) | `searches = seen.filter(path === '/api/v1/users/search')`. Typing sends nothing, and blank input sends nothing. Searching `'  ada@example.com  '` sends body `{email:'ada@example.com', email_match:'exact', limit:10, offset:0}`; the URL search is `''`; one row shows, not auto-selected, and no assignment POST is sent. Then `searchFor(input, 'ANNA@Example.com')` shows `anna@example.com` (server-side normalisation emulated by the fixture), and `searches()` has length 2. AC1, AC2. |
| `role-assign-dialog.test.tsx` › line 623, line 641, line 734 ("display name with markup"), line 767 (keyboard) | Search `'ann@example.com'` instead of `'ann'`. Line 662: `fill(input, 'ann@example.com')`. Assertions otherwise unchanged. |
| `role-assign-dialog.test.tsx` › "a late response for an old term never changes the list or the selection" (line 676) | The handler is async: it holds the response when `path === '/api/v1/users/search'` and `(await bodyOf(req)).email === 'ada@example.com'`, otherwise `base(req)`. Search `ada@example.com`, then `anna@example.com`. Release `pageOf([ADA])`. ADA never shows and Grant stays disabled. |
| `role-assign-dialog.test.tsx` › "an email with no account shows 'No account with this email.'; a 403 shows the forbidden panel" (replaces line 701) | Search `zzz@example.com` and get `No account with this email.`. The `over` returns 403 for `/api/v1/users/search` and shows "You don't have permission to do this". The hint "Enter the full email address." is visible. AC2. |
| `role-assign-dialog.test.tsx` › "org picker: more than 10 matches shows 'More than 10 organizations match. Refine the search.'" (moved from line 711) | Keeps the coverage of the shared `total > items.length` branch. It uses 12 orgs, a userTarget, Calechip, Member and "One organization". |
| `role-assign-dialog.test.tsx` › "a 422 (validation_error or unprocessable email_required) shows fixed copy, no Retry and never the server text" (new) | Two renders. One uses `apiError(422,'validation_error',[{type:'string_too_long',loc:['body','email'],msg:'server msg'}])` and the other `apiError(422,'unprocessable',[{field:'email_match',reason:'email_required'}])`. Each shows the alert `This email can't be searched. Enter the full address, up to 254 characters.`, with no `Retry` button and no `server text` or `server msg` anywhere. AC4, AC5. |
| `role-assign-dialog.test.tsx` › "a non-422 error shows "Couldn't search." and Retry resends the POST" (new) | `over` returns `apiError(500,'internal_error')` once, then falls through. Retry sends a second POST to `/users/search` and the row shows. Keeps the generic branch (also used for 411/413/415). |
| `role-assign-dialog.test.tsx` › "the email travels only in the search request body: never in a URL or a toast" (rewrite of line 745) | Search `ann@example.com`, choose it, grant. Remove the `continue` exemption: **every** `r.url` has no `@`, `%40` or `ann`. The search body's `email` is `ann@example.com`. The toast check is unchanged. R5 regression guard. AC1. |
| `role-assign-dialog.test.tsx` › line 789 "Grant with no user chosen …" | `toHaveAccessibleDescription('Enter the full email address. Choose a user.')` (hint first, then the error). |
| `role-holders-sheet.test.tsx` › line 245 | Searches the full email. Still exactly one assignment POST, because `writes()` excludes the search. |

## Approach
0. **Snapshot (R2), PAN-018 scripted fragment method.**
   1. `git -C /home/user/mmlabs-online/org-admin-api rev-parse --short HEAD` must print `1b0f03e`.
   2. Generate into the scratchpad without writing into the clone: `cd /home/user/mmlabs-online/org-admin-api && UV_PROJECT_ENVIRONMENT=<scratchpad>/oaa-venv DATABASE_URL=postgresql+asyncpg://x:x@localhost/x /root/.local/bin/uv run python -m app.cli openapi --output <scratchpad>/openapi-1b0f03e.json`.
   3. A scratchpad Node script copies only `paths['/api/v1/users/search'].post` and every schema it `$ref`s transitively that is missing from `src/api/openapi.json`. For refs already present (`Page_UserRead_`, `UserRead`, `UserStatus`, `AppStatus`, `ErrorEnvelope`, `ErrorBody`, …) it asserts deep-equality with the generated version. If one differs, stop and record it; do not overwrite. Keep the keys sorted like the rest of the file (`/api/v1/users/search` sorts before `/api/v1/users/{user_id}`), with 2-space JSON and a trailing newline.
   4. Run `pnpm api:types`. `git diff --numstat src/api/` must show `0` deletions for both files. Record the commit, the commands and the stat in impl-log.
   5. Do not run a full refresh: it would add `admin:bug-reports:*` / `admin:usage:*` and break `registry.test.ts` (R7).
   6. Fallback only if the generator cannot run: hand-transcribe the same fragment from `app/modules/users/router.py` 157-210 and `schemas.py` 13-73 (with `inline_schema` semantics: `$defs` inlined into the body), and record "hand-patched" in impl-log (precedent PAN-013).
1. **Registry and dialog (R4)**: `users.search` action, then switch line 93 of `role-assign-dialog.tsx` to it. The 403 from the API is still handled by `queryView` → `ForbiddenPanel`.
2. **Query (AC1, AC3)** in `queries.ts`:
   - The queryFn is `async ({ signal }): Promise<components['schemas']['Page_UserRead_']> => unwrap(await api.POST('/api/v1/users/search', { body: { email, email_match: 'exact', limit: PICKER_PAGE_SIZE, offset: 0 }, signal }))`. The generated 200 type is `Page_UserWithAccessRead_ | Page_UserRead_`. Both are assignable to `Page_UserRead_`, so the annotation narrows to the fields the picker reads with no `as` cast. If the compiler disagrees, use a small type guard instead. Never use a hand-written type.
   - Send no `include`, `status`, `app` or `role_id`.
   - The shared client already forces `cache: 'no-store'`, `credentials: 'omit'` and `referrerPolicy: 'no-referrer'`, and attaches the Bearer token. `openapi-fetch` sets `Content-Type: application/json` and the body has a known length, so 411/415 do not occur in practice.
   - No client change.
3. **Picker UI (AC2, AC4, R9 spirit, R10)**:
   - Keep the explicit Search/Enter, the trim, "typing clears the term and the selection" and the Choose button. Do **not** auto-select the single match (appsec F4).
   - `maxLength=254` stops the over-long 422 at the source. Blank input is never sent (as today), so `min_length` 422 cannot happen.
   - The API accepts any 1..254 string. A malformed address is not a 422; it simply returns 0 items, which shows "No account with this email.".
   - Any 422 shows the fixed `USER_SEARCH_REJECTED` copy. Never show `error.message` or `details` (R5, R6).
   - 403 keeps its current handling. Other errors (network, 5xx, 411/413/415) show "Couldn't search." + Retry.
   - The "More than N" branch stays in `PickList`: it is unreachable for users (0 or 1 item) and still used by the org picker.
   - The hint is visible and linked through `aria-describedby` (R10).
4. **Fixture and tests** as listed. Tests use `fakeApi` (network layer, R8).
5. Run `pnpm format`, then all five checks (R8).

Rules: R1 (the API endpoint exists, no workaround), R2 (one client, generated types), R4 (permission declared and 403 handled), R5 (email out of URLs; fixed error copy), R6 (no server text rendered), R7 (the Users list is untouched), R8, R10.

## Specialist input used
- api-platform-engineer:
  - **Adopted.** The contract table, the 422 shapes, the insertions-only fragment method, the exact generator copy (with the `anyOf` page) plus narrowing, the fixture update, and "no `include`".
  - **Refined.** The body is inlined (`inline_schema`), so no `UserSearch`/`EmailMatch` component schema is needed. The drift test reads the inline body.
  - **Not adopted.** A separate `client.test.ts` POST-read test: the `queries.test.tsx` test goes through the real client via `fakeApi` and asserts method, path, empty query string and body.
- frontend-developer:
  - **Adopted.** The `emptyText` and `errorText` props; a 422 with no Retry; the key with `email_match`; keeping the label (the hint goes in `aria-describedby`); the full test-change list; moving "Refine the search" to the org picker.
  - **Not adopted.** Lower-casing the key: the key mirrors exactly what is sent, and the server normalises.
  - **Not adopted.** A client-side email-format check: the API stays authoritative, and a malformed address returns 0 items.
- appsec-engineer:
  - **Adopted.** Keep the explicit Choose (no auto-pick); `maxLength` 254; fixed 422 copy; never render the message or details; the key stays in memory only with its comment; the URL guard across all requests; the Users list follow-up.
  - **Not adopted.** Lowering `PICKER_PAGE_SIZE` to 1: the constant is shared with the org picker, and 10 is harmless.
- **New, not in the consults.** `writes()` in `assignment-test-data.ts` must exclude the search POST. Otherwise `posts(seen)` (role-assign-dialog) and `writes(seen,'POST')` (role-holders-sheet line 266) count the search as a write. Also the `users.search` registry action (R4 drift guard).

## Assumptions
- **Server behaviour.** The server's `exact` normalisation (`strip().lower()`, CITEXT, per D43 and the appsec consult) means the UI sends the trimmed text as typed. It does not lower-case.
- **Timeout.** The 30 s POST timeout in `src/api/client.ts` is acceptable for this read. No per-call override.
- **UI copy.** The copy is in English, like the existing picker copy (spec §8 Q3 unchanged).
- **Follow-ups (R7; not in this diff, recorded for the backlog):**
  1. **admin-pan.** The Users list search (`toUsersListParams` → `usersListQueryOptions`, `GET /api/v1/users?email=`) still puts a substring email in the API URL. Move it to `POST /api/v1/users/search` with `email_match: 'contains'`. It can reuse this ticket's snapshot; the `usersKeys.list` email key gets the same reasoning. Propose a PAN ticket (owner noted "record a follow-up").
  2. **org-admin-api.** Set `Cache-Control: no-store` on `POST /users/search`. The request carries an email and the response carries PII. Other email-bearing endpoints already do this.
  3. **org-admin-api.** Publish the 422 `details[].reason` values (`email_required`, `unknown_app`, `unknown_role`, `role_not_in_app`) as an enum in the OpenAPI.
  4. **org-admin-api.** The query-string stripping from access logs (D43 follow-up) should also cover Cloudflare/nginx for the remaining `GET /users?email=` path.
  5. **Optional UX.** Flag non-ASCII / look-alike characters in a matched email before a grant (appsec follow-up 4).

## Needs owner's decision
Non-blocking. Adopted as below; the owner can overrule.

- **AC3: the typed email stays in the in-memory query key** (`['users','picker',{ email, email_match:'exact', limit, offset }]`). All three consultants recommend this.
- **Reasoning:**
  1. **Not a URL or log leak.** The key is never in a URL now: the email moves to the POST body. It is not logged either: `QueryCache.onError` passes it to `createPermissionRefresher`, which only inspects it, and the toast text is fixed.
  2. **Not persisted or broadcast.** There is no `persistQueryClient`, no broadcast channel, no analytics or error reporter. Devtools are dev-only.
  3. **Short-lived.** `gcTime` is 5 s after the dialog closes, and `clearOnAuthChange` runs `cancelQueries()` + `clear()` on every auth event.
  4. **Hashing would not help.** The result rows and the input state hold the same email in memory anyway. A hashed key (SubtleCrypto) would add async key derivation and remove nothing.
  5. **Correct caching.** The key stays per-email, and the exhaustive-deps lint rule still holds.
- **Guard rules (in the code comment):** no persister, no `meta` echoing the email, and no logging of `queryKey`/`queryHash`.
- If the owner wants an email-free key, a follow-up can switch to a digest key without changing the request.

## Blocking questions
None.

## Split proposal
None. The estimate is about 250-400 changed lines, most of them in tests and the generated `schema.d.ts`. There is no new screen.

## Screens
| Route | Permission | States (loading / empty / error / 403 / happy) | User actions → mutation | Invalidates |
|---|---|---|---|---|
| Role assign dialog, role target (opened from `/_authenticated/roles/` holders sheet): `UserPicker` | `admin:users:read` (`users.search` → `POST /api/v1/users/search`). Without it the picker is disabled with "Searching users needs admin:users:read."; an API 403 shows the inline `ForbiddenPanel`. | Loading: "Searching…" (`role=status`). Empty: "No account with this email." (`role=status`). 422: "This email can't be searched. Enter the full address, up to 254 characters." (`role=alert`, no Retry). Other error: "Couldn't search." + Retry (`role=alert`). 403: inline forbidden panel. Happy: one row with email, display name, status and 8-char id, plus a "Choose <email>" button. A hint "Enter the full email address." is always visible and linked to the input. | Search / Enter → query (a read, no mutation). Choose → local selection only. The grant POST is unchanged (PAN-015c). | None (read). After a grant, the existing PAN-015c invalidations apply. |

## API calls used
| Method | Path | Params / body | Response type (generated schema) | Error codes handled | org-admin-api ticket |
|---|---|---|---|---|---|
| POST | `/api/v1/users/search` | Body `{ email: <trimmed, 1..254>, email_match: 'exact', limit: 10, offset: 0 }`. No query params; no `include`/`status`/`app`/`role_id`. | `paths['/api/v1/users/search']['post']` 200 = `Page_UserWithAccessRead_ \| Page_UserRead_`, narrowed to `Page_UserRead_` (no `include` sent) | 401 (client hook, as today); 403 → ForbiddenPanel; 422 (`validation_error` or `unprocessable`/`email_required`) → fixed copy; 411/413/415/5xx/network → "Couldn't search." + Retry | USR-28 (merged, main 1b0f03e) |
