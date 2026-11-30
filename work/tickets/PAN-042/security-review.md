# PAN-042 security review (appsec-engineer)

## Attempt 1

Commit 591d528. **Verdict: no blocking findings (no 🔴, no 🟡).** `pnpm typecheck` and `pnpm lint` pass. Test and build not run by appsec; the reviewer covers R8.

### What was checked
- **R5 leak is gone.** `src/features/users/api/queries.ts:125-137` now calls `api.POST('/api/v1/users/search', { body: toUsersSearchBody(params), signal })`. It always uses POST, even with no filter, so the URL has no query string.
- **The request body is correct.**
  - `toUsersSearchBody` sends `email` and `email_match: 'contains'` only when there is an email, and `status` only when set.
  - It never sends `include`, `app` or `role_id` (PAN-040).
  - The body type comes from the generated `paths` type (R2).
  - A drift test checks the body keys against the OpenAPI.
- **Permission mirror is correct.** The OpenAPI declares `admin:users:read` on `POST /api/v1/users/search`, and `src/lib/permissions/registry.ts:82` matches it (R4).
- **Error copy is fixed.** 422 (`email_required`, `validation_error`) and network errors show the fixed "Couldn't load users." alert. A test proves a probe echoed in `details` is not rendered. The existing 403 tests still apply: ForbiddenPanel (`users-table.test.tsx:143`) and stale rows replaced on refetch (`users-table.test.tsx:157`).
- **The old path fails loudly in the fakes.** The `GET /api/v1/users` handler is removed from `e2e/support/fake-api.ts` and `assignment-test-data.ts`, so an old GET lands in `unmatched` or the default response. The e2e fake validates the body like the API, including the `email_required` 422.
- **Leak tests are stronger.**
  - `e2e/support/fixtures.ts:35-70` checks, after every test, every request URL and every main-frame navigation URL for `@`, decoded `@` and `%40`. Covers non-API origins and history.
  - The `/users?email=` exemption in the role-assignments test is removed.
  - The component test uses the `zq-probe@leak.test` probe across email, status and page changes, checking raw and decoded URLs, the router search and `window.location.href`.
- **Query key and docs.** The query key keeps the email in memory only, with an R5 comment. ADR 0005 has an amendment recording the pattern for PAN-040 and later screens.

### Notes (💭, no action in this ticket)
- 💭 The partial fragment check (e.g. `bob` without `@`) runs only in the users e2e test (`e2e/pages.e2e.ts:143-149`); the global fixture checks only email-like values. Enough for R5, which is about full emails.
- 💭 The e2e page-size assumption `limit: 10` (`e2e/pages.e2e.ts:137`) is a correctness detail, not a security issue.

### Follow-ups (out of scope; already deferred in plan.md:106-122)
1. `maxLength={254}` on the users email filter input (needs a shared `DataTableToolbar` change). Today a too-long value only ends in a fixed 422 alert and stays in the body; no leak.
2. A shorter `gcTime` for list queries whose key holds an email.
3. History noise: `use-table-url-state` pushes a history entry on each filter change. Not an R5 issue.
