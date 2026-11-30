Status: READY

# Plan — PAN-042: Users list searches with POST /users/search (no email in the URL)

## Spec summary
- `docs/spec-v1.md` §5.2: "List with email search and status filter (paginated), detail, enable/disable with confirmation." The scope stays the same. Only the transport of the list read changes.
- R5: "Never put tokens, passwords or full emails in logs, analytics, error reports or URLs."
- ADR 0005, Consequences: "The email travels in the API query string (substring match); org-admin-api should confirm its request logs drop query strings, or offer a `POST` search (follow-up)." org-admin-api USR-28 (merged) shipped that `POST` search, and this ticket closes that follow-up.
- API contract (org-admin-api `app/modules/users/router.py:180`, `service.py:92`):
  - `POST /api/v1/users/search` takes "Same filters, `include` and pagination as `GET /users`, with the email in the JSON body so it stays out of URLs and access logs. Answers 200 (a read, not 201); read-only, no audit entry."
  - Required permission: `admin:users:read`.
  - The body (`UserSearch`) is `extra="forbid"`, and the request body is required.
  - `email_match` without `email` returns 422 `unprocessable` with `details[{field:'email_match', reason:'email_required'}]`.

Dependencies:
- PAN-035: DONE.
- PAN-041: DONE (`work/backlog.md:62`).
- org-admin-api USR-28: merged. The endpoint is already in `src/api/openapi.json` and `schema.d.ts` and is used by the picker.

## Acceptance criteria → verification
| # | Criterion | How the reviewer verifies it |
|---|---|---|
| 1 | The list calls `POST /api/v1/users/search` with email, `email_match`, status, limit and offset in the body. No request URL contains an email. | Unit tests: `queries.test.tsx › usersListQueryOptions: POST /api/v1/users/search with the JSON body; empty query string` and `› toUsersSearchBody …`. Component test: `users-table.test.tsx › no email in any request URL or in the router search (probe email, then status and page change)`. Grep check: `rg -n "'/api/v1/users'" src e2e` returns only `src/api/openapi-snapshot.test.ts` (a contract assertion on the GET, which still exists in the API). `rg -n "api.GET\('/api/v1/users'," src` returns nothing. |
| 2 | Search, status filter, paging and all list states behave as before. | The existing `users-table.test.tsx` state tests still pass unchanged: loading, rows, empty (unfiltered and filtered), error + Retry, 403, 403 on refetch, own row, permissions. The paging, email and status tests are migrated to assert on the POST body (offset 10; email `bob` + `email_match:'contains'`; `status:'disabled'`, and no `status` when both statuses are selected). `users-detail-sheet.test.tsx` and `users-status-dialog.test.tsx` stay green on the POST list. e2e `users: …` keeps its row counts (4, then 2). |
| 3 | 422 (including `email_required`), 403 and network errors are shown. | New `users-table.test.tsx` tests: `422 email_required shows the fixed error alert, never the server text or details`, `422 validation_error shows the fixed error alert`, and `network failure shows the error alert and Retry recovers`. Existing tests still pass: `403 renders ForbiddenPanel …` and `403 on refetch …`, now served on the POST. `queries.test.tsx › list 403 surfaces ApiError 403` stays. |
| 4 | The e2e role-assignments test that names `/users?email=` is updated, the fake API supports `POST /users/search`, and a test asserts no email appears in any request URL. | `e2e/support/fake-api.ts` has `'POST /api/v1/users/search'` and no `'GET /api/v1/users'`, so a leftover GET would land in `api.unmatched` and fail the auto fixture. In `e2e/pages.e2e.ts`: the role-assignments title no longer says "other than /users?email=", and its `/api/v1/users` exemption is gone. `users: …` waits for the POST and asserts on its body. In `e2e/support/fixtures.ts`, the auto fixture asserts that no API call path or query value, no page request URL and no frame navigation URL contains `@` or `%40`, for every e2e test. Command: `PLAYWRIGHT_CHROMIUM_PATH=/opt/pw-browsers/chromium pnpm e2e` passes, and the implementer records the output in impl-log. |

