**PAN-035 consult: user picker -> POST /users/search (read-only; nothing edited).**

## Findings

- `userPickerQueryOptions(email, api)` is at `src/features/users/api/queries.ts:138`. It calls `api.GET('/api/v1/users', { query: { email, limit: PICKER_PAGE_SIZE, offset: 0 } })`. The email is in the URL, and also in the key via `usersKeys.picker(email)` (lines 49-54, `{email, limit, offset}`). `gcTime` is `PICKER_GC_TIME_MS` (5s) and there is no `placeholderData`.
- The only consumer is `UserPicker` in `src/features/users/components/assign-pickers.tsx:228-269`. `role-assign-dialog.tsx` renders it. Nothing under `src/features/roles` calls the picker directly.
- `UserPicker` runs `useQuery({...userPickerQueryOptions(term ?? '', api), enabled: term !== null && !unavailable})`.
  - `term` is only set on an explicit Search click or Enter, and is trimmed and non-empty.
  - Typing clears `term` and the selection.
  - So there is no debounce, no auto-pick, and an empty email can never be sent. That already meets "never auto-picks" and the explicit-search UX. No debounce is needed, and adding one for an exact match would only cause extra requests.
- `PickList` (shared with `OrgPicker`) states:
  - Pending shows "Searching…".
  - A 403 shows `ForbiddenPanel`.
  - Any other error shows "Couldn't search." plus Retry. A 422 would currently fall into this generic branch.
  - Empty shows "No {noun} match." (`No users match.`).
  - More than 10 results shows "More than N users match. Refine the search." With `exact` the API returns 0 or 1 row (email is unique), so that branch is dead for users but still used by `OrgPicker`.
- `src/api/openapi.json` and `schema.d.ts` have no `/users/search` or `email_match` (grep of `src/api` found nothing). They must be refreshed first (`pnpm api:types`, script at `package.json:20`). R2 forbids hand-written types.
- Cache clearing on auth change is already global: `clearOnAuthChange` in `src/lib/query-client.ts:27` calls `cancelQueries()` then `clear()`. The ticket's "cleared as today" needs no code change, only a test if one is wanted.
- `queries.test.tsx:139` asserts a GET URL and will fail. `assignment-test-data.ts:102` fakes only `GET /api/v1/users` with `q.get('email')` substring matching.
  - A POST to `/api/v1/users/search` would fall through to the regex at line 113, `/users/([^/]+)`. It would treat "search" as a user id and return 404, which fails silently and misleadingly.
- `role-assign-dialog.test.tsx` has several users-path dependencies:
  - Lines 598 and 608 use `path(r)==='/api/v1/users'` and `searchOf(...).get('email')`.
  - Lines 680-681 hold the late response for `'an'` by looking at the query string.
  - Line 722 returns a 403 on `/api/v1/users`.
  - Lines 759-762 exempt `/api/v1/users` from the "no email in URL" check.
  - Line 711 searches 'bob' expecting a many-results message; the exact-match backend can't do that.

## Recommendations

1. **Types (AC 4).** Refresh `src/api/openapi.json` from org-admin-api main (1b0f03e or later) and run `pnpm api:types`. Check the request schema (`UserSearchRequest`-like) allows `email_match: 'exact' | 'contains'`, `limit` and `offset`. If `/openapi.json` has not been regenerated, record that as a blocker rather than hand-typing.
2. **Query function (AC 1).** Change it to:
   `unwrap(await api.POST('/api/v1/users/search', { body: { email, email_match: 'exact', limit: PICKER_PAGE_SIZE, offset: 0 }, signal }))`.
   - Keep `gcTime` and the absence of `placeholderData`.
   - Fix the doc comment (it still says substring).
   - Keep the `eslint-disable exhaustive-deps` as is.
3. **Query key (AC 3, R5).** The key never goes into a URL or log (no `queryKeyHashFn` logging), so keeping the email is defensible. It is only held in memory, gcTime is 5s, and `clear()` runs on auth change. The ticket wording, though, asks that the email not be in the key "in a form that ends up in URLs or logs".
   - Option A (smallest diff): keep `{ email, ... }` and update the comment to say it is memory-only. Add `email_match: 'exact'` to the key, because exact and contains must not share an entry.
   - Option B (stricter): key on a non-reversible digest. For example, SHA-256 of the lowercased, trimmed email via `crypto.subtle.digest` in a small async helper, or a per-dialog nonce. This forces async work or a state hook for a key that never leaves memory, so I'd skip it.
   - Recommend A. Also confirm that no error reporter or toast serialises `query.queryKey`. `refresh(error, query?.queryKey)` in `query-client.ts:51` receives the key, so check `createPermissionRefresher` and make sure it only inspects the key and doesn't log it.
   - The email is case-insensitively exact on the server. Normalise the key with `trim().toLowerCase()` so repeated searches share a cache entry. Send the trimmed original value in the body (the server decides case handling), or send the lowercased one only if the API contract says so.
4. **UX copy.** Because the match is exact:
   - Pass noun-specific empty copy so the user picker says "No account with this email." (AC 2). `PickList` currently hard-codes `No {noun} match.` Add an optional `emptyText` prop. `OrgPicker` keeps its default.
   - Change the label and doc to something like "Find a user by exact email" and add a hint "Enter the full email address."
   - The existing tests look the label up by `getByLabelText('Find a user by email')`. Either keep the label unchanged and put the hint in `aria-describedby`, or update the ~14 occurrences. Keeping the label is the cheaper option.
   - The "More than N" branch is harmless to keep.
