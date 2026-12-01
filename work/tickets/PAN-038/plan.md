Status: READY

# Plan — PAN-038: Access column on the Users list

## Spec summary
`docs/spec-v1.md` §5.2.1:
> - **Proposal.** A read-only **Access** column: per user, the apps where they hold at least one **active** role assignment, each with its role keys and scope (app-wide, or "N orgs"). Long lists are truncated to a few chips plus "+N more" that opens the detail sheet. Expired / inactive assignments are not shown. Users without any role show "No roles".
> - **Rules.** The column needs `admin:users:read` (the same permission as `GET /users/{id}/role-assignments`). Values come from the API as-is; the UI does not compute effective permissions.
> - **No N+1.** One page of the list must stay **one request** (or a fixed small number), never one request per row (up to 100 per page, §6). […] it must not be faked by looping `GET /users/{id}/role-assignments` per row.
> - **Decided (Q8, 2026-11-25):** "access" = active role assignments only (app + role + scope); expired assignments are hidden in the list (the detail sheet still shows them).

API contract (org-admin-api 419735f, `app/modules/users/schemas.py` and `repository.py:102`; mirrored in `src/api/schema.d.ts`):
- `UserSearch.include?: UserInclude[] | null`, `UserInclude = "access"`; body is `extra="forbid"`.
- Response `Page_UserWithAccessRead_ | Page_UserRead_`. `UserWithAccessRead = UserRead + { access: AppAccess[]; access_truncated: boolean }`; `AppAccess = { app, app_status: AppStatus, roles: AccessRole[] }`; `AccessRole = { assignment_id, role_id, role_key, org_id: string|null, expires_at: string|null }`.
- At most 20 roles per user **in total** (not per app). Order: app key, role key, app scope before org scope, org id, assignment id. Apps in any status are included (OQ75). `access_truncated` = user has more than 20 active assignments. Not narrowed by `app` / `role_id` filters.
- Role keys are always `<app>:<segment>` (`rbac/models.py:35` `ROLE_KEY_RE`), so a chip's role key already names its app.

## Acceptance criteria → verification
| # | Criterion | How the reviewer verifies it |
|---|---|---|
| 1 | `/users` loads its page with `include: ["access"]` and renders an **Access** column: per app, the role keys and scope (app-wide, or "N orgs"); users without roles show "No roles". | `queries.test.tsx › usersListQueryOptions: … body includes include ['access']`; `queries.test.tsx › toUsersSearchBody …` (updated exact bodies); `queries.test.tsx › drift: … 'access' is in the UserInclude enum`; `access.test.ts › accessChips …` (scope aggregation); `user-access-cell.test.tsx › renders role keys with App-wide / 1 org / N orgs in API order`, `› empty access shows No roles`; `users-table.test.tsx › Access column header and cells render from the list response`; e2e `users access column …` sees "No roles" and cy's chips. |
| 2 | One request per list page; never `GET /users/{id}/role-assignments` per row (counted). | `users-table.test.tsx › one POST /users/search per page and no role-assignments request while the sheet is closed` (counts `seen`, including after a page change); e2e `users access column …` asserts zero `GET …/role-assignments` calls before any sheet opens. |
| 3 | Long lists show a few chips plus "+N more", and `access_truncated` is shown; both open the user's detail sheet (Role assignments). | `access.test.ts › summary: first 3 chips visible, rest hidden; truncated flag kept`; `user-access-cell.test.tsx › 4+ chips: 3 shown and "+N more" button`, `› truncated with hidden chips: "+N more (list truncated)"`, `› truncated without hidden chips: "More (list truncated)"`; `users-detail-sheet.test.tsx › "+N more" opens the sheet with focus on the Apps & roles heading; Escape returns focus to the button`; e2e opens cy's sheet from "+1 more". |
| 4 | Values shown as the API returns them (no client permission computation); 403 handled (R4). | Code review: `data/access.ts` only groups/counts `access` rows, no permission or role-definition lookup; no extra request. `users-table.test.tsx › 403 renders ForbiddenPanel and hides the table` (existing, fixture updated) and `› 403 on refetch replaces stale rows` still pass. |
| 5 | Meaning not by colour alone; "+N more" is a labelled, keyboard-reachable button (R10). | `user-access-cell.test.tsx › disabled app is named in the chip text`, `› "+N more" is a native button whose accessible name starts with its visible text and names the user`; `users-detail-sheet.test.tsx › … keyboard: Tab to "+N more", Enter opens the sheet`; e2e axe on `/users` with chips (`expectNoSeriousA11y(page, 'users-access')`). |
| 6 | After a role assign or revoke, the list query is invalidated so the column refreshes. | Regression first: `queries.test.tsx › assign success invalidates … and the users list` and `› revoke … invalidate assignments + holders + users list` fail on current code (`queries.ts:347-350`), pass after; e2e `users access column …`: assign `stoktok:viewer` to ada in the sheet, close it, ada's row shows `stoktok:viewer · App-wide` with no reload; revoke it, the row shows "No roles". |
| 7 | Tests: rendering, no roles, truncation, loading, empty, error, 403; e2e fake API returns the new fields. | Tests listed below; existing `users-table.test.tsx` loading / empty / error / 403 tests run with access-bearing fixtures; `e2e/support/fake-api.ts` builds `access` / `access_truncated` from the live `assignments` map. Commands: `pnpm typecheck && pnpm lint && pnpm format:check && PLAYWRIGHT_CHROMIUM_PATH=/opt/pw-browsers/chromium pnpm test && pnpm build && PLAYWRIGHT_CHROMIUM_PATH=/opt/pw-browsers/chromium pnpm e2e`, all green. |