Every attempt also runs the gate checks (R8): `pnpm typecheck`, `pnpm lint`, `pnpm format:check`, `PLAYWRIGHT_CHROMIUM_PATH=/opt/pw-browsers/chromium pnpm test`, `pnpm build`, and `PLAYWRIGHT_CHROMIUM_PATH=/opt/pw-browsers/chromium pnpm e2e`.

## Files to create / modify
| File | Change | Required because |
|---|---|---|
| `src/features/users/api/queries.ts` | (1) Add the exported type `UsersSearchBody = NonNullable<paths['/api/v1/users/search']['post']['requestBody']>['content']['application/json']`, imported as `type paths` from `@/api`. (2) Add the exported helper `toUsersSearchBody(params: ListParams): UsersSearchBody`. It destructures `{limit, offset, email, status}` explicitly, always sends `limit` and `offset`, sends `email` + `email_match: 'contains'` only when `email` is set, and sends `status` only when set. It never sends null, `include`, `app` or `role_id`. (3) In `usersListQueryOptions`, use `api.POST('/api/v1/users/search', { body: toUsersSearchBody(params), signal })` with the return type `Promise<components['schemas']['Page_UserRead_']>`, like the picker. Keep `queryKey` and `placeholderData` unchanged. (4) Update the doc comment on `toUsersListParams` (l.76-80), which says "`GET /api/v1/users` params", and add a short R5 note to `usersKeys.list` like the one on `picker`. | AC1. R2: typed from the generated schema, and only `src/api` does HTTP. R5. |
| `src/lib/permissions/registry.ts` | l.82: change `'/_authenticated/users/'` to `perm('admin:users:read', 'POST /api/v1/users/search')`. | The route's documented operation must be the one the screen calls (R4). `registry.test.ts` drift-checks it against `x-permission`, which is `admin:users:read`, as `users.search` already shows. |
| `src/routes/_authenticated/users/index.tsx` | Update the l.5 comment (`Mirrors GET /api/v1/users?status=&limit=&offset=`) to say that `page`, `pageSize` and `status` live in the URL and the list is `POST /api/v1/users/search`. Comment only. | Keeps the docs accurate. No behaviour change. |
| `docs/adr/0005-server-side-tables.md` | Append `## Amendment (PAN-042)`, 3–4 bullets: (1) a list filter that can hold an email or other PII is sent in a `POST` search body (`POST /api/v1/users/search`), never as a query parameter, and the list uses POST even with no filter, so there is one code path; (2) this resolves the Consequences follow-up about the email in the query string; (3) the query key may hold the filter in memory only (no persister, no `meta` echo, cleared on auth change); (4) test fakes do not serve the old GET list, so a regression fails loudly. Leave the original text as is (amendment style, as for PAN-029). | Rule 7: the pattern outlives this ticket. PAN-040 (app and role filters) and later PII filters follow it. |
| `src/features/users/api/queries.test.tsx` | Replace the `usersListQueryOptions sends limit/offset/email/status …` test, and add the body and drift tests listed under Tests. | R8, AC1. |
| `src/features/users/components/users-table.test.tsx` | (1) Replace `listCalls`/`lastListUrl` with a local `listServer(respond?)` wrapper around `fakeApi`. It records the parsed body of each `POST /api/v1/users/search` into `bodies: Record<string, unknown>[]`, using `await req.clone().json()` inside an async handler, so polls stay synchronous. (2) Migrate the offset, email and status tests to the bodies. (3) Rewrite `typed email never reaches the URL search` as the probe test. (4) Add the 422, network and "never GET /api/v1/users" tests. | AC1–AC3. |
| `src/features/users/components/users-detail-sheet.test.tsx` | l.34: serve the list on `req.method === 'POST' && path === '/api/v1/users/search'` instead of `path === '/api/v1/users'`. The `Respond` signature stays the same. | AC2. Otherwise the table gets the `respond(path)` fallback and the tests break. |
| `src/features/users/components/users-status-dialog.test.tsx` | l.73-76: `lists` matches `r.method === 'POST' && pathname === '/api/v1/users/search'`. `server()` already answers any non-PATCH with the page, so it needs no change. | AC2. Otherwise refetch-count assertions stay at 0. |
| `src/features/users/components/assignment-test-data.ts` | (1) Delete the stale `if (p === '/api/v1/users')` GET branch (l.134-143). (2) In the `isSearch` branch, mirror the API: return 422 `email_required` only when `email_match` is set and `email` is not (`!body.email && body.email_match`). Without either, filter on nothing. Also apply `body.status` when present. (3) Update the `users` option doc (l.80), which says "GET list: substring". | AC4 spirit: fakes must not serve the old GET and must match the contract. No current test depends on the old 422-on-no-email rule: the picker always sends an email, and `role-assign-dialog.test.tsx:766` injects its 422 via `over`. |
| `e2e/support/fake-api.ts` | Replace `'GET /api/v1/users'` (l.402-416) with `'POST /api/v1/users/search': ({ body }) => …`. Validate like the API: the body must be an object with keys only from `email, email_match, status, app, role_id, include, limit, offset`; `email`, if present, a string of 1–254 characters; `email_match` in `exact\|contains`; `status` in `active\|disabled`; `limit` an integer 1–100; `offset` an integer ≥ 0. Otherwise return `invalid()`. `email_match` without `email` returns 422 `{code:'unprocessable', details:[{field:'email_match', reason:'email_required'}]}`. Filter `USERS` by email (`exact`: trimmed and lower-cased equality; otherwise case-insensitive contains) and by `status`. Paginate with the existing `page()`, passing `new URLSearchParams({limit: String(b.limit ?? 20), offset: String(b.offset ?? 0)})`. Do not keep a GET handler. | AC4. |
| `e2e/pages.e2e.ts` | (1) In `users: server-side email filter …` (l.109-143): wait for a `POST` request to `/api/v1/users/search` whose `postDataJSON()` has `email === 'bob'` and `email_match === 'contains'`. Assert exactly one `api.calls` entry with `method === 'POST'`, that path, and body `{limit, offset:0, email:'bob', email_match:'contains'}` (`limit` taken as observed: the table default 10). Assert that no call has `bob` in `path` or any query value, and that `page.url()` does not contain `bob`. (2) In role-assignments (l.446, 527-534): remove `; no email in a request URL other than /users?email=` from the title (replace it with `; no email in any request URL`), and drop the `c.path === '/api/v1/users' \|\|` exemption. | AC4. |
| `e2e/support/fixtures.ts` | In the auto `noStrayRequests` fixture, collect `page.on('request', r => urls.push(r.url()))` and `page.on('framenavigated', f => { if (f === page.mainFrame()) urls.push(f.url()) })`. After `provide()`, add `expect(leaks, 'email-like value in a request or page URL').toEqual([])`. `leaks` holds every URL from `urls` whose raw or `decodeURIComponent`d form contains `@` or matches `/%40/i`, plus every `api.calls` entry whose `path` or any query value contains `@`. | AC4 ("a test asserts no email appears in any request URL"), covering the whole e2e run, every test. |

