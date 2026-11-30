# PAN-042 consult: appsec-engineer (R5: where the email can still leak)

**Bottom line:** one URL leak is left: the list request `GET /api/v1/users?email=…`. The browser URL, the browser history, logs and the devtools are already clean. The main gap is in the tests: the current checks are too weak to prove there is no leak.

## Findings
1. 🔴 **The only remaining leak: the list request puts the email in the query string.**
   - `src/features/users/api/queries.ts:108` calls `api.GET('/api/v1/users', { params: { query: params } })`, and `params.email` comes from `toUsersListParams`.
   - So the email ends up in the request URL: API, Cloudflare and proxy access logs, and the browser network log.
   - The picker (PAN-035, `userPickerQueryOptions`) already uses the right pattern.
2. 🟢 **Browser URL and history are clean today. Keep it that way.**
   - `usersSearchSchema` (`src/features/users/data/schema.ts`) has no `email` key.
   - `users-table.tsx:40-55` registers only the `status` column filter, so `onColumnFiltersChange` in `src/hooks/use-table-url-state.ts:160-189` never writes the email into `navigate`.
   - Side effect: every keystroke still calls `navigate` (a push without `replace`), so history fills with entries that hold only status and page. No leak, just noise. Follow-up, not this ticket.
   - The risk is a refactor that adds `{columnId:'email', searchKey:'email', type:'string'}` back. Only a test catches that.
3. 💭 **The query key holds the email.**
   - `usersKeys.list` (`queries.ts:42-51`) keeps the email in memory only.
   - The cache is cleared on any auth change (`clearOnAuthChange`).
   - Devtools are mounted only when `MODE === 'development'` (`src/routes/__root.tsx:19`).
   - Nothing logs or persists keys. `permission-refresh` only reads `key[0..1]`.
   - The list uses the default `gcTime` (5 min) and `keepPreviousData`. Acceptable: the results are emails anyway.
4. 💭 **Logs and error reports.**
   - No `console.*` in `src` (outside tests).
   - `errors.ts` network/timeout messages are fixed text with no request data.
   - `QueryCache.onError` shows a fixed toast only.
   - The real exposure: 422 validation `details` (and maybe `message`) can echo the input. `users-table.tsx:150-159` shows generic copy today. The new 422/403/network states must stay that way.
5. 🟡 **The existing e2e checks are too weak to prove the fix.**
   - `e2e/pages.e2e.ts:527-533` exempts `c.path === '/api/v1/users'`.
   - It only looks for `@`, so a partial fragment like `bob` passes.
   - It only sees requests to `API_ORIGIN`, because `fake-api.ts:755` routes only that origin.
   - `e2e/pages.e2e.ts:109-131` and `fake-api.ts:402-415` are built around `GET /users?email=`.
   - Unit fakes that serve the list from `GET /api/v1/users` and need moving: `assignment-test-data.ts:134`, `users-detail-sheet.test.tsx:34`, `users-status-dialog.test.tsx:75`, `users-table.test.tsx:80`, `queries.test.tsx:81-96`.

## Recommendations
1. **Always use POST for the list, even with no email.**
   - Change `usersListQueryOptions` to `api.POST('/api/v1/users/search', { body, signal })`.
   - One code path means tests can say "the list never sends `GET /api/v1/users`".
   - Type the result as `Page_UserRead_`, like the picker (the response is a union with `Page_UserWithAccessRead_`).
2. **Build the body carefully.**
   - Send `email` and `email_match: 'contains'` only when the trimmed email is not empty (`email_match` without `email` → `422 email_required`).
   - Send `status` only when exactly one status is selected.
   - Always send `limit` and `offset`.
   - Do not send `include`, `app` or `role_id` (PAN-040's scope).
   - Set `maxLength={254}` on the filter input (reuse `PICKER_EMAIL_MAX_LENGTH`) so too-long input never round-trips.
3. **Keep the query key in memory only.**
   - Add `email_match: 'contains'` to the key (or a distinct key) so the list and picker caches can never collide.
   - Keep the R5 comment that is on `usersKeys.picker`.
   - Optional hardening: a shorter `gcTime` for queries that have an email in the key.
4. **Keep error copy fixed.**
   - Base copy on `status`/`code` only, e.g. "Invalid search" / "email_required", the Forbidden panel for 403 (ADR 0004), "Server or network error".
   - Never put `error.details` or the request body in the DOM, a toast or the console.
   - Add `meta` to nothing that carries the email.
5. **Unit tests (`queries.test.tsx`):** capture the `Request` and assert method `POST`, path `/api/v1/users/search`, `new URL(req.url).search === ''`, the exact JSON body with and without email (no `email`/`email_match` keys when empty), `status` only for a single selection. Add a test that the list never issues `GET /api/v1/users`.
6. **Component tests (`users-table.test.tsx`):**
   - Type a distinctive probe such as `zq-probe@leak.test`. After the debounce, assert that no captured request URL (raw and `decodeURIComponent`) contains the probe, `zq-probe`, `@` or `%40`.
   - Assert the same against `window.location.href` and `router.state.location.href`.
   - Change status and page while the email is set, and check again.
   - State tests: 422 `email_required`; another 422 whose `details` echo the probe (assert the probe is not rendered except in the input); 403 shows the Forbidden panel; network error shows the alert and Retry.
7. **e2e tests:**
   - Add `'POST /api/v1/users/search'` to `fake-api.ts`, filtering on the body (`email` contains case-insensitive, `status`, `limit`, `offset`).
   - Delete the `GET /api/v1/users` handler, or record it as unexpected in `unmatched`, so a regression fails loudly.
   - Rewrite the users test to wait for the POST and check `postDataJSON()`.
   - Drop the `/users?email=` exemption from the role-assignments test and update its title.
   - Add a shared helper `expectNoEmailInUrls(page, api, extraFragments)` that checks all `api.calls` (path and every query value) against every fake `USERS` email, the typed fragments, `@` and `%40`; every request via `page.on('request')` (catches non-API origins); every `framenavigated` URL (app URL and history). Use it in the users, role-assignments and join-requests tests.

## Risks
- **CORS:** the API must answer the POST from the admin origin. A preflight already happens because of `Authorization`; low risk, check in the local `make dev` smoke test.
- **Retries:** transient errors are retried; fine, the endpoint is read-only (no audit entry). Do not route it through the mutation cache.
- **API-side logging:** whether the API logs request bodies is org-admin-api's job; its contract keeps the body out of access logs.
- **Test bypass:** if fakes keep a working `GET /users` handler, a partial migration could pass. Make the old path fail in the fakes.
- **Scope creep:** PAN-040 (app/role filters) also changes this body. Keep `include`/`app`/`role_id` out (R7).

## Open questions
1. Should the list always use POST even with no email (recommended), so "no `GET /api/v1/users` from the list" can be a hard test?
2. Should ADR 0005 record that list filters holding PII go in a POST body and component state, never the URL? Would cover PAN-040 and later screens.
3. Should the history noise (a `navigate` push per keystroke in `use-table-url-state`) be a follow-up? Not an R5 issue.