5. **422 (AC 4).**
   - The API can return 422 for a malformed or empty email, or a too-long one.
   - In `UserPicker`, detect `isApiError(query.error, 422)` and show fixed copy, for example "Enter a complete, valid email address."
   - Never echo `msg` or `input` from the response (precedent: `src/lib/password-errors.ts`).
   - Because `PickList` owns the error branch, add an optional `errorText?: (error: unknown) => string | null` prop, or render the 422 text before delegating. With a 422 the Retry button is pointless, since retrying the same input fails the same way. Show the message with `role='alert'` and no Retry.
   - Optionally add a client-side check (zod email or a simple `@` test) in `search()` to avoid pointless 422s. The server stays authoritative. If you add one, give it its own inline error through the existing `error` prop style.
   - `shouldRetryQuery` already doesn't retry 4xx.
6. **Tests (AC 5).**
   - `queries.test.tsx`: replace the picker test. Assert `seen[0].method === 'POST'`, `new URL(url).pathname === '/api/v1/users/search'`, an empty `search` string (`new URL(url).search === ''`), and `await seen[0].json()` equal to `{ email:'ann', email_match:'exact', limit:10, offset:0 }`. Keep the `placeholderData` and `gcTime` assertions.
   - Add a key test: the key contains no raw-email query string. Also add a test that `clearOnAuthChange` leaves no `picker` queries (a small query-client test, if none exists).
   - `assignment-test-data.ts`: add a branch before the `/users/([^/]+)` regex for `path==='/api/v1/users/search' && req.method==='POST'`. Read the body with `await req.clone().json()` (so make that branch async and return a Promise). Filter `users` by case-insensitive equality of the email and honour limit/offset. Return 422 via `apiError(422, 'unprocessable', [{field:'email_match', reason:'email_required'}])` when the body has no email. Keep the old GET branch only if the Users list tests still use it, which they do (out-of-scope callers).
   - `role-assign-dialog.test.tsx`:
     - Line 598: `searches` becomes `seen.filter(r => path(r)==='/api/v1/users/search')`.
     - Line 608: assert `await bodyOf(searches()[0])` toEqual `{email:'ada', email_match:'exact', limit:10, offset:0}` and that the search URL has no query string.
     - Lines 618-619: typing 'ann' now returns nothing, because there is no 'ann@...' exact match. Search `ann@example.com` instead, and adapt the "one result is not auto-selected" test to a full email.
     - Lines 680-681: hold the late response by matching the body. Make the matcher async, or have `over` clone and read the JSON. Rename the terms to full emails.
     - Lines 701-716: the "No users match." test becomes "No account with this email." with a nonexistent full email. Drop the 12-user "Refine the search" case from the user picker, or move it to the org picker, which still supports it.
     - Line 722: change the 403 path to `/search`.
     - Lines 745-763: tighten. For every request including `/users/search`, assert `r.url` contains no `@` and no search term, and that the body, not the URL, carries the email. Remove the `continue` exemption.
     - Add a 422 test: `over` returns `apiError(422, ...)` for the search and the dialog shows the fixed copy with no Retry and no echo of the server `msg`.
     - Add a test that a network error shows "Couldn't search." plus Retry, and that Retry resends the POST.
   - Add or keep a case-difference test (`Ann@Example.com` finds the user), if the contract guarantees case-insensitive exactness. Ask the API owner first.

## Risks

- The org-admin-api OpenAPI committed here may predate USR-28. Without a refreshed fragment, `api.POST('/api/v1/users/search')` won't typecheck.
- The old fake handler masks mistakes: a POST to `/users/search` gets a 404 from the `{user_id}` regex. This is easy to misread as a "no match" or generic error state.
- `exact` semantics: a user typing a partial email now sees "No account with this email". Make the label and hint explicit so staff don't read it as "user doesn't exist".
- `POST /users/search` is a read via POST. `useQuery` is fine, but anything that assumes a GET is idempotent (retries, `refetchOnWindowFocus`) is still safe here. Check that the API client has no GET-only caching or abort logic. The `signal` is passed, so late-response safety is preserved.
- A leak risk outside the key: any `ApiError` or reporter logging the request body. `ApiError` holds no URL (per PAN-013). Confirm it doesn't hold the body either.
- Other `GET /users?email=` callers (Users list search `toUsersListParams`, `usersKeys.list`) still put emails in URLs and keys. The ticket marks this out of scope, so record the follow-up (R7).

## Open questions

- Is exact email matching case-insensitive on the server? This decides whether the client lowercases the key and the body.
- What are the 422 `details` shapes (`field`/`reason`) for an invalid or too-long email? Is `email` length-capped (the UI `Input` has no `maxLength` for users, while `OrgPicker` sets 100)?
- Should the picker validate the email format client-side, or rely on the 422 mapping only?
- Does the owner prefer key Option A (in-memory email, documented) or a hashed key? I'd propose A with an explicit note in the ADR or the code comment.
- Does `createPermissionRefresher` (or any error reporter) read or serialise `queryKey`? It needs a quick check against R5 once the key keeps the email.

Files: `/home/user/admin-pan/src/features/users/api/queries.ts`, `/home/user/admin-pan/src/features/users/api/queries.test.tsx`, `/home/user/admin-pan/src/features/users/components/assign-pickers.tsx`, `/home/user/admin-pan/src/features/users/components/assignment-test-data.ts`, `/home/user/admin-pan/src/features/users/components/role-assign-dialog.test.tsx`, `/home/user/admin-pan/src/lib/query-client.ts`, `/home/user/admin-pan/src/api/openapi.json`.