No other files. In particular `users-table.tsx`, `data-table/*`, `use-table-url-state.ts`, `src/api/*` and `docs/spec-v1.md` are not touched (see Assumptions for why).

## Tests to write
| Test (file › name) | Covers |
|---|---|
| `queries.test.tsx › usersListQueryOptions: POST /api/v1/users/search with the JSON body; empty query string; returns the Page` | AC1. Use `{limit:10, offset:20, email:'a@b.c', status:'disabled'}`. Assert method `POST`, pathname `/api/v1/users/search`, `new URL(url).search === ''`, URL contains neither `a@b.c` nor `%40`, `await seen[0].json()` toEqual `{limit:10, offset:20, email:'a@b.c', email_match:'contains', status:'disabled'}`, `data` equals the page, `options.queryKey` equals `usersKeys.list(params)`, and `placeholderData === keepPreviousData`. |
| `queries.test.tsx › toUsersSearchBody: no email -> no email/email_match keys; status only when set; never null` | AC1, and guards against 422 `email_required`. Cases: `{limit,offset}` gives exactly `{limit,offset}`; status only adds `status` and no `email_match`; email adds `email` + `email_match:'contains'`; `Object.values(body)` contains no `null` or `undefined`. |
| `queries.test.tsx › drift: toUsersSearchBody keys are UserSearch properties; email_match 'contains' is in the enum` | R2 drift. Read `openapi.json` `paths['/api/v1/users/search'].post.requestBody…schema.properties` and assert every key of a full body is a property, and that `'contains'` is in the `email_match` enum. |
| `users-table.test.tsx › next page sends offset 10 in the POST body and updates ?page` | AC2 (paging), migrated. Poll `bodies.map(b => b.offset)` to contain `10`. |
| `users-table.test.tsx › typed email is debounced, trimmed and sent in the body with email_match contains, and resets the page` | AC1/AC2, migrated. Poll `bodies.map(b => [b.email, b.email_match])` toEqual `[[undefined, undefined], ['bob','contains']]`. |
| `users-table.test.tsx › one status sends status disabled in the body; both statuses send none` | AC2, migrated. Assert on the last body's `status`, and that the `status` key is absent after both are selected. |
| `users-table.test.tsx › no email in any request URL or in the router search (probe email, then status and page change)` | AC1/R5, replacing `typed email never reaches the URL search`. Fill `zq-probe@leak.test` and wait for a body with that email. Then select status Disabled. Use a server answering `total: 25`, then go to the next page. Then assert: every `seen` URL, raw and `decodeURIComponent`d, contains none of `zq-probe`, `@`, `%40`; the `search` test-id text contains neither `zq-probe` nor `email`; and `window.location.href` does not contain `zq-probe`. |
| `users-table.test.tsx › the list never sends GET /api/v1/users` | AC1. After rows render and one email search, `seen.filter(r => r.method === 'GET' && pathname === '/api/v1/users')` has length 0, and every list call is `POST /api/v1/users/search`. |
| `users-table.test.tsx › 422 email_required shows the fixed error alert, never the server text or details` | AC3. Handler returns `apiError(422, 'unprocessable', [{field:'email_match', reason:'email_required', value:'zq-probe@leak.test'}])`. Assert `role=alert` has "Couldn't load users." and the page contains neither `server text` nor `zq-probe` (no email typed in this test). |
| `users-table.test.tsx › 422 validation_error shows the fixed error alert` | AC3 (other 422). |
| `users-table.test.tsx › network failure shows the error alert and Retry recovers` | AC3. The handler first throws `new TypeError('Failed to fetch')` (rejecting fetch), then returns the page. Assert the alert, click Retry, and expect rows. |
| `e2e/pages.e2e.ts › users: server-side email filter …` (updated) | AC4/AC1/AC2 end-to-end on the POST. |
| `e2e/pages.e2e.ts › role assignments: … no email in any request URL` (updated title and assertion) | AC4. |
| `e2e/support/fixtures.ts › noStrayRequests` (new assertion, runs for every e2e test) | AC4, "no email in any request URL" across the whole run. |

