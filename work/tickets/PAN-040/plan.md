Status: READY

# Plan — PAN-040: Filter users by app and role

## Scope summary
- `docs/spec-v1.md` §5.2.1: *"**Filter (Q11 — yes, 2026-11-25).** "Has a role in app X" / "has role R" filters on the list. `GET /users` filters today only by `email` and `status` — **gap**."* The gap is closed: line 161 says *"The §5.2.1 and §5.2.2 gaps are closed: USR-34, USR-35 and USR-36 are merged"*.
- §5.2.1 *"Decided (Q8, 2026-11-25): "access" = active role assignments only"*. The API already applies this. Its OpenAPI description for `app` says *"Only users with at least one active (not expired) assignment of any role of this app"*. The UI does not compute anything.
- §8 Q11: *"answered 2026-11-25: yes."*
- API contract (snapshot `src/api/schema.d.ts`, which is already generated, so no regeneration is needed):
  - `search_users_api_v1_users_search_post` body, lines 11539–11572: `app?: string | null` and `role_id?: string | null`, next to `email`, `email_match`, `status`, `include`, `limit` and `offset`.
  - The 422 description at line 11642: *"validation_error (body shape) or unprocessable with reason unknown_app, unknown_role, role_not_in_app or email_required"*.
  - `GET /users` param docs, lines 11471–11474: unknown key → `unknown_app`; unknown role → `unknown_role`; *"with `app`, a role of another app -> reason `role_not_in_app`"*.
- `work/decisions.md`: no entry about filters. D1 (the org picker default) does not apply.
- ADR 0005 and R5: the email stays out of the URL. Only `app` and `role_id` are added to the URL. Neither is PII.

## Acceptance criteria → verification
| # | Criterion | How the reviewer verifies it |
|---|---|---|
| 1 | The app filter, and the role filter once an app is chosen, are sent to the API. Role options come from `GET /apps/{key}/role-definitions`. The table shows only what the API returns. | `users-table.test.tsx` › "choosing an app sends app in the POST body…", "role is disabled until an app is chosen; its options come from GET /apps/{key}/role-definitions", "choosing a role sends app and role_id…"<br>`queries.test.tsx` › "toUsersSearchBody: app / role_id only when set". |
| 2 | Filters combine with the email search and the status filter. `app` and `role_id` live in the URL search params, are zod-validated, and malformed values fall back to the defaults. Changing a filter resets to page 1. | `schema.test.ts` (malformed, round-trip, role_id without app)<br>`users-table.test.tsx` › "URL round-trip…", "app/role change resets page…", "filters combine: email + status + app + role in one body". |
| 3 | Clearing the app filter also clears the role filter. | `users-table.test.tsx` › "changing or clearing the app clears role_id in the same navigation; no request carries a stale role". |
| 4 | 422 reasons are shown on the filter they concern. A 403 is shown, not swallowed. | `errors.test.ts` › `usersFilterError` cases<br>`users-table.test.tsx` › "422 unknown_app on App…", "422 unknown_role / role_not_in_app on Role…", "403 renders ForbiddenPanel" (existing), "role list 403 shows an inline notice and the table still loads". |
| 5 | The controls are labelled and keyboard reachable. The result count is announced (R10). | `users-table.test.tsx` queries the controls by `getByRole('combobox', { name: 'App' / 'Role' })` and drives them with the keyboard<br>"result count is announced in a polite status region once settled"<br>e2e `expectNoSeriousA11y(page, 'users-filters')`. |
| 6 | Tests: request body per control, URL round-trip, page reset, empty, error and 403. The e2e fake API accepts the new fields. | All of the tests listed below.<br>`e2e/support/fake-api.ts` filters by `app` / `role_id` and returns the 3 reasons.<br>`pnpm e2e` › the new "users filter by app and role" test. |

