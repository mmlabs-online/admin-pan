CONSULT (ux-architect), PAN-039. Read-only; based on ticket.md, role-assign-dialog.tsx, assign-pickers.tsx, api/queries.ts, users-table.tsx, bulk-actions.tsx and src/api/schema.d.ts.

## Findings
- **Selection is off today.** `src/features/users/components/users-table.tsx:75` has `enableRowSelection: false`. `getRowId` is already `row.id`. `users-table.test.tsx:368` asserts there are no checkboxes and no bulk toolbar, so that test must be rewritten, not just extended.
- **The table is a manual-pagination server table.** Paging and status live in the URL via `useTableUrlState`. The email filter is local state, debounced 300ms. TanStack row selection keyed by id would survive page changes by default, which conflicts with the AC that selection is limited to the page and clears on change.
- **A bulk bar already exists.** `src/components/data-table/bulk-actions.tsx` has `DataTableBulkActions`. It announces the count in a live region, handles Escape and clear, and is entity-generic. Reuse it with `entityName='user'`. Check that the wording "N selected · Assign role…" fits, and that its `getFilteredSelectedRowModel` count is right with manual filtering.
- **The API types are generated.** `AssignmentBatchRead`, `AssignmentBatchItem` (`status`: `BatchItemStatus`, `error {code, message}`, `expires_at`, `assignment_id`) and the `assignment-batches` path already exist in `src/api/schema.d.ts`. No hand-written types are needed (R2).
- **No batch mutation yet.** `useAssignRoleMutation` is built on `useAssignmentMutationOptions`. That helper takes `{userId, app}` and invalidates `roleAssignmentsAll(userId)`, `rolesKeys.all(app)` and `usersKeys.lists()`. It is not directly reusable for a batch.
- **`RoleAssignDialog` is single-user.** Its target is either `{kind:'user'}` or `{kind:'role'}` (the role is fixed). It owns the app, role, scope and expiry form, the `OrgPicker` with its PAN-049 default, the form/confirm phases with focus management, an `inFlight` ref, and the privileged and `admin:*` hints.
- **The org default is wired by three state variables.** `OrgPicker` takes `autoSelectDefault`, `selectedIsDefault` and `onSelect(org, 'default'|'user')`. The dialog sets `orgDefaultAllowed=true` when the user picks "One organization". The picker keeps the "selected by default" note linked by `aria-describedby`. Decision D1 in `work/decisions.md` applies to this picker only.
- **The `admin` app is already excluded in the ticket (Q10), but the dialog does not exclude it.** It lists all apps. `isSelf` is user-specific and is not needed for batch, because the API handles self-assignment per account.
- **Org-scope hazard.** The org default is accepted in D1 for a single grant. For a bulk grant the blast radius is N users. D1 does not say it covers bulk.

## Recommendations
1. **Selection (AC1)**
   - Set `enableRowSelection: true`.
   - Add a select column with a header checkbox ("Select all on this page", `aria-label`) and row checkboxes labelled "Select <email>". The email is already shown in the table; use `<bdi>` where it is rendered. Support indeterminate state on the header.
   - Clear with `table.resetRowSelection()` in an effect keyed on page index, page size, status filter and the debounced email, so it does not fire on every keystroke.
   - Select-all must cover only the current `rows`. Do not use `getFilteredSelectedRowModel` across pages. Rows have to be stable while the query is in `isPlaceholderData`, so disable the checkboxes, or clear the selection, while the data is not settled. Otherwise the confirm step could name users the staff no longer sees.
   - Show the bulk bar only when `useActionPermission('roles.assign')` is allowed (R4). Hide the checkbox column too when the permission is denied, or the user sees checkboxes with no action.
   - Cap at the page size. The page-size options must not exceed 100. Check the options in `DataTablePagination`; if one is above 100, either cap it or disable the bulk action above 100.
2. **Dialog reuse (AC2)**
   - Do not fork the file. Add a third target kind, `{kind:'users'; users: User[]}`, to `RoleAssignDialog`. The form is the `target.kind === 'user'` branch (app, role, scope, expiry, `OrgPicker`), so it can be shared. Alternative: extract the form into a `RoleAssignFields` component used by both. I prefer the extraction, because the file is already about 690 lines and has a lot of per-user branching: `user`, `isSelf`, the disabled-user note and the `UserPicker`.
   - Filter out `ADMIN_APP_KEY` from the app select in bulk mode.
   - Drop the `isSelf` check in bulk mode. The API decides per account. Show a single note: "If you selected your own account, it may fail".
   - Keep the `admin:*` hint for privileged roles. The API refusal for a super-admin-only role (403) appears as a request-level error.
   - Keep the PAN-049 org default as it is, with the "selected by default" note. Because the blast radius is N users, the confirm step must show the org name and slug prominently. See Open questions.
3. **Mutation**
   - Add `useAssignRoleBatchMutation` in `src/features/users/api/queries.ts`.
   - Call `api.POST('/api/v1/apps/{key}/roles/{role_id}/assignment-batches', …)` and set `retry: false`.
   - Take `meta: { handlesOwnErrors: true }`, the same as `useAssignmentMutationOptions`.
   - On success (200 only), invalidate `usersKeys.lists()`, `usersKeys.roleAssignmentsAll` for each user id (or use a broader prefix), `rolesKeys.all(app)` and the caller's permissions, as in the AC.
   - Also invalidate on 409, and on an unknown outcome (as `useAssignmentMutationOptions` does).
   - Reuse the `inFlight` ref pattern. Disable the submit button with `aria-disabled` (not `disabled`, so focus stays) while pending, and block Escape and overlay close while pending. The existing dialog already does this.