The existing 403 tests (`403 renders ForbiddenPanel …`, `403 on refetch …`, `list 403 surfaces ApiError 403`) remain and now exercise the POST. They are not rewritten.

## Approach
1. **queries.ts.** Add `UsersSearchBody` and `toUsersSearchBody`, and switch `usersListQueryOptions` to `POST /api/v1/users/search` with `signal` and the `Page_UserRead_` return annotation. The `anyOf` response type would otherwise break `q.data.items`.
   - Keep `ListParams`, `toUsersListParams`, `usersKeys.list` and `keepPreviousData` unchanged, so paging placeholders, `ensurePageInRange` and the `usersKeys.all` invalidation from `useSetUserStatusMutation` keep working.
   - R2: only `src/api`'s client does HTTP, and the body type comes from the generated `paths`.
   - R5: the email is in the body only.
2. **Registry and route comment.** Update the endpoint string. `registry.test.ts` verifies it against `x-permission` (R4: `admin:users:read` unchanged).
3. **Unit fakes.** Migrate `users-table.test.tsx`, `users-detail-sheet.test.tsx`, `users-status-dialog.test.tsx` and `assignment-test-data.ts` to the POST.
   - The list and picker now share the path. The table tests never open the picker, so path + method is enough there.
   - `assignmentsServer` is used only by dialog, sheet and holder tests that never render `UsersTable`. Removing its GET branch only removes dead code.
