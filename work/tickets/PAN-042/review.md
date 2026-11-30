# Review — PAN-042

## Attempt 1 — 2026-11-30
Verdict: PASS

### Checks (run by reviewer)
- pnpm typecheck: `tsc -b` exit 0
- pnpm lint: `eslint .` exit 0
- pnpm format:check: "All matched files use Prettier code style!" exit 0
- pnpm test (PLAYWRIGHT_CHROMIUM_PATH=/opt/pw-browsers/chromium): Test Files 125 passed (125), Tests 1087 passed (1087)
- pnpm build: built OK, exit 0
- pnpm e2e (PLAYWRIGHT_CHROMIUM_PATH=/opt/pw-browsers/chromium): 30 passed (1.3m)

These match impl-log.md attempt 1.

### Acceptance criteria
- [x] The list calls `POST /api/v1/users/search` with email, `email_match`, status, limit and offset in the body, and no request URL contains an email. Evidence: `src/features/users/api/queries.ts` (`toUsersSearchBody`, `usersListQueryOptions` uses `api.POST('/api/v1/users/search', { body, signal })`, and the body type comes from generated `paths`). Tests: `queries.test.tsx › usersListQueryOptions: POST /api/v1/users/search with the JSON body; empty query string; returns the Page`, `› toUsersSearchBody …`, `› drift: …` (keys checked against the openapi.json `UserSearch` properties). Also `users-table.test.tsx › no email in any request URL or in the router search (probe email, then status and page change)` and `› the list never sends GET /api/v1/users`. `rg "api.GET\('/api/v1/users',"` finds nothing in src. All pass.
- [x] Search, status filter, paging and all list states behave as before. Evidence: the migrated tests `next page sends offset 10 in the POST body…`, `typed email is debounced, trimmed and sent in the body…` and `one status sends status disabled…; both statuses send none` pass. The existing loading, empty, error, 403 and permission tests are unchanged and green. `users-detail-sheet.test.tsx` and `users-status-dialog.test.tsx` pass on the POST list. The e2e `users: server-side email filter…` test passes with row counts 4 → 2.
- [x] 422 (including `email_required`), 403 and network errors are shown. Evidence: `users-table.test.tsx › 422 email_required shows the fixed error alert, never the server text or details`, `› 422 validation_error shows the fixed error alert`, `› network failure shows the error alert and Retry recovers`, plus the existing `403 renders ForbiddenPanel …` and `403 on refetch …`, which are now served on the POST. All pass.
- [x] The e2e role-assignments test is updated, the fake API supports `POST /users/search`, and a test asserts that no email appears in any request URL. Evidence: `e2e/support/fake-api.ts` replaces the GET handler with a validating `'POST /api/v1/users/search'` handler (extra keys forbidden, limit 1–100, `email_required` 422). In `e2e/pages.e2e.ts` the role-assignments title and exemption are removed, and the users test asserts the exact POST body. The auto fixture in `e2e/support/fixtures.ts` checks every request URL, main-frame navigation and `api.calls` path/query for `@` or `%40` in all 30 e2e tests, and all pass.

### Issues
None.

### Scope
Every changed file is in the plan's file list. The other changes are workflow files: `work/backlog.md` and `ticket.md` state changes, plus the consult, plan and impl-log files. There are no new dependencies.

### Rules R1–R11
No violations found.
- R2: HTTP goes through the `src/api` client only. Body and response types are generated (`paths[...]['post']['requestBody']`, `components['schemas']['Page_UserRead_']`).
- R4: the route registry entry is `admin:users:read` / `POST /api/v1/users/search`, and `registry.test.ts` drift-checks it against `x-permission`. 403 is still handled.
- R5: the email is only in the body and the in-memory query key. Tests show the server's 422 details are never rendered.
- R9: not affected. The list is a read and stays in `queryOptions`.

### Security / a11y blockers
None. Copy over any items from security-review.md if the orchestrator runs appsec.

### Nits (do not block)
- `src/features/users/api/queries.ts:84`: the edited doc comment line is longer than the surrounding wrap, and it still says "An empty `email=`". "An empty `email`" would match the body transport.
- The `Page_UserRead_` return annotation assumes `include` is never sent. That holds today because `toUsersSearchBody` never sets it. PAN-040 needs to keep that in mind if it adds `include`.

### Follow-ups (out of scope)
- Short `gcTime` for the users list query while an email filter is set.
- `maxLength` 254 on the users email filter input (shared toolbar).
- `use-table-url-state` pushes a history entry per filter keystroke; consider `replace`.
- `docs/spec-v1.md` §5.2 and the API table still name `GET /api/v1/users` for the list; update via `/idea`.
- PAN-040 should extend `toUsersSearchBody`, not reintroduce the GET.
