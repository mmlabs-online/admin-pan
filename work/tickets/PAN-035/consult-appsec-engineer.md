## appsec consult: PAN-035 (user picker on `POST /users/search`, exact email)

The change is a clear security improvement and should go ahead. Nothing blocks it. The points below are what the plan needs to pin down.

Files I read:
- `/home/user/admin-pan/src/features/users/api/queries.ts`
- `/home/user/admin-pan/src/features/users/components/assign-pickers.tsx`
- `/home/user/admin-pan/src/lib/query-client.ts`
- `/home/user/admin-pan/src/routes/__root.tsx`
- `/home/user/admin-pan/src/lib/permissions/permission-refresh.ts`
- `/home/user/admin-pan/src/routes/_authenticated/users/index.tsx`
- org-admin-api (main 1b0f03e): `app/modules/users/{router,schemas,service}.py`, `app/core/errors.py`, `docs/identity-architecture.md` D43

### Findings

1. **The email is in an API URL today (R5).**
   - `userPickerQueryOptions` (queries.ts:141-157) sends `GET /api/v1/users?email=<typed>&limit=10&offset=0`.
   - The browser never shows that URL (the picker keeps the term in component state), but the email still reaches the Cloudflare and nginx/uvicorn access logs on the API side and any proxy logs.
   - Moving it into a JSON body fixes this, which is the reason D43 exists.

2. **Substring matching is a wrong-account risk, and exact matching removes it.**
   - Today, typing `an@acme.io` also returns `joan@acme.io` and `an@acme.io.evil`, up to 10 rows, and staff must pick one before granting a role, possibly an admin role.
   - Exact matching on the API side is `email.strip().lower()` compared with CITEXT equality, returning 0 or 1 item and never 404 (service.py:96-97, auth/service.py:39-40). The only possible result is the account typed, after the same normalisation sign-up uses.
   - Look-alike emails (a Cyrillic `а` in place of `a`) are not normalised away, but exact matching makes that safer: a typed Latin address will not match a look-alike account.

3. **Exact matching creates no new way to probe which accounts exist.**
   - The endpoint needs Bearer `admin:users:read`. Anyone holding that permission can already list every user with `GET /users` or `contains`.
   - Exact matching reveals strictly less than substring matching, so it narrows what one query shows.
   - "No account with this email" for an admin reader is not a new leak. No extra masking is needed.

4. **The existing "never auto-pick" safeguards still hold, and must not be "simplified".** `PickList` (assign-pickers.tsx:47-229) already:
   - shows results only for the submitted term;
   - clears both the term and the selection on every keystroke;
   - hides placeholder data;
   - requires an explicit Choose click.

   With 0 or 1 results it is tempting to auto-select the single match. That must not happen: a slow or stale response could then be chosen without anyone acting. Keep the Choose button.

5. **The API does not echo the email back in error bodies.**
   - The validation handler returns only `type`, `loc` and `msg` (errors.py:217), with no `input`.
   - The 422 `email_required` reason never contains the value either.
   - So an `ApiError` (or its `details`) held in query state does not carry the email.

6. **The email sitting in the query key, devtools and memory is acceptable; it is not a URL/log leak.**
   - Today the key is `['users','picker',{email,limit,offset}]` (queries.ts:49-54). Query keys live only in JS memory.
   - Nothing in the repo persists or broadcasts the cache: no `persistQueryClient`, no broadcast, no analytics or Sentry.
   - `createPermissionRefresher` reads the key but never logs it.
   - `ReactQueryDevtools` only renders when `MODE === 'development'`, and the package is a no-op in production builds.
   - The result rows hold the email anyway, as does the input's own state, so hashing the key would add async complexity without removing the email from memory.

7. **Cache clearing on auth change is already in place and does not depend on this change.**
   - `clearOnAuthChange` runs `cancelQueries()` and then `clear()` on every auth event (query-client.ts:27-35).
   - `PICKER_GC_TIME_MS = 5_000` drops picker entries shortly after the dialog closes.
   - Keeping the key under `usersKeys.all` also means a user status change (`useSetUserStatusMutation`) refreshes a cached picker result.

8. **Input length is not capped.** The user picker passes no `maxLength`, while the org picker uses 100. The API caps `email` at 254 characters, so a longer paste gets a 422 `validation_error`.

9. **The API types for `/users/search` are missing.** `src/api/schema.d.ts` and `src/api/openapi.json` have no entry for it. The response is declared as a union, `Page[UserWithAccessRead] | Page[UserRead]`.

### Recommendations

