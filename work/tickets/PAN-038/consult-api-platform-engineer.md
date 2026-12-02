# PAN-038 consult: api-platform-engineer (read-only)

Checked against org-admin-api `users/router.py` and `schemas.py` and against `src/api/schema.d.ts`, which matches the snapshot.

## Findings

1. **Request.** `UserSearch` (the `POST /users/search` body) takes `include?: "access"[] | null`. It is `extra="forbid"`, so a misspelled key gives a 422. The same body also carries `app` and `role_id`, which are not needed here. `toUsersSearchBody` in `src/features/users/api/queries.ts` has no `include` yet. The drift test only checks that its keys are `UserSearch` properties, so adding `include` fits.

2. **Response is a union.** Both `GET /users` and `POST /users/search` return `Page_UserWithAccessRead_ | Page_UserRead_`. Not a discriminated union: the server picks the shape from `include`, and the type does not tie the two together.
   - `usersListQueryOptions` currently annotates its return as `Page_UserRead_`. That annotation is wrong once `include` is sent, and it would hide `access` from the type checker.
   - `UserWithAccessRead` is `UserRead` plus `access: AppAccess[]` and `access_truncated: boolean`. Both are required on that variant.
   - Fields, per the API source:
     - `AppAccess` is `{app, app_status, roles}`.
     - `AccessRole` is `{assignment_id, role_id, role_key, org_id|null, expires_at|null}`.

3. **Truncation.** The 20-role cap is per user, across all apps, not per app.
   - Order is app key, then role key, then app scope before org scope.
   - `access_truncated` is true only when the user has more than 20 active assignments.
   - The visible roles are a prefix of the full list, so "+N more" cannot be computed from the page; only "20 shown, more exist" is knowable.
   - The API note says the full list is `GET /users/{id}/role-assignments`.

4. **Scope.**
   - `org_id` is null for app-wide assignments. A user holding the same role in 3 orgs appears as 3 `AccessRole` entries with the same `role_key`. "N orgs" therefore means counting entries per `role_key` within an app, not counting distinct roles.
   - Only org ids are returned, no org names. "N orgs" is correct; do not add a per-org name lookup (N+1).
   - `app_status` can be `disabled`; the API includes apps in any status (repository comment, OQ75). Show it as text, not colour only (R10).

5. **Active only.** `access` is not narrowed by the `app` or `role_id` filters. Matters if those filters are ever added: the column would still show all of the user's roles.

6. **Invalidation gap (real bug risk).**
   - `useAssignmentMutationOptions` invalidates only `usersKeys.roleAssignmentsAll(userId)` and `rolesKeys.holdersOf(app)`.
   - The list key is `[...all, 'list', …]`; the assignments key is `[...all, 'detail', id, 'role-assignments']`. The list is a sibling, not a child, so it is not invalidated.
   - AC 6 therefore fails with the current code.
   - `useSetUserStatusMutation` already invalidates `usersKeys.all`, which is too broad here.

7. **Cache key.** `usersKeys.list` omits `include`. Harmless if `include` is always sent; keys collide if it ever varies.

8. **No 403 special case needed.** The route permission is `admin:users:read`; `include` has no separate permission. `access` arrives with the list or not at all, so the existing list 403 handling (R4) covers it.

## Recommendations

- **AC 1, R2.** Always send `include: ['access']` from `toUsersSearchBody`. Do not add it to `ListParams` as an option, so key and request cannot drift. Extend the drift test to assert `'access'` is in the `UserInclude` enum.
- **AC 1, R2.** Type the list query as `components['schemas']['Page_UserWithAccessRead_']`. Cast once, inside the query function, with a runtime guard that items have `access`, rather than letting every consumer narrow the union.
  - Alternative: make `UserWithAccessRead` the row type and fail loudly in tests if the fake API omits `access`.
  - Keep the picker and other callers on `Page_UserRead_`; they do not send `include`.
- **AC 6.** In `useAssignmentMutationOptions.refetchAssignments`, also call `invalidate(usersKeys.lists())`.
  - On success and on 404, 409 and unknown outcome, matching the current pattern.
  - Applies to assign and revoke (shared options).
  - Add a test that fails before the fix: the list refetches after an assign and after a revoke.
- **AC 2.** Count requests with a network-level fake: exactly one `POST /users/search` per page and zero `GET .../role-assignments` while the sheet is closed.
- **AC 3.** Render the first ~2 role chips per row plus a "+N more" button.
  - N is computed only from the returned items, not a total. When `access_truncated` is true, show an extra "more not shown" label.
  - The button needs an accessible name, e.g. "Show all access for <email>". No email in the URL or logs (R5).
  - Target is the existing detail sheet on its Role assignments tab; check the sheet supports opening on a given tab.
- **AC 5.** Text plus icon for disabled apps and expiry, not colour alone. Show `expires_at` as text or in a tooltip.
- **AC 7.** Update the e2e fake API and the unit fakes (`assignment-test-data.ts`) to return `access` and `access_truncated`. Cover: no roles (`access: []`), 20 roles with truncation, mixed app and org scope, a disabled app.

## Risks

- Without the `usersKeys.lists()` invalidation, stale access shows after a revoke. Access-sensitive data (R9).
- If another list consumer reuses `usersListQueryOptions`, the narrowed type could mislead it. Check usages in `src/routes/_authenticated/users/index.tsx` and the status dialog tests.
- A cap of 20 means heavy users always truncate. "+N more" must stay honest and not imply a total.
- Response grows by up to 20 roles per row at `limit` 100 (~2000 entries). Acceptable, but the table should not render all chips.
- `placeholderData: keepPreviousData` can show the previous page's access during paging. Already the pattern, but the loading state should be announced (R10).

## Open questions

- "N orgs" for several roles in one app: per role chip ("editor · 3 orgs") or per app? Recommend per role chip, since the data is per role.
- Is "Role assignments tab" an existing tab key in the sheet, or does it need a prop or search param?
- Should expired or soon-to-expire assignments be marked? The API returns active only, so `expires_at` is informational.
- Follow-up for org-admin-api: a total role count when truncated, to allow "+N more" with a real N. Not needed for v1.
