# PAN-038 consult: frontend-developer (read-only)

## Findings
- `users-columns.tsx` has no Access column. `usersListQueryOptions` (`src/features/users/api/queries.ts`) sends `POST /users/search` without `include`. `toUsersSearchBody` and `usersKeys.list` have no `include`.
- The list return type is hand-cast to `Page_UserRead_`. After PAN-041 the generated schema should carry `access` and `access_truncated`. If it doesn't, that is a PAN-041 gap, and no hand-written types should be added (R2).
- **Invalidation gap (AC6).** `useAssignmentMutationOptions` invalidates `usersKeys.roleAssignmentsAll(userId)` and `rolesKeys.holdersOf(app)`. Both sit under `usersKeys.detail(id)`, so neither reaches `usersKeys.lists()`. Without a change the Access column stays stale after assign or revoke. The `onError` branches for 404, 409 and unknown outcome should refetch the list too.
- The detail sheet (`users-detail-sheet.tsx`) has tabs `details` and `sessions` only. Role assignments are a section inside Details, wrapped in `<Can action='roles.viewAssignments'>`. The AC says "Role assignments tab", but no such tab exists. Opening on that section needs either a new tab or an initial scroll/focus target.
- `UsersProvider` only has `open: 'view' | 'status'` and `currentRow`; no initial-tab state.
- The sheet resets the tab to `details` when closed, so the opening tab has to be passed in each time.
- Row actions are behind `<Can action={['users.view','users.setStatus']}>`. A "+N more" button must be gated on `users.view` and `roles.viewAssignments`; otherwise render plain, non-interactive text.
- The Access data comes from `users.search` (`admin:users:read`). The same permission gates the assignments endpoint, so there is no extra permission to model. R4 for the column is satisfied by the list's own 403 handling.
- The e2e `POST /users/search` handler already allows `include` as a key but ignores it. It returns plain `USERS` with no `access` and no `access_truncated`. Role assignments are kept per user in the `assignments` map, which starts empty and is mutated by the POST and DELETE routes. A static fixture would drift from it.

## Recommendations
1. **Query (AC1, AC2).**
   - Add `include: ['access']` to `toUsersSearchBody` and always send it. It need not be in the list key; if it becomes optional per caller, put it in the key.
   - One request per page. The column reads only `row.original.access`.
   - Test with a request counter: one `POST /users/search`, zero `GET .../role-assignments` while the table renders.
2. **Cell component** (`user-access-cell.tsx`, pure presentational).
   - Group by `app`. App key as visible text, then chips of `role_key`.
   - Scope as text on each chip: "app-wide" when `org_id` is null; "1 org" / "N orgs" for org-scoped roles, grouping by `role_id` to count distinct `org_id`s (the API returns one row per assignment).
   - An `app_status` marker as text, e.g. "(disabled)", not colour only.
   - `expires_at` as text or a `title`, not colour.
   - A muted "No roles" when `access` is empty.
   - API values as is; no permission computation (AC4).
   - React text nodes only (R6).
3. **Truncation (AC3).**
   - About 3 chips per cell, then `<button type='button'>+N more</button>`; N is the count of hidden role rows. When `access_truncated` is true, label "+N more (list truncated)", since the real count can exceed 20.
   - If `access_truncated` is true and nothing is hidden by the chip limit, still render a button, e.g. "More roles… (list truncated)".
   - `aria-label` with the target, e.g. "Show all role assignments for {email}".
   - Not a tooltip or hover target; a native button so Tab, Enter and Space work.
   - Click: `setCurrentRow(user); setOpen('view', 'roles')`. Pass the initial tab through the provider, or a `viewTab` state.
4. **Sheet.**
   - Preferred: add a third tab "Role assignments" (gated by `roles.viewAssignments`) and move `UserRoleAssignments` into it, matching the ticket and spec wording.
   - Pass `initialTab` in; reset it on close.
   - The sheet is a Radix `Dialog` and returns focus to the trigger on close. If the row re-renders and the button unmounts, focus is lost. Keep row `key`s stable (the default TanStack row id) and test that focus returns.
   - If the tab move is out of scope, say so in the plan; otherwise the AC is not met as written.
