# PAN-042 consult: frontend-developer (read-only)

Scope: users list query hook, URL state, caching, tests and e2e. The agent ran nothing.

## Findings

1. **Current hook.** `usersListQueryOptions` in `src/features/users/api/queries.ts` (l.99-112) calls `api.GET('/api/v1/users', { params: { query: params } })`. The key comes from `usersKeys.list(params)`, which already includes `email` and `status` and omits empty values. It uses `placeholderData: keepPreviousData`.
2. **Generated types already cover the body.** `POST /api/v1/users/search` is typed in `src/api/schema.d.ts` and `openapi.json` l.21753+. The body (`UserSearch`) has `additionalProperties: false` and these fields:
   - `email`: minLength 1, maxLength 254, nullable.
   - `email_match`: `exact` or `contains`, nullable. The description says "Requires `email`".
   - `status`: `active` or `disabled`, nullable.
   - `limit`: 1-100.
   - `offset`: 0 or more.
   - `app`, `role_id`, `include`.

   The 200 response is `anyOf [Page_UserWithAccessRead_, Page_UserRead_]`. The picker (l.162-165) works around this with an explicit `Promise<components['schemas']['Page_UserRead_']>` return type. The list hook needs the same, or `q.data.items` will not type-check.
3. **Search state is already PII-safe (ADR 0005).** The typed email stays in `useTableUrlState` local column-filter state. It is debounced 300 ms in `users-table.tsx` l.57-59, and `usersSearchSchema` drops `?email=`. Only `page`, `pageSize` and `status` are in the URL. No routing or URL-state change is needed.
4. **The email still reaches the cache key.** The list key holds the typed email in memory (R5 allows this). The picker already documents the pattern (key comment l.57-59, `gcTime: PICKER_GC_TIME_MS` = 5 s). The list uses the default `gcTime`, so emails typed into the filter persist in memory for the default window. `keepPreviousData` also keeps the previous page's data on screen.
5. **Server-side rules the UI must respect.**
   - An empty `email` gives 422 (minLength 1). `toUsersListParams` already trims and omits an empty email.
   - `email_match` without `email` gives 422 `email_required`. `email_match: 'contains'` must therefore be sent only together with `email`.
   - A status-only or unfiltered list sends neither field.
6. **Mixed methods under one path.** The list and the picker now share `POST /users/search`. Tests that identify list calls by `pathname === '/api/v1/users'` will break or become ambiguous. A call with `email_match: 'exact'` is the picker; anything else is the list.

## Recommendations

**Hook (AC1, AC2)**
- Replace the GET in `usersListQueryOptions` with `api.POST('/api/v1/users/search', { body, signal })`. Build the body in one helper from `ListParams`:
  - Always send `{ limit, offset }`.
  - If `email` is set, send `email` and `email_match: 'contains'`.
  - If `status` is set, send `status`.
  - Do not send null or empty values, because `additionalProperties: false`.
- Pin the return type to `Page_UserRead_` (see Finding 2).
- Keep `toUsersListParams`, `ListParams` and `usersKeys.list` unchanged. The key shape and invalidation (`usersKeys.all` in `useSetUserStatusMutation`) keep working.
- A POST in `queryFn` is fine for TanStack Query: it is a read and idempotent. `signal` cancels debounced overlaps. Retry and refetch-on-focus behave as before. Keep `queryKey` identical so `keepPreviousData` paging still works.
- Optional (R5 hardening): set `gcTime` on the list query only when `email` is present, using `PICKER_GC_TIME_MS` or a similar short value. Put that in the plan as a decision. It is cheap, but filtered lists then refetch on back-navigation.
- Update the doc comments (l.76-80, "GET /api/v1/users params").
- Update `src/lib/permissions/registry.ts` l.82 (`'GET /api/v1/users'`). The route still needs `admin:users:read`, and `users.search` already exists at l.120. Check whether a registry test pins the endpoint string.

**List states (AC2, AC3)**
- `users-table.tsx` needs no change.
- 403 goes through `queryView` to `ForbiddenPanel`, other errors to the error row, and 422 to the generic error row.
- AC3 says 422 (including `email_required`) must be shown. The generic "Couldn't load users." plus Retry satisfies this. Retrying a deterministic 422 is pointless but harmless.
- Ask the planner whether to surface the API message or reason for 422. If yes, reuse `firstReason`. Recommend not adding more, because R7 limits the diff.
- Never log or echo the body in errors. `ApiError` already holds no request data.

**Unit tests (`src/features/users/api/queries.test.tsx`, R8)**
- Update "usersListQueryOptions sends limit/offset/email/status" (l.81+). Assert:
  - method is POST and the path is `/api/v1/users/search`;
  - the URL has an empty search string;
  - the JSON body is exactly `{limit, offset, email, email_match: 'contains', status}`.
- Add cases for no email (no `email` and no `email_match` keys, no null values) and status only.
- The 403 case (l.207) stays valid.
- Add an openapi drift check like the picker's (l.186), e.g. that the body keys are a subset of `UserSearch.properties`.