## Files to create / modify
| File | Change | Required because |
|---|---|---|
| `src/features/users/api/queries.ts` | `toUsersSearchBody` always adds `include: ['access']`; `usersListQueryOptions` return type becomes the generated union `Page_UserWithAccessRead_ \| Page_UserRead_` (drop the wrong `Page_UserRead_` annotation); `useAssignmentMutationOptions.refetchAssignments` also invalidates `usersKeys.lists()`. | AC1, AC2, AC6 |
| `src/features/users/data/access.ts` (new) | Pure helpers: `hasAccess(user)` type guard; `accessChips(access)`; `chipLabel(chip)`; `summarizeAccess(user, limit = ACCESS_CHIP_LIMIT)`; `ACCESS_CHIP_LIMIT = 3`. Types derived from generated schema only. | AC1, AC3, AC4 (logic has unit tests, R8) |
| `src/features/users/data/access.test.ts` (new) | Unit tests of the helpers. | R8 |
| `src/features/users/components/user-access-cell.tsx` (new) | Presentational cell: chips list, "No roles", "—" for missing, "+N more" / truncation button. | AC1, AC3, AC5 |
| `src/features/users/components/user-access-cell.test.tsx` (new) | Cell rendering tests. | AC7 |
| `src/features/users/components/users-columns.tsx` | Add `access` column after `status`. | AC1 |
| `src/features/users/components/users-provider.tsx` | Add `sheetFocus: 'roles' \| null` state and an `openView(user, focus?)` helper. | AC3 (sheet opens at the roles section) |
| `src/features/users/components/data-table-row-actions.tsx` | "View details" uses `openView(user)` (focus `null`) so a previous `'roles'` focus does not leak. | AC3 |
| `src/features/users/components/users-detail-sheet.tsx` | Read `sheetFocus`; `SheetContent onOpenAutoFocus` focuses the "Apps & roles" heading when `sheetFocus === 'roles'` and it is rendered (else Radix default); pass a heading ref down. | AC3, R10 |
| `src/features/users/components/user-role-assignments.tsx` | Accept optional `headingRef` prop and attach it alongside the internal `heading` ref (callback ref). No other change. | AC3 |
| `src/features/users/api/queries.test.tsx` | Update exact body assertions; add drift check for `'access'`; add list-invalidation assertions to assign/revoke tests. | AC1, AC6 |
| `src/features/users/components/users-table.test.tsx` | Fixtures return `access`/`access_truncated`; update exact body assertions; new column and request-count tests. | AC1, AC2, AC7 |
| `src/features/users/components/users-detail-sheet.test.tsx` | "+N more" opens sheet, focus on heading, Escape returns focus; keyboard open; "View details" still focuses default. | AC3, AC5 |
| `src/features/users/components/assignment-test-data.ts` | Only if a test there mocks `POST /users/search` with a body assertion that now includes `include`; add an `access` helper if reused by several test files. | AC7 (keep fakes honest) |
| `e2e/support/fake-api.ts` | `POST /users/search`: validate `include` (array of `'access'` only, else 422); when present, map each user to `access` from the live `assignments` map (API order, cap 20, `access_truncated`, `app_status` from `APPS`). Seed `cy` with 5 assignments (ids `fffffff1…`, separate from the `eeeeeee` counter) with DELETE routes. | AC7, AC6 e2e |
| `e2e/pages.e2e.ts` | Update the exact search body in the `users: server-side email filter …` test to include `include: ['access']`; add `users access column …` test. | AC1, AC2, AC3, AC5, AC6 |

