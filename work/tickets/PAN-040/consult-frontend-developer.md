## PAN-040 consult (frontend-developer, read-only)

### Findings
- The API contract is already in the repo snapshot. `src/api/openapi.json` has `app` and `role_id` on `GET /users`, and the 422 reasons `unknown_app`, `unknown_role`, `role_not_in_app` and `email_required`. The `UserSearch` body (~line 21867) is the same schema. I did not confirm that `app` and `role_id` are in `src/api/schema.d.ts`, because my grep for the `UserSearch` type there matched nothing. Check that `UsersSearchBody` has `app` and `role_id`. If it doesn't, regenerate the types and run the existing drift test.
- URL state is in `src/features/users/data/schema.ts`: `usersSearchSchema` has `page`, `pageSize` and `status`, each with `.catch`. `src/routes/_authenticated/users/index.tsx` only wires `validateSearch`.
- `src/features/users/components/users-table.tsx` uses `useTableUrlState`, which handles the `status` column filter and paging. The email is local state and is not in the URL (R5, ADR 0005).
- `src/features/users/api/queries.ts` builds the request through `ListParams`, `usersKeys.list`, `toUsersListParams` and `toUsersSearchBody`. Adding `app` and `role_id` means touching all four, plus the key, so the cache key and the request body can't drift apart.
- Role options already have a query: `roleDefinitionsQueryOptions` and `allRoleDefinitionsQueryOptions` in `src/features/roles/api/queries.ts`. There is also an app picker in `src/features/users/components/assign-pickers.tsx` and `role-assign-dialog.tsx`, which may be reusable.
- `src/features/users/data/errors.ts` and `src/features/apps/data/errors.ts` (`firstReason`) already map 422 reasons. 403 handling is the `ForbiddenPanel` / `queryView` pattern in `users-table.tsx`. `view.status === 'forbidden'` currently replaces the whole table.
- The only live region is `role='status'` on "Loading users…". There is no result-count announcement yet.

### Recommendations
1. **Schema (AC2).** Add `app: z.string().optional().catch(undefined)` to `usersSearchSchema`. Add `role_id: z.string().uuid().optional().catch(undefined)`.
   - Use the same key grammar as `app-schema.ts` for `app`.
   - Drop `role_id` in the schema when `app` is absent, or let the API answer it. Pick one and test it.
   - Add cases to `schema.test.ts`: malformed value, valid round-trip, and `role_id` without `app`.
2. **Filter wiring (AC1–AC3).** Add `app` and `role_id` to the `useTableUrlState` `columnFilters` config as `type: 'string'` entries, or write them with `navigate` directly.
   - Changing any filter must reset `page` to 1. Check that `useTableUrlState` already does this for filter changes, and add a test.
   - Changing the app must clear `role_id` in the same `navigate` call, so no request goes out with a stale role. This also covers clearing the app (AC3).
3. **Request body (AC1).** In `toUsersListParams`, omit `app` and `role_id` when empty, as is done for `email`. In `toUsersSearchBody`, send `app` and `role_id` only when set.
   - Add both to `usersKeys.list`.
   - Add a body test per control. The body keeps `include: ['access']`.
4. **Controls.** Build two native-labelled selects or a shadcn Combobox, "App" and "Role".
   - The role control is disabled, or not rendered, until an app is chosen. Its options come from `allRoleDefinitionsQueryOptions(app)`.
   - Show a visible label and a "Clear" / "Any" option.
   - If the role list fails or returns 403, show an inline error on the role control and don't block the table.
   - If the URL carries a `role_id` that is not in the loaded options, show it as "unknown role" and let the API's 422 show on the control. Don't silently drop it.
5. **Errors (AC4).** Map 422 reasons to the filter concerned:
   - `unknown_app`: app control.
   - `unknown_role` and `role_not_in_app`: role control.
   - Render the message with `aria-invalid` and `aria-describedby` linked to it.
   - Keep the filter bar visible on a 422, so the user can fix it. Don't use the page-level error panel for 422.
   - `email_required` should not occur here, because empty emails are omitted.
   - For 403, the current full-panel `ForbiddenPanel` is acceptable. It is shown, not swallowed. If `GET /apps/.../role-definitions` returns 403, that is a separate inline message.
6. **Result count (AC5, R10).** Add a visually-hidden `role='status'` (`aria-live='polite'`) element that reads "N users" or "No users match", from `q.data.total`. Update it only when `settled` (not while `isPlaceholderData`), so it isn't announced twice.
7. **Empty state.** Reuse the existing empty row. When filters are active, mention them and offer "Clear filters". `filtered` at line 99 must include `app` and `role_id`.
8. **Tests (AC6).** Put them in `users-table.test.tsx` and `queries.test.tsx`: body per control, URL round-trip, page reset, role clears on app change and on app clear, empty, 422 per reason, 403.
   - Mock the API at the network layer.
   - Update the e2e fake API so `POST /users/search` accepts `app` and `role_id`. Locate it under the e2e or fake-API folder; I did not search for it. It should return 422 `unknown_app`, `unknown_role` and `role_not_in_app` for known bad inputs.

### Risks
- A stale `role_id` after an app change would give a spurious `role_not_in_app` 422 if the two are not cleared atomically.
- `keepPreviousData` / `placeholderData` can show the old filter's rows with the new filter's count. Announce only when `settled`.
- `useTableUrlState` may only support the array and string types it already uses. Check that `type: 'string'` is available before relying on it.
- Role options are one query per app. Use a short `staleTime`. Roles can change, and `useAssignmentMutationOptions` already invalidates `rolesKeys.all(app)`.
- Don't put the email into the URL while adding filters (R5).
- The "Access" column from PAN-038 already exists via `include: ['access']`. Keep that in the body.

### Open questions
- Should the app and role filters live in the existing `DataTableToolbar` `filters` array (faceted, multi-select style), or be separate single-select controls? Both are single-value in the API, so I recommend single-select.
- On a 403 for `GET /apps/{key}/role-definitions`, should the role filter be hidden or show an inline notice? I recommend an inline notice.
- Do the e2e fakes already live in the repo, and who owns them? The ticket assumes they do.