## Ming verification after merge
- After deploy, on `admin-portal.mmlabs.online`:
  - Pick a real app and role on `/users`. Check the result against that role's holders list (Roles → role → holders).
  - Open a URL with a mistyped `?app=` key and check that the App control shows "This app doesn't exist."
- This is a real-API sanity check only. Local verification is fully covered by the tests.

## Files to create / modify
| File | Change | Required because | High path? |
|---|---|---|---|
| `src/features/users/data/schema.ts` (l.21–25) | Add `app` (matches `APP_KEY_PATTERN` from `@/features/apps/data/app-schema`, `.optional().catch(undefined)`) and `role_id` (`z.uuid().optional().catch(undefined)`) to `usersSearchSchema`. Drop `role_id` when `app` is absent. | AC2 | no |
| `src/features/users/data/schema.test.ts` | New cases. | AC2, AC6 | no |
| `src/routes/_authenticated/users/index.tsx` | Comment only (l.5–7): `app` and `role_id` are also URL state. | Accuracy | no |
| `src/features/users/api/queries.ts` (l.23–28, 51–60, 90–122) | Add `app?` and `role_id?` to `ListParams`, `usersKeys.list`, `toUsersListParams` and `toUsersSearchBody`. | AC1, AC2 | no |
| `src/features/users/api/queries.test.tsx` | Key, params and body cases. Extend the drift test at l.142. | AC6 | no |
| `src/features/users/data/errors.ts` | New pure `usersFilterError(error)`: maps a 422 to `{ field: 'app' \| 'role', text }`, or returns `null`. | AC4 | no |
| `src/features/users/data/errors.test.ts` | Mapper cases. | AC4, AC6 | no |
| `src/lib/permissions/registry.ts` (`ACTIONS`, near l.131–240) | New action `'users.filterByAccess': perm('admin:apps:read', 'GET /api/v1/apps', 'GET /api/v1/apps/{key}/role-definitions')`. | R4: the filter options need `admin:apps:read`. The existing drift test in `registry.test.ts` l.33 checks it against the OpenAPI. | no |
| `src/features/users/components/users-access-filters.tsx` (new) | Labelled single-select controls for App and Role, with inline errors and notices. | AC1, AC3–AC5 | no |
| `src/features/users/components/users-table.tsx` | Wire the URL state, the filters, the 422 routing, the `filtered` flag (l.99) and the result-count live region. | AC1–AC5 | no |
| `src/features/users/components/users-table.test.tsx` | Component tests. Adjust the tests at l.141 and l.283 only if they start seeing new calls (see Approach step 5). | AC6 | no |
| `e2e/support/fake-api.ts` (l.406–477) | `POST /users/search`: validate and filter by `app` / `role_id`, and return 422 for the 3 reasons. | AC6 | no |
| `e2e/pages.e2e.ts` | One new test, appended near the users-access test (l.765). | AC6, AC5 (axe) | no |

No High paths are touched. `src/api/schema.d.ts` and `src/api/openapi.json` are **not** changed: the snapshot already has both fields.

Not touched (R7): `src/components/data-table/filter-select.tsx`. It has no props for disabled, error or `aria-describedby`. Changing it would touch the apps and organizations toolbars, so the users filters get their own component. Unifying the two is a follow-up.

## Data model / migration
None.

## API contract
No endpoint change. This ticket consumes the following.

| Method | Path | Request | Response | Codes | Permission |
|---|---|---|---|---|---|
| POST | `/api/v1/users/search` | Existing body, plus `app?: string` and `role_id?: uuid`. Both are sent only when set; never `null`. `include: ['access']` stays. | `Page_UserWithAccessRead_` | 200<br>403<br>422: `validation_error`, or `unprocessable` with `details[0].reason` ∈ `unknown_app`, `unknown_role`, `role_not_in_app`, `email_required` | `admin:users:read` |
| GET | `/api/v1/apps?limit=100&offset=0` | Via the existing `appsListQueryOptions`. | `Page_AppRead_` | 200, 403 | `admin:apps:read` |
| GET | `/api/v1/apps/{key}/role-definitions` (all pages) | Via the existing `allRoleDefinitionsQueryOptions(app)` (`src/features/roles/api/queries.ts` l.93). | `RoleDefinition[]` | 200, 403, 404 | `admin:apps:read` |

