# Review — PAN-038: Access column on the Users list

## Attempt 1 — 2026-12-01
Verdict: PASS

### Checks (run by reviewer)
- pnpm typecheck: `tsc -b` exit 0
- pnpm lint: `eslint .` exit 0
- pnpm format:check: All matched files use Prettier code style! (exit 0)
- pnpm test (`PLAYWRIGHT_CHROMIUM_PATH=/opt/pw-browsers/chromium`): Test Files 127 passed (127); Tests 1103 passed (1103) — matches impl-log
- pnpm build: built in 1.13s (exit 0)
- pnpm e2e (`PLAYWRIGHT_CHROMIUM_PATH=/opt/pw-browsers/chromium`): 31 passed — matches impl-log

### Acceptance criteria
- [x] `/users` loads with `include: ["access"]` and renders an Access column (role keys + App-wide / N orgs; "No roles") — evidence: `src/features/users/api/queries.ts:118`; `src/features/users/components/users-columns.tsx:51`; `queries.test.tsx` exact bodies + drift test (`UserInclude` contains `access`); `access.test.ts › accessChips …`; `user-access-cell.test.tsx › renders role keys with App-wide / 1 org / N orgs in API order`, `› empty access shows No roles`; `users-table.test.tsx › Access column header and cells render from the list response`; e2e `users access column …` (passed). Field names match `UserWithAccessRead` / `AppAccess` / `AccessRole` in `src/api/schema.d.ts`.
- [x] One request per list page; no per-row `GET /users/{id}/role-assignments` (counted) — evidence: `users-table.test.tsx › one POST /users/search per page and no role-assignments request while the sheet is closed` (2 pages, 2 list calls, 0 other); e2e asserts 1 search and no `/role-assignments` call before any sheet opens.
- [x] "+N more" and `access_truncated` shown, both open the detail sheet at the roles section — evidence: `user-access-cell.test.tsx › 4+ chips …`, `› truncated with hidden chips … / without hidden chips …`; `users-detail-sheet.test.tsx › "+N more" opens the sheet with focus on Apps & roles; keyboard Enter; Escape returns focus …`; e2e "+1 more" on cy. The sheet has no "Role assignments" tab (PAN-015c put assignments in the "Apps & roles" section); the plan flagged this, and spec §5.2.1 Proposal only requires "+N more that opens the detail sheet". Accepted.
- [x] Values shown as returned (no permission computation); 403 handled — evidence: `src/features/users/data/access.ts` only groups rows and counts distinct `org_id`; no extra requests; `users-table.test.tsx › 403 renders ForbiddenPanel and hides the table` (:190) and `› 403 on refetch replaces stale rows` (:204) pass.
- [x] Not colour alone; "+N more" is a labelled keyboard-reachable button — evidence: `user-access-cell.test.tsx › disabled app is named in the chip text`, `› "+N more" is a native button whose accessible name starts with its visible text and names the user`; keyboard Enter in sheet test and e2e; e2e axe snapshot `users-access` passed.
- [x] After assign/revoke, list query invalidated — evidence: `queries.ts:359` `invalidate(usersKeys.lists())` in the shared `refetchAssignments`; `queries.test.tsx` assign/revoke tests assert `usersKeys.lists()` (impl-log records 3 failures before the fix); e2e assign `stoktok:viewer` to ada -> row updates without reload; revoke -> "No roles".
- [x] Tests: rendering, no roles, truncation, loading, empty, error, 403; e2e fake returns new fields — evidence: tests above plus the existing list loading/empty/error/403 tests (the column has no state of its own); `e2e/support/fake-api.ts` builds `access`/`access_truncated` from the live assignments map (API order, cap 20), 422 on bad `include`.

### Issues
None blocking.

### Rules R1–R11
No violations found. R2: types from `components['schemas']` only; no new HTTP outside `src/api/`. R4: overflow button gated by `users.view` with plain-text fallback. R5: email only as sr-only DOM text, not in URLs/logs. R6: text nodes only (tested with markup in `role_key`). R9: invalidation added, nothing optimistic. Scope: all changed files are in the plan's list.

### Security / a11y blockers
None.

### Nits (do not block)
- `src/features/users/components/users-provider.tsx:37` captures the opener via `document.activeElement`. On browsers that do not focus a button on mouse click (Safari), this is `<body>`, and `onCloseAutoFocus` then focuses body instead of Radix's default. Passing the clicked element (`event.currentTarget`) from the cell would be more robust.
- `queries.ts` also widens the `userPickerQueryOptions` return annotation to the union, although the picker never sends `include` (the plan said to leave the picker alone). Harmless, but `Page_UserRead_` would describe the picker more precisely.
- Plan listed a separate "Tab to +N more" test; it is folded into one combined sheet test using `focus()` + Enter. Coverage equivalent.

### Follow-ups (out of scope)
- org-admin-api: per-user total of active assignments so "+N more" can be exact when `access_truncated` is true.
- UX/owner: whether the detail sheet should get a dedicated "Role assignments" tab (ticket wording vs current "Apps & roles" section).