**Table tests (`users-table.test.tsx`)**
- Change `listCalls` (l.79) to `method === 'POST' && pathname === '/api/v1/users/search'`.
- Read params from `await r.clone().json()` instead of `searchParams`. This affects:
  - the offset test, l.169-186 (`offset` 10);
  - the email test, l.188-200: expect `[undefined, 'bob']` for `email`, plus `email_match: 'contains'`;
  - the status test, l.219-230, which checks `status=disabled` on the URL: assert on the body instead; "both statuses" means the `status` key is absent;
  - the "never reaches the URL search" test, l.202-217: change `r.url.includes('email=...')` to check the body, and assert no seen request URL contains `alice` or `%40`.
- The `.poll` callbacks currently read synchronously. Either make them async, or have the test helper (`fakeApi`) record parsed bodies. Prefer the latter, in a shared helper.
- Add a test for 422 `email_required` and a generic 422 response showing the alert.
- Add a test that a network error (`fetch` rejecting) shows the alert. Check what the helper supports first.

**Other tests that match `/api/v1/users` by path**
- `users-status-dialog.test.tsx` l.75, `users-detail-sheet.test.tsx` l.34 and `assignment-test-data.ts` l.134 (`p === '/api/v1/users'`) serve or count the list. Switch them to the POST search endpoint.
- `assignment-test-data.ts` l.71 already has a picker predicate: POST to `/api/v1/users/search`. It must not match list calls. Add a distinct predicate that tells them apart by `email_match === 'exact'` vs absent/`contains`. The picker tests in `role-assign-dialog.test.tsx` (l.599, 691-860) filter by path only, so they would also count list calls. Verify before changing; possibly the dialog tests never render the table.
- Put the shared request-body parsing in one helper.

**E2E (AC4)**
- `e2e/support/fake-api.ts`: add `'POST /api/v1/users/search'`. `routes` handlers get `call.body` (already parsed) and `query`. Mirror the API:
  - Validate the body first: reject unknown keys, `email` empty or longer than 254, `email_match` without `email`, bad `status`, `limit` outside 1-100.
  - On a bad body return 422: `unprocessable` with `details: [{field:'email', reason:'email_required'}]` for the missing-email case, `validation_error` for a malformed body.
  - Filter `USERS` by `contains` (case-insensitive) or `exact` (trimmed, lowercased) email and by `status`.
  - Paginate with the existing `page()` helper (takes `URLSearchParams`): build one from the body, or add a small `pageBody(items, {limit, offset})`.
- Remove `'GET /api/v1/users'`: an unfaked `GET /users` then shows up in `api.unmatched` as `501 not_faked`, proving nothing still uses the old path. Check other e2e specs first (grep found only `pages.e2e.ts` l.122, 130, 530).
- `e2e/pages.e2e.ts` l.109-143, "users: server-side email filter":
  - It waits for `GET /api/v1/users?email=bob`. Wait instead for a POST to `/api/v1/users/search` whose `postDataJSON()` has `email === 'bob'` and `email_match === 'contains'`.
  - Assert against `api.calls` with `c.method === 'POST'`, `c.path`, `c.body`.
  - Assert no call has `bob` in `path` or `query`.
- `e2e/pages.e2e.ts` l.446 title and l.527-534 (role-assignments): remove the `c.path === '/api/v1/users' ||` exemption and the title text "no email in a request URL other than /users?email=". The assertion becomes "no `@` in any request path or query value, for every call". Rename the title to "no email in any request URL".
- Add the explicit AC4 test, preferably at the end of "users: server-side email filter": after typing a full email (`ada@people.e2e.test`), assert no call has `@`/`%40` in path or query and `api.unmatched` is empty; also `expect(page.url()).not.toContain('ada')`. Cover `contains` and email + `status` together.
- `e2e/pages.e2e.ts` l.437-443 (join-requests) and 599-605 (sessions) have similar scans that already pass without the exemption; leave them alone.

## Risks

- **Silent test drift.** Tests filtering by `pathname === '/api/v1/users'` will pass vacuously or poll forever once the endpoint moves. Update every use (grep list above).
- **Picker and list share one path.** Path-only predicates count both; distinguish by `email_match`.
- **`anyOf` response type.** Without the explicit `Page_UserRead_` annotation, `q.data.items` loses its `UserRead` type; typecheck fails or rows type as a union with `access`.
- **`contains` pairing.** `contains` is the previous GET default, so sending it explicitly is safe.
- **Cache retention of emails.** Mild R5 point (Finding 4); not new, but decide explicitly.
- **POST retries.** TanStack Query retries failed queries (default 3 with backoff); retrying a read POST is safe. Mutations are already `retry: false`. `testQueryClient()` appears to disable retries.
- **Permission registry string** (`GET /api/v1/users`) may be compared in a registry or drift test. Check before changing.

## Open questions

1. Short `gcTime` on the list query when an email filter is active (like the picker)? Recommend yes, cheap and consistent, though not required by the AC.
2. Should a 422 show the API reason (e.g. `email_required`), or is the generic error row enough? Recommend the generic row, since the UI never sends an empty email.
3. Remove `GET /api/v1/users` from the fake API? Recommend removing it.
4. `include: ['access']` out of scope? Yes; the table should not send it.
5. Do `users-detail-sheet.test.tsx` or `role-assign-dialog.test.tsx` render the table, so list and picker POSTs both appear in `seen`? Not read in full.