## Tests to write
| Test (file › name) | Covers |
|---|---|
| `schema.test.ts` › "keeps a valid app key and role_id (round-trip)" | AC2 |
| `schema.test.ts` › "malformed app (uppercase, too long, non-string) and non-UUID role_id fall back to undefined; page/status kept" | AC2 |
| `schema.test.ts` › "role_id without app is dropped" | AC2, AC3 |
| `queries.test.tsx` › "usersKeys.list includes app and role_id only when set; different app → different key" | AC1 (cache key and body can't drift) |
| `queries.test.tsx` › "toUsersListParams passes app/role_id through; omits empty ones" | AC1 |
| `queries.test.tsx` › "toUsersSearchBody: app / role_id only when set; never null; include ['access'] kept" | AC1 |
| `queries.test.tsx` › extend the drift test (l.142): "toUsersSearchBody keys incl. app and role_id are UserSearch properties" | contract drift |
| `errors.test.ts` › "usersFilterError: unknown_app → app; unknown_role and role_not_in_app → role; validation_error loc body.app / body.role_id → app / role; email_required, other reasons, 403, 500 → null; never the server text" | AC4 |
| `users-table.test.tsx` › "App combobox is labelled; choosing stoktok sends app:'stoktok' in the POST body and sets ?app=stoktok" | AC1, AC2, AC5 |
| `users-table.test.tsx` › "role is disabled until an app is chosen; its options come from GET /apps/{key}/role-definitions" | AC1 |
| `users-table.test.tsx` › "choosing a role sends app + role_id and sets ?role_id=" | AC1, AC2 |
| `users-table.test.tsx` › "URL round-trip: initial search {app, role_id} → first POST body carries both and the controls show them" | AC2 |
| `users-table.test.tsx` › "filters combine: email + one status + app + role in one body" | AC2 |
| `users-table.test.tsx` › "app/role change from page 3 resets page (search.page undefined; offset 0)" | AC2 |
| `users-table.test.tsx` › "changing or clearing the app clears role_id in the same navigation; no request carries a stale role" | AC3 |
| `users-table.test.tsx` › "Reset clears app and role too" | AC3 |
| `users-table.test.tsx` › "empty with app filter: 'No users match these filters.'" | AC6 (empty) |
| `users-table.test.tsx` › "result count is announced in a polite status region once settled ('25 users' / 'No users match these filters')" | AC5 |
| `users-table.test.tsx` › "422 unknown_app: error text on App (aria-invalid, aria-describedby), filters stay, no generic alert" | AC4 |
| `users-table.test.tsx` › "422 unknown_role and role_not_in_app: error on Role" | AC4 |
| `users-table.test.tsx` › "role_id in URL not among options shows 'Unknown role' rather than dropping it" | AC4 |
| `users-table.test.tsx` › "role list 403 shows an inline notice on Role; the table still loads" | AC4 (403) |
| `users-table.test.tsx` › "without admin:apps:read the App/Role controls are hidden; the list still works" | R4 |
| `users-table.test.tsx` › existing "403 renders ForbiddenPanel…" (l.190) and "error shows an alert and Retry…" (l.173): keep them green | AC4, AC6 (error, 403) |
| `e2e/pages.e2e.ts` › "users filter by app and role: pick calechip then member by keyboard → POST body has app + role_id, rows narrow; ?app=nope → App shows unknown app (axe users-filters)" | AC6 (fake API accepts the fields), AC5 |

## Approach
1. **Schema** (`data/schema.ts`)
   - Add the following:
     ```ts
     app: z.string().regex(APP_KEY_PATTERN).optional().catch(undefined),
     role_id: z.uuid().optional().catch(undefined),
     ```
   - Then `.transform((s) => (s.app ? s : { ...s, role_id: undefined }))`. The role control only exists under an app (AC1, AC3). If TanStack Router's `validateSearch` typing rejects the transform, drop `role_id` without `app` in `toUsersListParams` instead, keep the same test, and record this in impl-log.
   - The email stays absent (R5).
2. **Queries** (`api/queries.ts`)
   - Add `app?: string` and `role_id?: string` to `ListParams`.
   - `usersKeys.list` spreads them only when set, like `email` and `status`.
   - `toUsersListParams({ pagination, status, email, app, roleId })` passes `role_id` only when `app` is set.
   - `toUsersSearchBody` spreads `app` and `role_id` only when set. Never send `null`.
3. **Error mapper** (`data/errors.ts`): `usersFilterError(error)` returns the following, or `null` for anything else so the existing generic alert path stays:

   | API answer | Control | Fixed text |
   |---|---|---|
   | 422 `unprocessable`, reason `unknown_app` | app | "This app doesn't exist." |
   | 422 `unprocessable`, reason `unknown_role` | role | "This role doesn't exist." |
   | 422 `unprocessable`, reason `role_not_in_app` | role | "This role isn't in the chosen app." |
   | 422 `validation_error` with `bodyFields` field `app` | app | "Invalid app key." |
   | 422 `validation_error` with `bodyFields` field `role_id` | role | "Invalid role id." |

   - It uses `firstReason` and `bodyFields` from `@/features/apps/data/errors`.
   - Never show the server message (ADR 0004 pattern).
4. **Permission** (`registry.ts`): add the `users.filterByAccess` action. Wrap the filter controls in `<Can action='users.filterByAccess'>`, which hides them when denied. This is advisory (`unknown` renders), and the API's 403 on the apps or roles reads is still shown inline. `POST /users/search` itself stays `admin:users:read`.
5. **`users-access-filters.tsx`** (new): props `{ api, app, roleId, onAppChange, onRoleChange, error }`.
   - **Controls.** Use shadcn `Select` (`@/components/ui/select`) with a visible `<Label htmlFor>` for "App" and "Role", and an "All apps" / "Any role" sentinel item, like `filter-select.tsx` l.11–12.
   - **App options.**
     - Load `appsListQueryOptions({ limit: 100, offset: 0 }, api)` with `enabled: open || app !== undefined`, so it only loads when the App select is opened or an app is in the URL.
     - This keeps the existing blanket `fakeApi(() => usersPage())` tests free of extra calls: their responder would feed user rows into the select. So tests at l.141 and l.283 should not need changes. If they do, narrow them to exclude `GET /api/v1/apps` and note it.
     - Label each option `name (key)`. Show a "Loading apps…" disabled item while loading.
   - **Role options.**
     - Load `allRoleDefinitionsQueryOptions(app, api)` with `enabled: !!app`, and label each option `role.key`.
     - Without an app, the Role control is disabled and carries a linked hint: "Choose an app first".
     - If `roleId` is set but not among the loaded options, add one item "Unknown role (<first 8 chars>)" so the value stays visible. The API's 422 then shows on the control.
   - **Errors.**
     - `error.field` renders `<p id role='alert' class='text-destructive'>`, linked with `aria-invalid` and `aria-describedby` on that trigger.
     - A 403 or error on the apps or roles read renders inline under that control: `ForbiddenPanel variant='inline'`, or "Couldn't load roles." with Retry. It never blocks the table.
   - **No HTML sinks** (R6): app names and role keys render as text in `<bdi>`.
6. **`users-table.tsx`**
   - Add `{ columnId: 'app', searchKey: 'app', type: 'string' }` and `{ columnId: 'role_id', searchKey: 'role_id', type: 'string' }` to the `useTableUrlState` `columnFilters` config (l.54). `type: 'string'` is supported (`use-table-url-state.ts` l.36, 94–98, 171–175). `onColumnFiltersChange` already sets `page: undefined` (l.184–190), so page reset is free.
   - Read `app` and `roleId` from `columnFilters` like `status` (l.60–61), and pass them to `toUsersListParams`.
   - **App change.** Call `table.setColumnFilters((prev) => [...prev.filter((f) => f.id !== 'app' && f.id !== 'role_id'), ...(next ? [{ id: 'app', value: next }] : [])])`. That is one update and one `navigate`, with `app` set and `role_id` removed (AC3: no stale role request).
   - **Role change.** Replace only the `role_id` entry.
   - The toolbar's Reset (`toolbar.tsx` l.70–82) calls `resetColumnFilters`, so it clears both.
   - Render `<UsersAccessFilters>` next to `DataTableToolbar` (l.109–116), inside the same flex container.
   - Line 99: `filtered` also includes `app || roleId`.
   - **422 routing.**
     - Compute `const filterError = usersFilterError(q.error)`.
     - When it is non-null, the body row shows a plain message: "No results. Fix the highlighted filter." There is no generic alert, and the filter bar stays.
     - Otherwise the existing `view.status === 'error'` branch is unchanged. That keeps l.299/l.318 tests green.
     - A 403 keeps the full `ForbiddenPanel` (l.90–97), which is shown, not swallowed.
   - **Result count (R10).** Add `<p role='status' aria-live='polite' className='sr-only'>{settled ? countText : ''}</p>`, where:
     - `countText` = `total === 0 ? (filtered ? 'No users match these filters' : 'No users') : `${total} users``.
     - `settled` is already defined at l.85, so a placeholder page is never announced.
7. **e2e fake API** (`fake-api.ts` l.406–477). `app` and `role_id` are already in `allowed` (l.414–415). Add:
   - **Shape check.** Return `invalid()` unless `app` matches `/^[a-z][a-z0-9-]{1,31}$/` and `role_id` is a UUID string.
   - **422 checks** via the same envelope as l.450–456:
     - `unknown_app` when `app` is not in `APPS`.
     - `unknown_role` when `role_id` is not in any `ROLES[*]`.
     - `role_not_in_app` when `app` is given and the role is not in `ROLES[app]`.
   - **Filter.** Keep only users with an `assignments[u.id]` row matching `app` / `role_id` and not expired (`expires_at === null || expires_at > now`).
   - **Users with no assignments.** `assignments[u.id]` may be undefined for users without rows: guard it with `?? []`. `accessOf` already assumes the key exists, so check how it is seeded before relying on it.
8. **e2e test** (`pages.e2e.ts`)
   - Use seeded assignments (cy holds `calechip:member`, per l.777). Steps:
     1. Sign in to `/users`.
     2. Open App by keyboard and choose `calechip`. Choose `member`.
     3. Assert the last search body has `app: 'calechip'` and `role_id: CALECHIP_MEMBER_ID`, and that only cy's row remains.
     4. Run `expectNoSeriousA11y(page, 'users-filters')`.
     5. `goto('/users?app=nope')` and check that App shows "This app doesn't exist."
   - The schema accepts `nope` (it is valid key grammar), and the fake returns `unknown_app`.
9. Run every check in `loop.config.md`, including `pnpm e2e`, because the plan lists an e2e test.

Rules: R1 (only API data, no client-side filtering), R2 (types from `schema.d.ts`, queries via `src/api`), R4 (`users.filterByAccess`, 403 handled inline and at page level), R5 (email still not in the URL; app keys and role ids are not PII), R6 (text only), R7 (`filter-select.tsx` untouched), R8 (all checks), R10 (labels, linked errors, live count, keyboard via Radix Select).

## Specialist input used
`consult-frontend-developer.md`:
- **Adopted:**
  - Rec 1, schema with `.catch`; `role_id` is dropped without `app` (the choice made and tested).
  - Rec 2, `useTableUrlState` `type: 'string'` (verified as supported), with the app change clearing `role_id` atomically.
  - Rec 3, key, params and body, plus the drift test.
  - Rec 4, single selects, role disabled until an app is chosen, an inline error on role list failure or 403, and "unknown role" kept visible.
  - Rec 5, the 422 → control mapping with `aria-invalid` / `aria-describedby`, and the full-panel 403 kept.
  - Rec 6, a count announced only when `settled`.
  - Rec 8, the test list and fake API 422s.
  - Risks: no stale role, no email in the URL, `include: ['access']` kept.
- **Partly adopted:** Rec 7, the empty state. `filtered` is extended, but no new "Clear filters" button is added because the toolbar's existing Reset already clears all filters (R7).
- **Verified, not needed:** the schema regeneration in the Findings (`schema.d.ts` l.11546 and l.11570 already have `app` and `role_id`). The e2e fake API was located at `e2e/support/fake-api.ts`, and its `allowed` list already includes both keys.
- **Open questions answered as defaults:** single-select (Q1); inline notice on role-definitions 403 (Q2); the fakes live in `e2e/support/` and this repo owns them (Q3).

## Assumptions
- **Shared files with PAN-039** (it runs first in batch 2026-12-06-1; rebase PAN-040 on it):
  - `src/features/users/components/users-table.tsx`: PAN-039 enables row selection and adds the bulk bar. PAN-040 edits the `useTableUrlState` config (l.54), the `toUsersListParams` call (l.63), `filtered` (l.99), the toolbar area (l.109–116) and adds the status region. Expect conflicts around `useReactTable` options and the toolbar block.
  - `src/features/users/components/users-table.test.tsx`: PAN-039 rewrites the l.368 "no checkboxes" test. PAN-040 only adds tests.
  - `src/features/users/api/queries.ts` and `queries.test.tsx`: PAN-039 adds a bulk-assign mutation. PAN-040 edits `ListParams`, `usersKeys.list` and the two mappers. These are separate regions.
  - `src/features/users/data/errors.ts` and `errors.test.ts`: PAN-039 likely adds a bulk-error mapper. PAN-040 appends `usersFilterError`.
  - `src/lib/permissions/registry.ts`: both may add `ACTIONS` entries.
  - `e2e/support/fake-api.ts` and `e2e/pages.e2e.ts`: PAN-039 likely adds the bulk endpoint and an e2e test.
- **Selection reset (spec §5.2.2 item 1: "Selection clears on page/filter change").** Once PAN-039 is in, the implementer checks that changing App or Role also clears the selection. If PAN-039 keys its reset on specific filters rather than on the list params or query key, add `app` and `role_id` to that reset and one test.
- **Ming default (non-blocking).** Staff without `admin:apps:read` but with `admin:users:read` do not see the App and Role controls. A URL carrying `?app=` still filters, and the toolbar Reset clears it. Recommended default: hide the controls (R4: hide or disable). Alternative: show them disabled with "Requires admin:apps:read".
- **Ming default (non-blocking).** "Has role R" across all apps (`role_id` without `app`, which the API allows) is not offered. The role is chosen under an app, as AC1 says ("once an app is chosen"). Recommended default: keep it that way.
- **App options** are the first 100 apps (`limit` ≤ 100, the same as the assign dialog). The ecosystem has far fewer. Paging the select is a follow-up if that changes.
- **Label language** follows ADR 0008, as other screens do (English labels).

## Blocking questions
None.

## Split proposal
None. This sits at the upper edge of one cycle: about 250 product lines plus tests, mostly in the new `users-access-filters.tsx`. A split would separate AC1 from AC3/AC4, which cannot be verified apart.
