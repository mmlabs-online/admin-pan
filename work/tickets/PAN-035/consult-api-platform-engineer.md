## PAN-035 consult (api-platform-engineer, read-only)

Verified against org-admin-api main 1b0f03e (`app/modules/users/router.py`, `schemas.py`, `tests/test_users_search.py`) and admin-pan `src/api/*`, `src/features/users/api/queries.ts`.

### Findings

**POST /api/v1/users/search contract (verified)**
- Permission: `admin:users:read`, the same as `GET /users`. The OpenAPI operation carries `x-permission: admin:users:read`. It is a read, so it returns 200 (never 201) and writes no audit entry.
- Body is `UserSearch` with `extra="forbid"`, so an unknown key gives 422. Fields:

| Field | Rule |
|---|---|
| `email` | string or null, 1..254 chars |
| `email_match` | `"exact"` or `"contains"` or null; null behaves as `contains`. Requires `email` |
| `status` | `UserStatus` |
| `app` | app key pattern |
| `role_id` | uuid |
| `include` | `["access"]` |
| `limit` | 1..100, default 20 |
| `offset` | >= 0, default 0 |

- `exact` match trims the email and lower-cases it, like sign-up. It returns 0 or 1 items.
- Response is `Page[UserWithAccessRead] | Page[UserRead]`. Without `include` it is `Page<UserRead>`: `{items, total, limit, offset}`, with `UserRead` = id, email, status, email_verified_at, display_name, created_at, updated_at. With `include=["access"]` it is `UserWithAccessRead`. The picker should not send `include`.
- Error codes:
  - 401 and 403, in the normal envelope.
  - 411 `length_required`: the body needs a Content-Length, so it fails if streamed.
  - 413 `payload_too_large`: the body is over 4 KiB.
  - 415 `unsupported_media_type`: Content-Type must be `application/json`.
  - 422 has two shapes. (a) `code=validation_error` for a body-shape problem, with `details[].loc`. An empty `email` string lands here (min_length 1). (b) `code=unprocessable` with `details[0] = {field, reason}`. For `email_match` without `email`, `field` is `email_match` and `reason` is `email_required`. Other reasons are `unknown_app`, `unknown_role`, `role_not_in_app`.
- Cache-Control: `search_users` sets **no** `Cache-Control` on the response. The code has no `no-store` for it, and the search tests do not check one. Other email-bearing endpoints do set `no-store` (organizations members, join_requests, rbac, bug_reports). admin-pan already forces `cache: 'no-store'` on every request (`src/api/client.ts` lines 37-45 and 112), so the browser will not reuse the result. A POST is also not cached by default. The gap is only on the response side, for intermediaries. Record it as an org-admin-api follow-up, not a blocker.
- The API does not log the email on POST (`test_post_email_not_logged`).

**admin-pan snapshot gaps (`src/api/openapi.json`, `schema.d.ts`)**
- `/api/v1/users` has only `get`, with query params email, status, limit, offset. The snapshot lacks:
  - the `post` on `/api/v1/users/search`, with its `requestBody`, `x-permission`, and 200/401/403/411/413/415/422 responses.
  - the schemas `UserSearch`, `EmailMatch`, `UserInclude`, `UserWithAccessRead`, `AccessRole`, `AppAccess`, and probably `AppStatus` if it is not already there.
  - the `email_match`, `app`, `role_id` and `include` query params on `GET /users`, and the `Page_UserWithAccessRead_` response variant. Whether the GET 200 becomes an `anyOf` depends on the generator output.
- Today only `Page_UserRead_` exists. If the fragment copy brings in the `anyOf` of the two page types, the `unwrap(...).items[0].email` accesses may need narrowing. Choose between two options:
  - Copy only the POST operation and a `Page_UserRead_`-only response. This diverges from generator output.
  - Copy the generator output exactly, including `Page_UserWithAccessRead_`.
  Prefer the exact copy, and add a type-level guard that the picker only reads `UserRead` fields.