5. **Invalidation (AC6).** In `useAssignmentMutationOptions`, add `invalidate(usersKeys.lists())` inside `refetchAssignments`. Both the revoke and assign dialogs use this hook. Tests in `queries.test.tsx` and the dialog tests: after success the list refetches and the new chip appears; a 409 error also refetches the list.
6. **States (AC4, AC7).**
   - The list view handles loading, empty, error and 403 through `queryView`; keep it. The Access cell adds no state of its own.
   - Tests: loading skeleton; empty list; 500 with retry; 403 shows `ForbiddenPanel`; rows with no roles; truncation (20 roles plus `access_truncated: true`); a role in several orgs; a disabled app.
   - Missing `access` (older API, include ignored) should render "—", not "No roles", so it is not read as an asserted fact. Decide this explicitly.
7. **Column definition.**
   - `id: 'access'`, `enableSorting: false`, `enableHiding: true`, `DataTableColumnHeader` title "Access".
   - Check the column-visibility toggle does not assume fixed columns.
   - Wide column: `max-w` with wrapping flex chips; no `LongText` truncation for the chips.
8. **e2e fake API (`e2e/support/fake-api.ts`).**
   - In `POST /users/search`, when `b.include` includes `'access'`, map each user from the live `assignments[u.id]` map, grouped by app: `{app, app_status, roles:[{assignment_id, role_id, role_key, org_id, expires_at}]}`, plus `access_truncated` (false by default). Assign and revoke then change the next list response.
   - Validate `include` is an array of known values (`'access'`), 422 otherwise.
   - Cap at 20 roles with `access_truncated` set.
   - Seed at least one user with several roles. e2e cases: Access column visible; assign a role, then the column refreshes without reload; "+N more" opens the sheet; keyboard-only open via Tab and Enter; axe check on `/users` (`e2e/support/a11y.ts`) passes.
   - Update `a11y-known-issues.ts` only if a real known issue is added.
   - Count requests in e2e too: no `GET .../role-assignments` while the sheet is closed.
9. **a11y (R10).**
   - Chips are a `<ul>`/`<li>` (or plain text list), with an `aria-label` per app group, e.g. "Roles in {app}".
   - Chip text "{role_key} · app-wide" or "{role_key} · 3 orgs"; no colour or icon alone.
   - Chip contrast ≥ 4.5:1; visible button focus ring (shadcn `Button` `variant='link'` or `ghost`, size sm).
   - The sheet keeps its title and description; the tab list has a label.
   - No live region needed for the column on refetch; the mutation dialog's toast announces the result.

## Risks
- Without the `usersKeys.lists()` invalidation, AC6 fails silently and no existing test would catch it.
- Wide cells with many chips can break the sticky-email layout on small screens (`max-md:sticky`). Check narrow widths.
- `include: ['access']` makes the list heavier; bounded by 20 roles per user and 100 users per page.
- Existing tests that mock `POST /users/search` without `access` will render "—" or "No roles" depending on the missing-field decision. Check fixtures in `users-table.test.tsx` and `queries.test.tsx`.
- If PAN-041's generated types were missing, the column could not be written type-safely (hard dependency).
- A role removed while the list is open shows stale chips until refetch; acceptable, the sheet is the live source.

## Open questions
1. Is a new "Role assignments" tab in scope, or does "+N more" open the sheet on Details and scroll to the section? The AC says "tab", but none exists.
2. When `access` is absent, render "—" or "No roles"?
3. How many chips before "+N more" (proposal: 3), and does N count roles or app groups?
4. "N orgs": distinct orgs per role, or per app?
5. Show `app_status` (disabled apps), and how? The API provides it; the ticket is silent.
6. "+N more" gated on `users.view`: a user lacking it sees the column but gets plain text. Acceptable?