4. **New unit tests** (see Tests). Run `rg -n "'/api/v1/users'" src e2e` afterwards and fix any remaining list predicate.
5. **e2e.** Update the fake API (POST handler, no GET), the users and role-assignments tests, and the fixture-wide leak check.
   - Run `PLAYWRIGHT_CHROMIUM_PATH=/opt/pw-browsers/chromium pnpm e2e`. The webServer builds `dist-e2e` itself.
   - If the fixture-wide `@` check flags a non-API, non-email URL (for example a built asset name containing `@`), narrow that part to "contains any e2e fake email or the `e2e.test` domain", keep the `api.calls` `@` check strict, and record why in impl-log.
6. **ADR 0005 amendment** (short).
7. Run all gate checks (R8) and `pnpm format`.

Rules:
- R1: no API change needed. The endpoint exists (USR-28).
- R3: unaffected.
- R6: no rendering of API data as HTML.
- R7: no UI, layout or toolbar change.
- R9: not affected. The list is a read, and POST here is not a mutation, so it stays in `queryOptions`, never `useMutation`.
- R10: no markup change.

## Specialist input used
Adopted:
- **api-platform-engineer:**
  - recs 1, 2, 4, 5, 7, 8: body rules; typed body; helper migration; 403, network and 422 tests; doc comments; explicit `email_match: 'contains'`.
  - Rec 3: whole-run URL check (open question 1 → whole run).
  - Open question 3 (401 replay of POST bodies): the token refresh lives in `@mmlabs/auth-client`'s `bearerFetch` (`src/api/client.ts:46-48`). The PAN-035 picker already sends `POST /users/search` through the same path. Nothing in `src/api` replays requests. No change, recorded as an assumption.
- **frontend-developer:** hook shape, `Page_UserRead_` annotation, key unchanged, test migrations (with bodies recorded in a local wrapper rather than changing `src/test-utils/api.ts`), drift test, removal of the e2e GET handler (open question 3 → remove), e2e rewrites. Open question 5: confirmed by grep that only `users-table`, `users-detail-sheet` and `users-status-dialog` tests render `UsersTable`, and none of them opens the picker.
- **appsec-engineer:**
  - Rec 1: always POST (open question 1 → yes).
  - Recs 2, 4, 5, 6: fixed error copy; the probe test checks URLs, the router search and `location`, also after status and page changes; 422 with details echoing the probe.
  - Rec 7: fail loudly on the old path; leak check over page requests and navigations, folded into the auto fixture instead of a per-test helper so every test is covered.
  - Open question 2: ADR 0005 amendment → yes.

Rejected or deferred:
- **Short `gcTime` for list queries holding an email** (api rec 6, frontend open question 1, appsec rec 3 option): deferred to a follow-up.
  - The appsec consult rates the current behaviour acceptable (in-memory only, cleared on auth change, devtools dev-only).
  - The email was already in the list key before this ticket, and the ticket is about URLs (R7).
- **Adding `email_match` to the list key** (appsec rec 3): rejected. The list key `['users','list',…]` and the picker key `['users','picker',…]` cannot collide, and changing the key shape would churn tests for no gain.
- **`maxLength={254}` on the filter input** (appsec rec 2): deferred to a follow-up. It needs a change to the shared `DataTableToolbar`. A longer value already ends in a 422, which AC3 makes visible.
- **Showing the 422 reason or different copy, or hiding Retry** (frontend open question 2, appsec rec 4): rejected. The existing fixed "Couldn't load users." alert satisfies AC3, shows no server text, and keeps `users-table.tsx` unchanged. The UI never sends an empty email or a bare `email_match`, so a 422 is not user-reachable in normal use.
- **History noise from `navigate` pushes per keystroke** (appsec open question 3): follow-up. It is not an R5 issue and is outside this ticket.

