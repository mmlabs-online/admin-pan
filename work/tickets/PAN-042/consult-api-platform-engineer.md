# PAN-042 consult: api-platform-engineer (read-only)

## Findings
- Contract: `POST /api/v1/users/search` (`app/modules/users/router.py:180`) takes the same filters as `GET /users`. It answers 200 with the same `Page<UserRead>` (`Page[UserWithAccessRead]` only when `include=access` is sent). It requires `admin:users:read`, the same permission as the GET. It is read-only and writes no audit entry.
- Body is `UserSearch` (`schemas.py:36`) with `extra="forbid"`. Fields: `email` (1–254), `email_match` (`exact` | `contains`, default contains), `status`, `app`, `role_id`, `include`, `limit` (1–100), `offset` (≥0).
- Extra error codes beyond the GET: 411 (Content-Length required), 413 (body over 4 KiB), 415 (Content-Type must be application/json). 422 is `validation_error` (body shape) or `unprocessable` with reasons `email_required`, `unknown_app`, `unknown_role`, `role_not_in_app`.
- `email_match` without `email` returns 422 `email_required`. An empty `email` also returns 422 (`min_length=1`), the same as the GET.
- PAN-035 already uses this endpoint in `src/features/users/api/queries.ts` (`userPickerQueryOptions`: `api.POST('/api/v1/users/search', { body, signal })`, then `unwrap`). The generated types in `schema.d.ts` and the snapshot drift test (`openapi-snapshot.test.ts`) already cover the endpoint.
- The change in this repo is small. In `queries.ts`, `usersListQueryOptions` switches from `api.GET('/api/v1/users', { params: { query } })` to `api.POST('/api/v1/users/search', { body, signal })`. `toUsersListParams` can stay as is, because its output already has the body field names. `users-table.tsx` needs no change. `usersKeys.list` and the invalidations (`usersKeys.all`) are unaffected.
- Permission registry: `src/lib/permissions/registry.ts:82` documents the route as `GET /api/v1/users`. `users.search` already exists at line 120. Update the route's documented endpoint string.
- Tests and fakes that match the list by `GET` and path `/api/v1/users` and will break or go stale:
  - `users-table.test.tsx`: `listCalls` (line 80), the `?offset`/`email` URL assertions (lines 183–211), and the "sent as email=" test (line 188).
  - `queries.test.tsx`: lines 81–92 and 211. `openapi-snapshot.test.ts:39` asserts the GET params and can stay.
  - `users-detail-sheet.test.tsx:34`, `users-status-dialog.test.tsx:75`, `assignment-test-data.ts:134` (the fake handler; `:71` already matches the search POST).
  - `e2e/support/fake-api.ts:402` (`'GET /api/v1/users'`).
  - `e2e/pages.e2e.ts`: lines 122–130 (the `query.get('email')` fragment check), 446 (title says "other than /users?email="), and 530.

## Recommendations
1. (AC1) Build the body like this:
   - Send `email` and `email_match: 'contains'` only when the trimmed email is non-empty.
   - Never send `email_match` without `email`, because it is a 422.
   - Always send `limit` and `offset`, and `status` only when exactly one is selected (same rule as today).
   - Do not send `include`, `app` or `role_id`. The table doesn't use them. This also keeps the response type `Page_UserRead_`.
2. (AC1) Prefer a typed body (`components['schemas']['UserSearch']`, or whatever the generated name is) over a hand-written type. Keep `ListParams` as the body shape, or make it an alias. Only `src/api/` makes HTTP calls (R2), and this stays in the existing query-options file via `getApi()`.
3. (AC1, R5) Put a request-level assertion in the test:
   - Make the fake handler record every request URL.
   - Assert that no URL in the run (list, picker, e2e) contains `@` or `%40`, and no `email=`.
   - Assert the list request's method, pathname, empty `search` and JSON body (including `email_match: 'contains'` and that `email_match` is absent when the box is empty).
   - Extend the e2e title and assertion at line 446 to "no email in any request URL". Drop the allowance for `/users?email=`.
4. (AC2) Migrate the shared test helpers once: make `assignment-test-data.ts`, `listCalls` in `users-table.test.tsx` and `e2e/support/fake-api.ts` answer `POST /api/v1/users/search`. Parse the filters from the JSON body (`status`, `email` contains, `limit`, `offset`) instead of the query string. Keep the existing paging, filter and state assertions, reading the body via `await req.clone().json()`.
5. (AC3) Error handling:
   - 422 `email_required` is nearly unreachable from the UI if email is omitted when empty, but test it anyway. Show the API message via the existing error path.
   - 403 and network errors are handled by the existing table error state. Add a test for each on the POST.
   - 413 and 415 are not user-reachable (the body is tiny and JSON), so no UI is needed. If the client's error parser doesn't cope with non-envelope 411/413/415 bodies, check it falls back to a generic message.
6. (R5) The typed email is in the TanStack Query key in memory. The picker already limits this with `gcTime: PICKER_GC_TIME_MS`, and the list key already carried the email before. Consider a short `gcTime` on the list query too when an email is present. This is optional hardening, so record it as a follow-up if the planner prefers to stay in scope (R7).
7. Update the doc comments: `queries.ts:77` ("`GET /api/v1/users`"), `routes/_authenticated/users/index.tsx:5`, the `registry.ts:82` documented endpoint, and the ADR 0005 / spec §5.2 wording if they mention the GET. Don't edit the spec unless the planner says so.
8. Default `email_match` is `contains` server-side, but send it explicitly as the ticket says. It makes the body self-documenting and protects against a default change.

## Risks
- POST used for a read: the TanStack Query cache and `keepPreviousData` still work, because queryFn is independent of the HTTP verb. Make sure no retry or auth-refresh code in `src/api/` assumes only idempotent GETs are retried. Check the client's 401-retry path replays a POST body (a consumed `Request` body can't be re-read). PAN-035 already runs POST through the same client, but verify the retry on the list path.
- The `AbortSignal` must be passed (as the picker does) so superseded debounced searches are cancelled.
- Missing the test helper migration (item 4) will fail many unrelated tests that filter by `GET /api/v1/users`. Grep for `/api/v1/users'` and `'GET /api/v1/users'` after the change.
- Body cap 4 KiB: fine for email ≤254 chars plus small fields.
- Server access logs: the email is now in the body, not logged. No contract change on the API side is needed.

## Open questions
- Should the e2e "no email in any URL" check cover the whole run via a request listener, or only the role-assignments flow? Recommend the whole run.
- Is the optional short `gcTime` for list queries holding an email in scope (item 6), or a follow-up?
- Does the existing client retry/refresh path on 401 replay POST bodies correctly? Needs a quick check of `src/api/` by the planner.

No API change is needed in org-admin-api.