4. **Confirm step (AC3)**
   - Always require the confirm step in bulk mode, not only for privileged roles. This is a mass access change (R9).
   - Show role key and name, app, scope (the org name and slug, or "app-wide"), expiry (with the time zone, as `formatDateTimeZone` does), and the count "N accounts".
   - Show a scrollable list of every email (`max-h` with `overflow-y-auto`, and `tabIndex=0` plus a label so keyboard users can scroll it). Emails go inside `<bdi>`. Flag disabled users with text, not colour only ("disabled").
   - Add the sentence "Accounts that already hold this role are not changed and keep their current expiry." (The API returns `unchanged` with no new expiry.)
   - Focus moves to the confirm container, as the existing `confirmRef` does. Back returns focus to the submit button.
5. **Result view (AC5)**
   - Add a third phase, `'result'`. Focus moves to a heading or container (`tabIndex=-1`), and the container carries an `aria-live` summary, "X assigned, Y unchanged, Z failed". Do not rely on the live region alone, because focus moving is what makes it announced reliably.
   - Use a real table or list with a status column. Each row shows the email (map `user_id` to the selected user, since the API returns ids only), a text status badge, and the API's `error.message` or `code` for failures, mapped through a friendly-copy function (put it in `data/errors.ts` next to `assignRoleError`).
   - For `unchanged`, show "already held; expiry not changed".
   - Failed accounts stay selected; assigned and unchanged accounts are deselected. Closing the result view applies that with `table.setRowSelection` on the failed ids only. The bulk bar then shows the failed count, so a retry is one click.
   - No emails or tokens in toasts (R5). Use a count-only toast.
6. **Request-level errors (AC6)**
   - Map 403, 404, 409 `changed_concurrently`, 413 and 422 reasons in `assignRoleError` or a sibling `assignBatchError`.
   - Show "Nothing was assigned." in a `role='alert'`, and return to the form phase with the selection kept. 403 uses `ForbiddenPanel`. A 422 with `unknown_role` also invalidates the role list (as the single flow does).
   - A network or unknown outcome (the response was lost) must not be shown as "nothing was assigned". It needs its own copy: "The result is unknown; check the Access column", plus a refetch of the list. The single flow already uses `isUnknownOutcome` for this.
7. **Tests (AC7).** Add the tests in the AC, plus these:
   - Selection clears on page, filter and search change.
   - The header checkbox is indeterminate on partial selection.
   - A selection above 100 is blocked.
   - The org default is pre-selected and shown in confirm.
   - A double click on submit sends exactly one request.
   - Results show the right text for `created`, `unchanged` and `failed`, and failed ids stay selected.
   - The payload contains exactly `user_ids`, optional `org_id` and optional `expires_at`.
   - A 200 invalidates the four query families.
   - Keyboard flow: checkbox → bar → dialog → confirm → result focus.
   - The `admin` app is absent from the select.
   - The bar is absent without `admin:roles:assign`.
   - An axe/a11y check of the dialog and result.

## Risks
- A bulk org grant to the wrong organization. The PAN-049 default makes it one click to the wrong org for N users. Mitigation: the confirm step shows name and slug, and the "selected by default" note stays on the form.
- Selection becomes stale, for example when the query refetches after a status change while selection holds ids. Mitigation: key by `row.id`, and clear on any data change that removes rows. Validate against the current page's rows before submit.
- Forking the dialog duplicates a lot of logic. Prefer the extraction in Recommendation 2.
- The `assignRoleError` mapping is shaped for single-user fields (`user`, `role`, `org`, `expires_at`). A batch-level 422 may carry different reasons, such as `too_many_users`, `duplicate_user`, `unknown_user`. Check the OpenAPI response text for the exact reasons before writing the map.
- A large selection of emails in the dialog (up to 100) is long on mobile. Cap the list height and keep the footer visible.
- The existing bulk-actions component uses `getFilteredSelectedRowModel`. With manual filtering, check that it returns the right rows and not an empty set.

## Open questions
1. Does D1 (org default pre-selected) apply to the bulk dialog? My recommendation is yes, with the stronger confirm display. The alternative is explicit selection for bulk only. This needs Ming's decision.
2. What are the page-size options (default 10)? If the table offers more than 100 rows per page, should the bulk bar be disabled, or should the selection be truncated? I recommend disabling with a message.
3. Should "select all" ever offer "select all N matching users" (across pages)? The ticket says no. I recommend leaving it out and noting it as a follow-up.
4. What are the exact 422 `reasons` the batch endpoint returns? Check them in `src/api/openapi.json` before the copy is written.
5. For `failed` rows, which error `code` values exist (for example `self_assignment_forbidden`, `unknown_user`, `org_mismatch`)? A friendly-copy map is needed, with a fallback to the API message.

Files: /home/user/admin-pan/work/tickets/PAN-039/ticket.md, /home/user/admin-pan/src/features/users/components/users-table.tsx, /home/user/admin-pan/src/features/users/components/role-assign-dialog.tsx, /home/user/admin-pan/src/features/users/components/assign-pickers.tsx, /home/user/admin-pan/src/features/users/api/queries.ts, /home/user/admin-pan/src/components/data-table/bulk-actions.tsx, /home/user/admin-pan/src/api/schema.d.ts, /home/user/admin-pan/work/decisions.md.