## Assumptions
- `PAN-041` is DONE (`work/backlog.md:62`), and the snapshot in `src/api/openapi.json` already holds `POST /api/v1/users/search` with `x-permission: admin:users:read`. The picker's drift test and `users.search` in the registry prove this.
- The 401 refresh and replay path is owned by `@mmlabs/auth-client` (`bearerFetch`) and already handles POST for the PAN-035 picker. This ticket does not change it.
- The list request timeout changes from 15 s (GET) to 30 s (non-GET) through `createApiClient`'s `timedFetch`. This is acceptable for a list and needs no code change.
- Status 411, 413 and 415 are not user-reachable: openapi-fetch sends a JSON body with Content-Type and a body under 1 KiB. If they ever occur, `errorFromResponse` falls back to the generic `http_error`, and the table shows its fixed error alert.
- TanStack Query retries a failed list POST (default 3 outside tests). This is safe because the endpoint is read-only and writes no audit entry.
- Follow-ups (not in this diff; the implementer lists them in impl-log):
  1. Short `gcTime` for the users list query when an email filter is set.
  2. `maxLength` 254 on the users email filter input (shared toolbar).
  3. `use-table-url-state` pushes a history entry per filter keystroke. Consider `replace`.
  4. `docs/spec-v1.md` §5.2 l.40 and the l.73 API table still name `GET /api/v1/users` for the list. Update the wording to `POST /api/v1/users/search` via `/idea` or product-manager. This is the spec's API description, not a scope conflict.
  5. PAN-040 (app and role filters) must extend `toUsersSearchBody`, not reintroduce the GET.

## Blocking questions
None

## Split proposal
None. The change is about 300 lines, mostly tests, on one existing screen.

## Screens
| Route | Permission | States (loading / empty / error / 403 / happy) | User actions → mutation | Invalidates |
|---|---|---|---|---|
| `/users` (unchanged UI) | `admin:users:read` (= `x-permission` of `POST /api/v1/users/search`) | Loading: "Loading users…" (`role=status`). Empty: "No users yet." or "No users match these filters.". Error (422 incl. `email_required`, 5xx, network, timeout): fixed "Couldn't load users." + Retry (`role=alert`), never the server message or details. 403: `ForbiddenPanel` (ADR 0004), and the table is hidden. Happy: rows, paging with `keepPreviousData`. | Typing in the email filter (debounced 300 ms) or changing status or page issues a new `POST /users/search` read (not a mutation). Enable and Disable are unchanged (`PATCH /users/{id}`, confirm dialog, R9). | Unchanged: the status mutation invalidates `usersKeys.all`, which covers `['users','list',…]`. |

## API calls used
| Method | Path | Params / body | Response type (generated schema) | Error codes handled | org-admin-api ticket |
|---|---|---|---|---|---|
| POST | `/api/v1/users/search` | Body (`UserSearch`, via `paths[…]['post']['requestBody']`): `limit` (1–100, always), `offset` (≥0, always), `email` (trimmed, 1–254, only when non-empty) + `email_match: 'contains'` (only with `email`), `status` (`active`\|`disabled`, only when exactly one is selected). Never `include`, `app` or `role_id`. No query string. `signal` passed. | `components['schemas']['Page_UserRead_']` (annotated; the operation's 200 is `Page_UserWithAccessRead_ \| Page_UserRead_`) | 403 → ForbiddenPanel. 422 `validation_error` / `unprocessable` (`email_required`, …) → fixed error alert. 401 → auth library and gate (unchanged). 411/413/415/5xx/network/timeout → fixed error alert. | USR-28 (merged) |
| GET | `/api/v1/users` | No longer called by the UI. It still exists in the API; `openapi-snapshot.test.ts:39` keeps asserting its params. | — | — | USR-01b |
