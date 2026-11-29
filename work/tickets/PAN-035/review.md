# Review — PAN-035

## Attempt 1 — 2026-11-29
Verdict: PASS

Base origin/main 6a6b281, branch claude/zealous-turing-4o04h1, code commit 0c024e4. The commits 4ce150c, aa47d95, fbbebcd, e2ff97b, e9e6a02 and 71a7784 add tickets, consult notes, the plan and backlog rows only. They are bookkeeping.

### Checks (run by reviewer, PLAYWRIGHT_CHROMIUM_PATH=/opt/pw-browsers/chromium)
- pnpm typecheck: exit 0
- pnpm lint: exit 0, no output
- pnpm format:check: "All matched files use Prettier code style!"
- pnpm test: Test Files 124 passed (124), Tests 1076 passed (1076)
- pnpm build: exit 0, "built in 1.24s"
- pnpm e2e: 30 passed (1.4m)
- These match impl-log attempt 1.

### OpenAPI fragment (R2), checked against org-admin-api 1b0f03e
- `git rev-parse --short HEAD` in the clone prints `1b0f03e`. I regenerated the spec into the scratchpad with `uv run python -m app.cli openapi`. The clone is unchanged.
- `paths['/api/v1/users/search']` deep-equals the generator output (after key-canonicalisation). This includes `x-permission: admin:users:read` and the inline body: `email_match` is `anyOf [enum exact|contains, null]` and `email` has `maxLength` 254.
- The operation references these schemas, directly or transitively:
  - `Page_UserWithAccessRead_`, `UserWithAccessRead`, `AppAccess` and `AccessRole` are added and equal the generator output.
  - `Page_UserRead_`, `UserRead`, `UserStatus`, `AppStatus` and `ErrorEnvelope` were already present and are equal.
  - `ErrorBody` differs only in `description` text. It is equal once descriptions are stripped. The snapshot was kept, as in PAN-018 (impl-log says so).
- `git diff --numstat src/api/`: `462 0 openapi.json`, `228 0 schema.d.ts`, so insertions only.
- Running `openapi-typescript src/api/openapi.json` into the scratchpad gives a file byte-identical to the committed `schema.d.ts`.

### Acceptance criteria
- [x] **AC1.** The picker calls `POST /api/v1/users/search` with `{email, email_match:'exact', limit, offset}`, and no picker request puts the email in a URL.
  - Code: `src/features/users/api/queries.ts:159-175`.
  - `queries.test.tsx` › "userPickerQueryOptions: POST /api/v1/users/search …" checks the method, the pathname, `search === ''`, no `ann@x.io` or `%40` in the URL, and the exact body keys.
  - `role-assign-dialog.test.tsx` › "the email travels only in the search request body: never in a URL or a toast" checks every request URL, now with no exemption. All pass.
  - The shared client (`src/api/client.ts:40-43`) keeps `credentials:'omit'`, `cache:'no-store'` and `referrerPolicy:'no-referrer'`.
- [x] **AC2.** There is no auto-pick, the single exact match shows, and the empty state says "No account with this email."
  - Tests in `role-assign-dialog.test.tsx`: › "search fires on Search or Enter only … the one exact match is not auto-selected" and › "an email with no account shows 'No account with this email.' …".
  - Code: `assign-pickers.tsx:198-201` and `:279`.
- [x] **AC3.** The key exists only in memory, and auth change clears it.
  - `queries.test.tsx` › "usersKeys.picker: memory-only key … clearOnAuthChange removes it".
  - The key comment is at `queries.ts:57-59`.
  - The key is not persisted and not used in any URL. The owner-decision note in plan.md is non-blocking.
- [x] **AC4.** Generated types are used, and a 422 shows fixed copy.
  - There are no hand-written types. The response is annotated as the generated `Page_UserRead_`, with no `as` cast (`queries.ts:162-164`).
  - The `users.search` registry action (`registry.ts:116`) is guarded by `registry.test.ts`.
  - Tests: `queries.test.tsx` › "drift: UserSearch body …", and `role-assign-dialog.test.tsx` › "a 422 (validation_error or unprocessable email_required) shows fixed copy, no Retry and never the server text".
- [x] **AC5.** Method, path and body are tested, along with the exact-match and no-match states and the 422 mapping. The tests above cover these, plus › "a non-422 error shows "Couldn't search." and Retry resends the POST".

### Scope
- Every changed source file is in the plan's file list, and there are no new dependencies.
- `work/backlog.md` and the PAN-036/037 ticket files are bookkeeping.

### Issues
None.

### e2e check (orchestrator question): `e2e/pages.e2e.ts:446`
- This test has never exercised the user picker, before or after this change. Its assign flow starts from ada's user sheet (`userTarget`), which uses the App and Role selects, and Stoktok has no org scope. The roles part only opens the holders sheet ("No one holds this role.").
- `grep "Find a user" e2e/` finds nothing, and `e2e/support/fake-api.ts` has no `POST /api/v1/users/search` route. The test therefore still passes, and the switch to POST cannot break it.
- The `c.path === '/api/v1/users' ||` exemption at line 530 and the title's "other than /users?email=" are now stale. They are not a defect of this ticket: no e2e test covers the picker today, and e2e changes are outside the plan. Recorded under Follow-ups.

### Rules R1–R11
No violations found.
- R1: the real endpoint is used, with no UI workaround.
- R2: requests go only through `src/api/`, with generated types.
- R4: `users.search` is declared, and the 403 is handled and tested.
- R5: the email is in the POST body only, and the 422 copy is fixed.
- R6: no server text is rendered, and the markup test passes.
- R10: the hint is visible and linked through `aria-describedby` (test updated at `role-assign-dialog.test.tsx` "Grant with no user chosen").

### Security / a11y blockers
None reported to this review.

### Nits (do not block)
- `assign-pickers.tsx:183-185`: `errorText(q.error)` is called twice per render. It is harmless, but it could be computed once.
- The "More than N" branch in `PickList` cannot be reached for users any more (0 or 1 item). This is intended, and the org picker still covers it.

### Follow-ups (out of scope)
- admin-pan: move the Users list search (`GET /api/v1/users?email=`) to `POST /api/v1/users/search` with `email_match:'contains'`.
- admin-pan: in the e2e test at `e2e/pages.e2e.ts:446`:
  - Drop the stale `/api/v1/users` exemption (line 530) and the "/users?email=" wording in the title.
  - Optionally add an e2e roles → holders → Assign → user-picker flow.
  - Add a `POST /api/v1/users/search` route to `e2e/support/fake-api.ts`, so the picker is covered end to end.
- org-admin-api: send `Cache-Control: no-store` on `POST /users/search`.
- org-admin-api: publish the 422 `details[].reason` values as an enum in the OpenAPI.