No other files. No ADR (no decision outlives the ticket beyond what is recorded here).

## Tests to write
| Test (file › name) | Covers |
|---|---|
| `queries.test.tsx › assign success invalidates the user assignments, the app holders and the users list, not the user detail or me/permissions` (extend existing; **fails before the fix**) | AC6 |
| `queries.test.tsx › assign 409 / 404 / unknown outcome invalidate the same keys incl. the users list; …` (extend) | AC6 |
| `queries.test.tsx › revoke DELETEs …; success, 404, 409 and unknown outcome invalidate assignments + holders + users list; 404 also the user detail` (extend) | AC6 |
| `queries.test.tsx › usersListQueryOptions: POST /api/v1/users/search … body has include ['access']` (update existing exact body) | AC1 |
| `queries.test.tsx › toUsersSearchBody: … always include ['access']` (update) | AC1 |
| `queries.test.tsx › drift: toUsersSearchBody keys are UserSearch properties; 'access' is in the UserInclude enum` (extend; read enum from `src/api/openapi.json`) | AC1, R2 |
| `access.test.ts › accessChips: app-wide role -> one App-wide chip; same role in 3 orgs -> one "3 orgs" chip; 1 org -> "1 org"; role held app-wide and in orgs -> two chips; API order kept` | AC1 |
| `access.test.ts › chipLabel: "<role_key> · App-wide" / "· 1 org" / "· N orgs"; disabled app adds "· app disabled"` | AC1, AC5 |
| `access.test.ts › summarizeAccess: missing access -> missing; [] -> none; ≤3 chips -> no hidden; 5 chips -> 3 visible, 2 hidden; truncated flag passed through` | AC3 |
| `user-access-cell.test.tsx › renders role keys with App-wide / 1 org / N orgs in API order` | AC1 |
| `user-access-cell.test.tsx › empty access shows No roles` | AC1 |
| `user-access-cell.test.tsx › missing access (UserRead row) shows "—" with sr-only "Access not available", not "No roles"` | AC4 |
| `user-access-cell.test.tsx › 4+ chips: 3 shown and a "+N more" button` | AC3 |
| `user-access-cell.test.tsx › truncated with hidden chips: "+N more (list truncated)"; truncated without hidden chips: "More (list truncated)"` (20-role fixture) | AC3 |
| `user-access-cell.test.tsx › disabled app is named in the chip text (not colour only)` | AC5 |
| `user-access-cell.test.tsx › "+N more" is a native button whose accessible name starts with its visible text and names the user` | AC5 |
| `user-access-cell.test.tsx › without admin:users:read the overflow is plain text, not a button` | R4 |
| `user-access-cell.test.tsx › API strings render as text (role_key with markup stays literal)` | R6 |
| `users-table.test.tsx › Access column header and cells render from the list response` | AC1 |
| `users-table.test.tsx › one POST /users/search per page and no role-assignments request while the sheet is closed` (initial page + next page; count `seen`) | AC2 |
| `users-table.test.tsx` existing loading / empty / error / 403 / 403-on-refetch tests (fixtures with `access`) | AC7 |
| `users-detail-sheet.test.tsx › "+N more" opens the sheet with focus on the Apps & roles heading; Escape returns focus to the button` | AC3, R10 |
| `users-detail-sheet.test.tsx › keyboard: Tab to "+N more", Enter opens the sheet` | AC5 |
| `users-detail-sheet.test.tsx › View details after "+N more" does not move focus to Apps & roles` | AC3 (no focus leak) |
| e2e `pages.e2e.ts › users access column: one search with include access, no role-assignments GET; No roles for ada; cy shows 3 chips and "+1 more" (axe); "+1 more" via keyboard opens cy's sheet at Apps & roles; assign stoktok:viewer to ada -> row shows it without reload; revoke -> No roles` | AC1, AC2, AC3, AC5, AC6, AC7 |

