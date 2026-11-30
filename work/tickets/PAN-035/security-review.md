# PAN-035 — security review

## Attempt 1

## PAN-035 security review, attempt 1

I found no blockers and nothing that needs fixing. I read `git diff origin/main...HEAD -- src/ e2e/` (e2e/ has no changes) and ran `pnpm typecheck`, which passed. I did not run lint, test or build.

### Findings

No 🔴 blockers and no 🟡 should-fix items. Each requested check:

- **No email in a URL:** `src/features/users/api/queries.ts:166-174` now calls `api.POST('/api/v1/users/search', { body: { email, email_match: 'exact', limit, offset } })` with no query params. Two tests confirm it:
  - `queries.test.tsx` (~line 22-35) asserts the path, that `url.search === ''`, and that the URL contains neither `ann@x.io` nor `%40`.
  - `role-assign-dialog.test.tsx` has an "email travels only in the search request body: never in a URL or a toast" test.

  No `console` call or logging was added anywhere in the diff.
- **Email only in the body and an in-memory query key:** `queries.ts:57-70` keeps the key at `[...usersKeys.all, 'picker', { email, email_match, limit, offset }]`. That is in memory only, with gcTime 5000. The existing `clearOnAuthChange` still clears it on auth change.
- **Never auto-picks:** `assign-pickers.tsx:208-218`. `onSelect(row)` runs only from the Choose button's `onClick`. The dialog test checks that the one exact match is not auto-selected.
- **422 shows fixed copy:** `assign-pickers.tsx:20-21` defines `USER_SEARCH_REJECTED`, and line 280 maps `isApiError(e, 422)` to it. The render branch at `:183-186` shows only that constant, so the server's `message`/`details` are not displayed. The test covers both `validation_error` and `unprocessable`/`email_required` and asserts the server text is absent. Other errors still show "Couldn't search." with Retry.
- **maxLength 254:** `queries.ts:31-32` sets `PICKER_EMAIL_MAX_LENGTH = 254`, and `assign-pickers.tsx:277` passes it. A drift test checks it against the `email.maxLength` of 254 in openapi.json.
- **Union response narrowed without casts:** `queries.ts:162-164` declares the return as `Promise<Page_UserRead_>`. The response type is `Page_UserWithAccessRead_ | Page_UserRead_` (`schema.d.ts:6193`), and assigning it to `Page_UserRead_` only widens the type. Typecheck passes, and `include` is not sent. The only `as` casts in the diff are in test helpers that parse request bodies.
- **Registry entry:** `src/lib/permissions/registry.ts:116` adds `'users.search': perm('admin:users:read', 'POST /api/v1/users/search')`. This matches the OpenAPI `x-permission: admin:users:read` with `bearerAuth`. `role-assign-dialog.tsx:93` now uses it.

### 💭 Notes (no change needed)
- The 422 copy says "Enter the full address, up to 254 characters" even when the 422 is `email_required`. That is acceptable, because the UI never sends an empty email (trimmed, and the tests assert this).
- The Choose button's `aria-label` includes the user's label (email). It stays in the DOM and is not a URL or log, so R5 is fine.

### Follow-ups (out of scope)
- The Users list search still uses `GET /api/v1/users` with a query object (`queries.ts:108`), which may include `email`. It should move to `POST /users/search` in a separate ticket, as the ticket notes say.

**Summary:** PASS from AppSec: the email goes only in the POST body and an in-memory key, the picker never auto-picks, 422 shows fixed copy, maxLength is 254, the union is handled with no unsafe casts, and the registry entry matches the API.