- Method (PAN-018 fragment method, `work/tickets/PAN-018/plan.md` Approach §0):
  1. Confirm `git -C /home/user/mmlabs-online/org-admin-api rev-parse --short HEAD` prints 1b0f03e.
  2. Generate into the scratchpad, without writing into the clone: `UV_PROJECT_ENVIRONMENT=<scratch>/oaa-venv DATABASE_URL=postgresql+asyncpg://x:x@localhost/x uv run python -m app.cli openapi --output <scratch>/openapi-1b0f03e.json`.
  3. Copy by script only the `/api/v1/users/search` path and the schemas it references that are missing. Make it insertions only, and check that with `git diff --numstat` (the PAN-018 review did the same).
  4. Run `pnpm api:types`.
- Do NOT do a full refresh. At main it would add `admin:bug-reports:*` and `admin:usage:*`, which fail `registry.test.ts` (ADMIN_PERMISSIONS equals the set of x-permission values), and it would widen the diff (R7). Do the same for the extra GET params (`email_match`, `app`, `role_id`, `include`): leave them out, because they are outside the ticket. If the generator cannot run, the fallback is a hand-patch recorded as such in the impl log (precedent PAN-013).
- After the copy, `x-permission: admin:users:read` is already in the registry, so the registry test is unaffected.

**How the admin-pan client handles POST for reads (`src/api/client.ts`)**
- `openapi-fetch` 0.17.0 serializes the body with `JSON.stringify`, sets `Content-Type: application/json`, and the `Request` carries a known Content-Length. So 411 and 415 should not occur in practice.
- The timeout is 30 s for a POST and 15 s for a GET. The picker is a read, so it gets the longer timeout. This is acceptable, or pass `timeoutMs` per call. There is no retry layer, so there is no replay concern.
- `credentials: 'omit'`, `cache: 'no-store'` and `referrerPolicy: 'no-referrer'` are forced. The bearer token is attached through `bearerFetch`. `/api/v1/users/search` is not under `/api/v1/auth/`, so it takes the admin-token path (correct).
- The middleware throws the error envelope for non-ok responses, so 403 and 422 reach the picker as `ApiError`. The existing `ApiError` carries code and details, so the 422 mapping needs no client change. The picker must map by `code` and `details[].field/reason`, not by message text.
- Other `api.POST` reads: none. All existing POST callers are mutations (apps, roles, orgs, entitlements, role-assignments, public-auth). `src/api/client.test.ts` may only cover GET and mutation POST. Add one test that a POST read sends the body and no query string.
- PAN-015c's `userPickerQueryOptions` is at `src/features/users/api/queries.ts` lines 138-156. It calls `api.GET('/api/v1/users', {params:{query:{email, limit, offset:0}}})`. Change the call to `api.POST('/api/v1/users/search', {body:{email, email_match:'exact', limit, offset:0}, signal})`. The doc comment at lines 134-135 needs an update too.

**Other `GET /users?email=` callers (email in the URL)**
- `usersListQueryOptions` (`queries.ts` lines 83-96): `api.GET('/api/v1/users', {params:{query:params}})` with `params.email` set from the Users table search box (`toUsersListParams`, `users-table.tsx:58`). That is the only other caller. Substring search of the list puts the email in the URL, a real R5 gap, but the owner put it out of scope. Record a follow-up: move the list search to `POST /users/search` with `email_match:"contains"`. The default `contains` mode on the same endpoint covers it, and it needs the same fragment, so it could ride on this ticket's snapshot.
- `assignment-test-data.ts:106` is a test fixture (the MSW handler reads `q.get('email')`). It must be changed to read the POST body, otherwise the picker tests will not match.
- The query key `usersKeys.picker(email)` holds the raw typed email (`queries.ts` line 48-54). That is not a URL leak, but it conflicts with AC3.