## Approach
1. **Regression first (AC6).** Extend the three assignment-mutation tests in `queries.test.tsx` to expect `usersKeys.lists()` among the invalidated keys; run, see them fail. Then in `useAssignmentMutationOptions.refetchAssignments` add `invalidate(usersKeys.lists())`. It runs on success and on 404 / 409 / unknown outcome (shared by assign and revoke). Do not invalidate `usersKeys.all` (it would also refetch the open sheet's detail and sessions). R9: still not optimistic, no retry.
2. **Request (AC1, AC2, R2).** `toUsersSearchBody` always returns `include: ['access']` (typed via `UsersSearchBody`). Not a `ListParams` option and not in the cache key, so key and request cannot drift (the picker query has its own key and sends no `include`; leave it). Replace the `Promise<Page_UserRead_>` annotation on `usersListQueryOptions` with `Promise<components['schemas']['Page_UserWithAccessRead_'] | components['schemas']['Page_UserRead_']>` (or no annotation, letting `unwrap` infer the same generated union). No runtime throw if `access` is missing: an older or misbehaving API must not break the whole list.
3. **Helpers (`data/access.ts`).** Types only from `components['schemas']` (`UserWithAccessRead`, `AppAccess`, `AccessRole`, `AppStatus`); no hand copies (R2).
   - `hasAccess(u: User): u is UserWithAccessRead` — `Array.isArray(access)`.
   - `accessChips(access)` — walk apps in API order; within an app, aggregate rows by `(role_id, scope kind)`: app-wide rows → one chip `{scope: 'app'}`; org rows → one chip `{scope: 'orgs', count: distinct org_id}`. Keep first-seen order (API order already sorts role key, then app scope first). Chip carries `app`, `appDisabled = app_status === 'disabled'`, `roleKey`, stable `key`.
   - `chipLabel(chip)` → `"<role_key> · App-wide"`, `"<role_key> · 1 org"`, `"<role_key> · N orgs"`, plus `" · app disabled"` when the app is disabled.
   - `summarizeAccess(user)` → `{kind:'missing'} | {kind:'none'} | {kind:'some', visible, hidden: number, truncated}`. `hidden` counts chips beyond `ACCESS_CHIP_LIMIT = 3`; it never claims a total.
4. **Cell (`user-access-cell.tsx`).** Props: `user: User`.
   - missing → `<span className='text-muted-foreground' aria-hidden>—</span><span className='sr-only'>Access not available</span>`.
   - none → muted "No roles".
   - some → `<ul className='flex flex-wrap gap-1'>` of `<li><Badge variant='outline'>{chipLabel}</Badge></li>` for `visible` (text nodes only, R6), then the overflow control if `hidden > 0 || truncated`:
     - visible text: `+{hidden} more` / `+{hidden} more (list truncated)` / `More (list truncated)`;
     - accessible name = visible text + sr-only `, show all access for {email}` (label-in-name, WCAG 2.5.3; email stays in the DOM only, never in URL/logs, R5);
     - `<Can action='users.view' fallback={<span className='text-sm text-muted-foreground'>{same text}</span>}>` wrapping a shadcn `<Button type='button' variant='link' size='sm'>` (visible focus ring);
     - onClick: `openView(user, 'roles')`.
   - No own loading/error state: the list owns them (`queryView`).
5. **Column.** In `users-columns.tsx` after `status`: `{ id: 'access', header: DataTableColumnHeader title 'Access', cell: ({row}) => <UserAccessCell user={row.original} />, enableSorting: false, meta: { className: 'min-w-48 max-w-80 whitespace-normal' } }` (hideable, like `display_name`). No `LongText`.
6. **Opening the sheet at the roles section (AC3).** Decision (see Assumptions): no new tab. Provider gets `sheetFocus` state and `openView(user, focus = null)` = `setCurrentRow(user); setSheetFocus(focus); setOpen('view')`. Row actions "View details" call `openView(user)`. In `UsersDetailSheet`, create `rolesHeading = useRef<HTMLHeadingElement>(null)`, pass it as `headingRef` to `UserRoleAssignments`, and on `SheetContent` set `onOpenAutoFocus={(e) => { if (sheetFocus === 'roles' && rolesHeading.current) { e.preventDefault(); rolesHeading.current.focus() } }}`. Use `onOpenAutoFocus` (not a child effect) so Radix still records the "+N more" button as the element to return focus to on close. The sheet stays on the Details tab (it already resets there on close). If the viewer cannot see the section (`roles.viewAssignments` denied), Radix default focus applies.
7. **e2e fake API.** In `POST /api/v1/users/search`: reject `include` unless `undefined` or an array whose items are all `'access'` (422 via `invalid()`). When it contains `'access'`, map each page item to `{...u, access, access_truncated}`: sort `assignments[u.id]` (all active in the fake) by app key, role key, `org_id === null` first, org id, id; take 20; group consecutive rows by `app` into `{app, app_status: APPS.find(...)?.status ?? 'active', roles: [{assignment_id: a.id, role_id, role_key, org_id, expires_at}]}`; `access_truncated = rows.length > 20`. Type with `components['schemas']['UserWithAccessRead']`. Seed `cy` (disabled user; no existing test opens cy's sheet, no test checks holders of these roles): `admin:super-admin` app-wide, `calechip:member` in Acme and Initech, `calechip:owner` in Acme, `stoktok:operator` app-wide, ids `fffffff1…fffffff5-ffff-4fff-8fff-ffffffffffff`, each with `addDeleteAssignmentRoute`. Chips: 4 → 3 shown + "+1 more". Do not touch `APPS` (dashboard stats depend on it); disabled apps are covered by unit tests.
8. **e2e test.** Update the exact body in `users: server-side email filter …` to `{limit: 10, offset: 0, email, email_match: 'contains', include: ['access']}`. New test as in Tests to write; axe snapshot name `users-access`; open "+1 more" by focusing it and pressing Enter; assert focus on heading "Apps & roles"; close with Escape and assert focus back on the button; for ada, assign `stoktok:viewer` via the existing sheet flow, close, then `expect(row ada).toContainText('stoktok:viewer · App-wide')` without `page.reload`, then revoke and expect "No roles". Count list POSTs only before mutations (refetches after invalidation are expected).
9. **Run** `pnpm format`, then `pnpm typecheck`, `pnpm lint`, `pnpm format:check`, `PLAYWRIGHT_CHROMIUM_PATH=/opt/pw-browsers/chromium pnpm test`, `pnpm build`, `PLAYWRIGHT_CHROMIUM_PATH=/opt/pw-browsers/chromium pnpm e2e`. Record results in impl-log. Branch: `claude/festive-maxwell-eod2g0` (cloud session mandate), base `origin/main`.

Rules: R1 (data only from `POST /users/search`; no per-row calls, no faked totals), R2 (generated types; only `src/api/` client used via existing queries), R4 (column rides on the list's `admin:users:read`; the overflow button gated by `users.view`; list 403 handled by existing `ForbiddenPanel`), R5 (email only in DOM text and the in-memory body; nothing new in URLs or logs), R6 (React text nodes only), R7 (no new tab, no filters, no expiry display), R8 (tests above), R9 (invalidate list after assign/revoke; nothing optimistic), R10 (text not colour, native button, label-in-name, focus management, axe).

## Specialist input used
- api-platform-engineer #1/#Rec "always send include, not a ListParams option" — **adopted**.
- api #2 / Rec "type as Page_UserWithAccessRead_ with a runtime guard that throws" — **partly adopted**: use the generated union and a `hasAccess` type guard per row; no throw, so a missing field degrades to "—" instead of failing the list.
- api #3 truncation is total-per-user, "+N more" cannot be a true total — **adopted**: N counts hidden chips of the returned rows only; truncation is a separate visible label.
- api #4 / frontend #2 "N orgs" per role chip, counting org rows per role — **adopted** (per role chip, distinct `org_id`, split app-wide vs org-scoped into separate chips).
- api #4 / frontend #2 disabled app as text — **adopted** (" · app disabled" in chip text).
- api #6 / frontend "Invalidation gap" — **adopted** with `usersKeys.lists()` (not `usersKeys.all`), regression test first.
- api #7 cache key without include — **adopted as is** (include is constant).
- api #8 / frontend "no extra 403 case" — **adopted**.
- api Rec AC5 / frontend #2 show `expires_at` — **rejected** for the column: not in the ACs or §5.2.1 ("app + role + scope"); one chip can aggregate rows with different expiries; the sheet shows Expires. R7.
- frontend #3 chip limit 3 — **adopted**; api's "~2" not taken (3 keeps typical users fully visible).
- frontend #4 new "Role assignments" tab — **rejected** (see Assumptions): moving the PAN-015c section is outside this ticket; instead open on Details with focus on the "Apps & roles" heading.
- frontend #4 focus return / stable row keys — **adopted** (`onOpenAutoFocus`, existing `getRowId`).
- frontend #6 missing `access` → "—" not "No roles" — **adopted**.
- frontend #8 e2e fake from live `assignments` map, 422 on bad include, cap 20, seeded user, keyboard and axe — **adopted**; disabled app in e2e — **rejected** (would change `APPS` and dashboard stats; unit-tested instead).
- frontend #9 per-app `aria-label` lists — **simplified**: one flat `<ul>` per cell in API (app) order; each chip's role key already starts with the app key (`ROLE_KEY_RE`), so the app is in the text.
- frontend Q6 gating "+N more" on `users.view` with plain-text fallback — **adopted**.

## Assumptions
- **"Role assignments tab" (ticket AC3, spec §5.2.1 "Problem").** The sheet has no such tab: PAN-015c put assignments in the "Apps & roles" section of the Details tab (`users-detail-sheet.tsx:110-112`). The spec's own Proposal line only says "+N more that opens the detail sheet". This plan opens the sheet on Details with focus on the "Apps & roles" heading, which meets the intent without restructuring PAN-015c's sheet (R7). Flagged as a wording conflict, not a blocker; a dedicated tab could be a separate UX ticket if the owner wants it.
- **Layout per app.** Chips are listed flat in API order (grouped by app because the API sorts by app). Each chip shows the full role key, which begins with the app key, so "per app" is legible without separate app headers. Disabled apps are marked on each of their chips.
- **"N orgs" when truncated.** If `access_truncated` is true, the last chip's org count may undercount (the API cut the list). The visible "(list truncated)" label covers this; no total is invented. Follow-up for org-admin-api (non-blocking): a per-user total active-assignment count to allow an exact "+N more".
- **Expiry not shown in the column.** API returns active rows only (Q8); `expires_at` is visible in the sheet.
- **Missing `access`** (API ignored `include`) renders "—" / "Access not available", never "No roles".
- **Refetch on list after mutations** also happens on 404/409/unknown outcome (same pattern as assignments).
- Follow-ups (not in this diff): org-admin-api total-count field (above); a possible "Role assignments" tab (owner/UX decision).

## Blocking questions
None.

## Split proposal
None. Production code is ~250 lines (helpers, cell, column, provider/sheet wiring, 1-line invalidation); the rest is tests and the e2e fake. One screen, one spec feature.

## Screens
| Route | Permission | States (loading / empty / error / 403 / happy) | User actions → mutation | Invalidates |
|---|---|---|---|---|
| `/users` (Access column) | `admin:users:read` (`users.search`, `POST /users/search`) | loading: existing "Loading users…" row; empty: existing "No users yet." / "No users match these filters."; error: existing alert + Retry; 403: existing `ForbiddenPanel`; happy: per row chips `"<role_key> · App-wide \| 1 org \| N orgs[ · app disabled]"`, "No roles", or "—" when `access` is missing; overflow button `+N more` / `+N more (list truncated)` / `More (list truncated)` | Overflow button (needs `users.view` = `admin:users:read`; plain text otherwise) → opens the detail sheet, focus on "Apps & roles". No mutation. | none |
| `/users` detail sheet, "Apps & roles" | assign/revoke `admin:roles:assign` (unchanged) | unchanged | Assign role / Revoke (existing dialogs, R9 confirmation text unchanged) | now also `usersKeys.lists()` (plus existing `roleAssignmentsAll(userId)`, `rolesKeys.holdersOf(app)`; revoke 404 also `usersKeys.detail(userId)`) |

## API calls used
| Method | Path | Params / body | Response type (generated schema) | Error codes handled | org-admin-api ticket |
|---|---|---|---|---|---|
| POST | `/api/v1/users/search` | `{limit, offset, email?, email_match?: 'contains', status?, include: ['access']}` | `components['schemas']['Page_UserWithAccessRead_'] \| components['schemas']['Page_UserRead_']` | 403 (`ForbiddenPanel`), 422 / 5xx / network (fixed error alert + Retry) — existing handling | USR-34 (merged), list on search from PAN-042 |
| POST / DELETE | `/api/v1/users/{user_id}/role-assignments[/{assignment_id}]` | unchanged | unchanged | unchanged; on success, 404, 409, unknown outcome now also invalidate the users list | PAN-015c (existing) |