1. **Request.**
   - Call `api.POST('/api/v1/users/search', { body: { email, email_match: 'exact', limit: PICKER_PAGE_SIZE, offset: 0 }, signal })`.
   - Send no `include`, no `status` and no query params.
   - The body must stay under 4 KiB. Leave Content-Type and Content-Length to fetch and openapi-fetch (the API returns 411/415 otherwise).
   - Keep `cache: 'no-store'` and `credentials: 'omit'` from the shared client.
   - `PICKER_PAGE_SIZE` can stay 10 or become 1. Either is fine, since exact matching returns at most 1.

2. **Query key.**
   - Keep the email in the key, e.g. `['users','picker',{ email, match: 'exact' }]`, so caching stays correct and the exhaustive-deps lint rule passes.
   - Update the comment at queries.ts:48 to say why this is allowed: memory only, never in a URL, a log or a persisted store, bounded by `gcTime` and cleared on auth change.
   - Do not add a persister, a `meta` that echoes the email, or any logging of `queryKey` or `query.queryHash` in the `QueryCache.onError` path.

3. **Copy.**
   - Show "No account with this email" when there are 0 items.
   - Show the single row with email, display name, status and the 8-character id, plus the explicit Choose button.
   - Remove the "More than N … Refine the search" branch for users, or make it unreachable. Keep it for organizations.
   - Change the comment "substring search, 10 results" in assign-pickers.tsx:245.

4. **422 handling.** For a 422 (`validation_error`, or `unprocessable` with reason `email_required`), show fixed copy such as "Enter a valid email address (up to 254 characters)". Never render `error.message` or `details`.

5. **Input.**
   - Add `maxLength={254}` to the user picker.
   - Optionally use `type='email'` with `inputMode='email'`, but do not rely on browser validation.
   - Keep trimming before submit. The API lower-cases, so the UI need not, though lower-casing as well is harmless.

6. **Types.**
   - Refresh the `openapi.json` / `schema.d.ts` fragment for `POST /api/v1/users/search` from org-admin-api main 1b0f03e (R2).
   - Because there is no `include`, narrow the response to the `UserRead` page with a type guard or by reading only `UserRead` fields. Do not use a hand-written type or an `as` cast that hides the union.

7. **Tests (Vitest, API mocked at the network layer).**
   - Assert method `POST`, path `/api/v1/users/search` and the exact JSON body.
   - Assert that the request URL contains neither the email nor `@` / `%40`, and has no query string. This is the R5 regression guard.
   - Cover the 1-item state (a Choose button is required and nothing is auto-selected), the 0-item state with "No account with this email", and 422 showing the fixed copy.
   - Keep the existing tests that typing clears the selection and that an old term's result is never shown.
   - Optional: a test that `clearOnAuthChange` removes the `['users','picker',…]` entry.

### Risks

1. **Behaviour change for staff.** Partial emails no longer find anyone. That is intended, but the label "Find a user by email" should make clear the full email is needed, for example "Enter the user's full email".
2. **Union response type.** If the implementer casts the union carelessly, a later `include` addition could silently change the shape. A type guard limits this.
3. **Generic error copy.** The API returns 411, 413 and 415 as errors. They should fall into the generic "Couldn't search." branch; check that `queryView` does not show the API message for them.
4. **Logs still carry other emails in the body.** POST bodies are not normally access-logged, so the remaining risk is only on the API side if it logs bodies. That is for org-admin-api to handle, not here.

### Open questions

1. Should the picker keep a fallback to `contains` (for example a "partial match" toggle)? I recommend not: the owner asked for exact matching, and `contains` brings back the wrong-account risk.
2. Should `PICKER_PAGE_SIZE` for users drop to 1? This is cosmetic, so it is the planner's call.

### Follow-ups (out of scope, R7)

1. **Users list search still sends the email in a query string.** `toUsersListParams` → `usersListQueryOptions` (queries.ts:63-95) calls `GET /api/v1/users?email=<substring>`. The browser URL is already clean (routes/_authenticated/users/index.tsx:6, ADR 0005), but the API URL is not. It should move to `POST /users/search` with `email_match: 'contains'`. Propose this as a PAN ticket.
2. **No other place sends emails in a query string.** I checked:
   - audit-log search: enums, uuids and days only (`features/audit-log/data/search.ts:18`);
   - the apps and roles query keys and params: comments already say ids and paging only;
   - organization list `q`: name or slug.
3. **org-admin-api access-log stripping.** D43 already lists stripping query strings from the access log as a separate ticket on the API side. That ticket should also cover Cloudflare and nginx logs for the `GET /users?email=` path that remains until follow-up 1 is done.
4. **Look-alike email warning (optional).** The picker could visibly flag non-ASCII characters in a matched email before a role is granted. This is UX hardening that would apply to all user labels.