### Recommendations
1. **AC1 (R2).** Add the POST fragment as above, run `pnpm api:types`, and call `api.POST('/api/v1/users/search', ...)` through the typed client. Do not send `include`, `status`, `app` or `role_id`. Trim the email before sending (the API trims and lower-cases for `exact` anyway). Refuse an empty or blank-only email in the UI, because `min_length:1` gives 422 `validation_error`. Cap input at 254 chars (the 254-char limit would otherwise give a 422).
2. **AC2.** With `exact`, `items` has 0 or 1 entries. Render the single item as a selectable row, and an empty result as "No account with this email". Do not auto-pick. Do not assume `items.length === 1`: use `items[0]` and ignore `total`.
3. **AC3 (R5).** The email is not a URL part any more, so putting it in the key is a memory-only issue. Options: (a) keep the key `[..., 'picker', {email_match:'exact', limit, offset}]` with the email as the query's `meta` or a closure variable. That makes every email share one cache slot, which is wrong. (b) Use a one-way fingerprint (SHA-256 of the trimmed, lower-cased email, via SubtleCrypto) in the key. (c) Keep the email in the key. Option (c) is acceptable if the 5 s `gcTime` stays and the cache is cleared on auth change. This is the owner's call (see open questions). Whichever is chosen, make sure query keys and error text never feed into logs or Sentry-style reporting.
4. **AC4 (422).** Map by shape:
   - `validation_error`, with `loc` containing `email`: show "Enter a valid email address".
   - `unprocessable` with `reason: email_required`: this is a programming error (the UI always sends an email), so show generic fixed copy. The picker should never reach it.
   Fixed strings only, never `error.message` (R5, R6). Keep the 403 handling that already exists (R4).
5. **AC5 tests.** In Vitest browser mode with the network mocked (MSW):
   - method is POST, path is `/api/v1/users/search`, body is exactly `{email, email_match:'exact', limit:10, offset:0}`, and the request URL has no query string and no email.
   - one exact match, no-match, 422 (both shapes), 403.
   - no auto-pick.
   - cache cleared on auth change, as today.
   - a drift guard that `UserSearch.email_match` enum is `['exact','contains']` in `openapi.json` (the PAN-018 pattern).
   Update the shared fixture in `assignment-test-data.ts`.
6. Org-admin-api follow-ups (not for this repo): set `Cache-Control: no-store` on `POST /users/search` (email in request and PII in the response). The 422 for `email_match` without `email` is documented only in prose. Add the `unknown_app`, `unknown_role` and `email_required` reasons as an enum in the OpenAPI, so the UI can type them.

### Risks
- Fragment copy breaks typecheck if the response becomes an `anyOf` of two page types (see above). Mitigate with the type narrowing or a `Page_UserRead_`-only fragment.
- A full refresh by mistake would break `registry.test.ts`. The scripted insertions-only method avoids it.
- An email key in the query cache. If AC3 is read strictly, option (b) or a key without the email needs more work. The 5 s `gcTime` already bounds exposure.
- The response lacks `no-store`. The UI already sends `cache: 'no-store'`, so the risk is low.
- `exact` hides near-miss typos. Staff get "No account with this email" for `Foo@x.com ` mistakes only if they type a wrong address. The trim/lower-case on both sides makes case and whitespace safe.
- The Users list still has email in the URL until a follow-up. The R5 gap stays open for that screen.

### Open questions
1. AC3: is the typed email allowed in the in-memory query key (5 s `gcTime`, cleared on auth change), or must the key be email-free or a hash? The API's own docs treat URLs and logs as the leak, not memory. Recommend allowing it, and writing that down in the plan.
2. Should the Users list search follow on the same snapshot (`email_match:"contains"`)? It is out of scope per the owner, so record it as a follow-up ticket (it needs the same fragment, so do it soon).
3. Fragment: the generator-exact `anyOf` page response, or a `Page_UserRead_`-only POST? Recommend the exact copy plus narrowing.

### Files
- /home/user/admin-pan/work/tickets/PAN-035/ticket.md
- /home/user/admin-pan/src/features/users/api/queries.ts
- /home/user/admin-pan/src/features/users/components/assignment-test-data.ts
- /home/user/admin-pan/src/api/client.ts
- /home/user/admin-pan/src/api/openapi.json
- /home/user/admin-pan/work/tickets/PAN-018/plan.md
- /home/user/mmlabs-online/org-admin-api/app/modules/users/router.py
- /home/user/mmlabs-online/org-admin-api/app/modules/users/schemas.py
- /home/user/mmlabs-online/org-admin-api/tests/test_users_search.py
