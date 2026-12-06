## PAN-039 frontend consult (read-only)

### Findings

**Current state of the code**
- **Selection is disabled today.** `src/features/users/components/users-table.tsx` sets `enableRowSelection: false` and already uses `getRowId: (row) => row.id`. `users-table.test.tsx:368` asserts there are no checkboxes and no bulk toolbar, so that test must be rewritten, not just extended.
- **Data flow in the table.** The server drives pagination through `useTableUrlState`. The page, size and `status` filter live in the URL. The typed email is local and debounced, so it never reaches the URL (R5, ADR 0005). Selection state must also stay out of the URL.
- **Generated types are ready.** `src/api/schema.d.ts` has `AssignmentBatchRead { batch_id, results: AssignmentBatchItem[] }`. Each item has `user_id`, `status` (`BatchItemStatus`), `assignment_id`, `expires_at` and `error: {code, message} | null`. The path `/api/v1/apps/{key}/roles/{role_id}/assignment-batches` is at line 373. No hand-written types are needed (R2). Check that `AssignmentBatchCreate` exists in the schema.
- **Mutation pattern to copy.** `src/features/users/api/queries.ts` has `useAssignmentMutationOptions`, with `retry:false`, `meta.handlesOwnErrors`, `unwrap` and `isUnknownOutcome`. On success it invalidates `usersKeys.roleAssignmentsAll(userId)`, `rolesKeys.all(app)` and `usersKeys.lists()`. It is built for one user. The bulk hook needs its own variant:
  - invalidate `usersKeys.all` (or `lists()` plus each user's `roleAssignmentsAll`);
  - invalidate `rolesKeys.all(app)`;
  - invalidate the caller's permissions query (see the permission-provider; the ticket asks for this explicitly);
  - on 409, 404 or an unknown outcome, refetch the same keys, as the single-user hook does.
- **Single-user dialog.** `role-assign-dialog.tsx` has a `target` union of `user` | `role`. Both kinds fix the user or pick one explicitly. The form (app, then role, then scope radio plus `OrgPicker`, then expiry) is tied to one `user` throughout:
  - `isSelf`, `summary`, `send` and the `user?.status === 'disabled'` note all assume one user;
  - the phase is only `'form' | 'confirm'`, and confirm is shown only for privileged roles.
  - `assignRoleError` has single-user copy ("This user no longer exists", "whether the role was granted") and no 413 or batch-specific reasons.
- **OrgPicker (PAN-049, D1).** It is a searchable combobox that pre-selects the first active org by name through `autoSelectDefault`. A note says "Selected by default… Check it before granting." The PAN-049 plan, consult and follow-up (`work/tickets/PAN-049/plan.md:114`, `consult-frontend-developer.md:76`) require the bulk confirm to name the org (name + slug) and the user count.

### Recommendations

1. **Extract the grant form before building bulk (AC2, R7).** Pull app, role, scope (radio plus `OrgPicker`) and expiry out of `role-assign-dialog.tsx` into a shared hook or component. For example, `useGrantForm()` returns `{appKey, role, orgScope, pickedOrg, orgIsDefault, expiry, ...}`. Alternatively, add a `target.kind: 'users'` variant with `users: User[]`.
   - I recommend a separate `BulkAssignDialog` that shares the extracted form fields. Branching `RoleAssignDialog` further would make its 686 lines worse, and the phases differ: form, then confirm (always), then result.
   - The extraction must not change single-user behaviour. Run the existing `role-assign-dialog.test.tsx` as the safety net.
   - Do not touch the `PickList`/`UserPicker` code.

2. **Restrict the app and role lists (Q10).**
   - Filter out `ADMIN_APP_KEY` from the app select.
   - Also hide any role with `privileged === true`, or at least disable it with a reason. The API requires super admin for a role holding an `is_admin` permission, and `admin:super-admin` is in the admin app anyway.
   - The `admin:*` gating (`needsAdminWildcard`) is advisory. A 403 from the API must still be shown (R4).
   - Drop the `isSelf` check. It only applies to the admin app, which is excluded in bulk.

3. **Table selection (AC1).**
   - Set `enableRowSelection` when the actor has `admin:roles:assign`. Use `useActionPermission` with the existing action key for assign, and check how `users.search` and `organizations.view` are named in the permission provider.
   - Add a select column. The header checkbox needs `aria-label="Select all users on this page"`. Row checkboxes need `aria-label={\`Select ${email}\`}`. `toPlainLabel` is available for this.
   - Use `getRowId` (already set), so selection is keyed by user id.
   - Clear selection with `table.resetRowSelection()` in an effect on `pagination.pageIndex`, `pageSize`, `status` and `email`. An effect keyed on the query params is simplest. Also clear it when the data changes after a refetch, or reconcile it so a stale id is dropped.
   - Keep the selected user objects (not only ids). The confirm step needs email and status, and the page data may change.
   - Hide the select column entirely without permission, so there is no dead UI. The bulk bar is `role='toolbar'` with an accessible name, and the live text "N selected" has `aria-live='polite'`. Reuse the existing mobile `max-sm:has-[div[role="toolbar"]]` margin hook if a `DataTableBulkActions` component already exists in `components/data-table/`. Check for it.
   - Cap the selection at 100. A page size above 100 should be impossible, but guard it and disable submit with a message if it ever happens.

4. **Confirm step (AC3, R9).** It is always required, even for non-privileged roles. It must show:
   - role key and name, app, and scope (`app-wide`, or org name + slug in `<bdi>`, per the PAN-049 follow-up);
   - the expiry with its time zone (`formatDateTimeZone`);
   - the account count;
   - a scrollable list (`max-h-48 overflow-y-auto`, labelled `ul`, focusable via `tabIndex={0}`) of every target email in `<bdi>`, with a "Disabled" flag using `UserStatusBadge`, plus text so it does not rely on colour alone.
   - If the org came from the default (`orgIsDefault`), repeat the "selected by default" warning in the confirm step. The org line should be prominent, e.g. "Organization: Acme (acme) — applies to all 12 accounts".
   - Move focus to the confirm container on phase change (`tabIndex=-1`), as the existing dialog does. Back returns to the form and keeps the values.
   - Emails appear in the dialog but never in toasts, logs or the URL (R5).

5. **Mutation and double-submit (AC4).**
   - One POST with `{user_ids, org_id?, expires_at?}` to `/api/v1/apps/{role.app}/roles/{role.id}/assignment-batches`.
   - Use an `inFlight` ref plus `aria-disabled`, as the existing dialog does (not `disabled`, so focus is kept).
   - Block close (Esc, overlay, Cancel) while pending.
   - Never auto-retry, and use `retry:false`.
   - Send `user_ids` in table order and de-duplicate them.
   - Recompute the expiry at send time, as the existing confirm button does.

6. **Result view (AC5).** It is a third phase: `form`, `confirm`, `result`.
   - Show a summary line "X assigned, Y unchanged, Z failed" and a per-account list (email, status, reason).
   - Map each failed item's `error.code` to fixed copy, never `error.message`, consistent with the "Never the server message" convention in `errors.ts`. Fall back to generic text for unknown codes.
   - For `unchanged`, show copy such as "Already had this role; the expiry was not changed", since `unchanged` accounts do not get the new expiry.
   - Join `results` to the selected users by `user_id`, because the response has no email. Handle a result for an unknown id defensively, and handle a missing result for a requested user.
   - Put the heading in a `role='status'` region, or announce the summary via `aria-live`, and move focus to the result container (`tabIndex=-1`). The result list is a semantic list or table, not colour-only.
   - Use a "Done" button. On close, keep only the failed users selected (`rowSelection` limited to failed ids). Succeeded and unchanged ones are deselected.
   - Offer "Try again for failed" only if it is cheap. It would need a fresh confirm, so I'd leave it out as scope creep (R7).

7. **Request-level errors (AC6).** Add `bulkAssignError(error)` in `data/errors.ts`, parallel to `assignRoleError`:
   - 403 gives `ForbiddenPanel`;
   - 404 gives "role/app no longer exists, nothing was assigned";
   - 409 `changed_concurrently` gives "nothing was assigned, try again", plus a refetch;
   - 413 gives "too many accounts, max 100";
   - 422 reasons map to `unknown_role`, `unknown_org`, past `expires_at` and so on. Reuse `UNPROCESSABLE_FIELD` and `BODY_FIELD` where they apply, and send the user back to the form with the field error;
   - unknown outcome (network or 5xx) says "We couldn't confirm whether roles were granted. Check the list before trying again.";
   - always prefix with "Nothing was assigned" for a request-level failure, except in the unknown-outcome case.
   - After a 200, invalidate as in the Findings. Check the 200-with-all-failed case too: still invalidate, since the state may have changed.

8. **Tests (AC7, R8).** The mock API is at the network layer, like `role-assign-dialog.test.tsx`.
   - Selection: row and header checkboxes, and clearing on page, status filter and email change.
   - The bar is hidden without `admin:roles:assign`.
   - Confirm lists all emails, flags disabled users, and shows the org name + slug and the count.
   - Cancel makes no request; confirm makes exactly one request.
   - The payload is correct (`user_ids`, `org_id`, `expires_at` present or absent).
   - Double-click on submit gives one request.
   - Mixed results show created, unchanged and failed, and failed ones stay selected.
   - Request errors: 403, 404, 409, 413 and 422.
   - Admin app and privileged roles are not offered.
   - Keyboard flow: Tab to checkbox, Space to select, to the bar, Enter, through the dialog, Esc cancels, focus lands on confirm and on result.
   - Update the old "no checkboxes" test in `users-table.test.tsx`.
   - Also add a unit test for the pure helpers (result join, error mapping).

### Risks
- **Wrong default org hitting many users (D1).** The pre-selected org is more dangerous in bulk. Mitigation: the confirm step names the org and count, repeats the default note, and optionally disables the confirm button until the org line has been seen. I would not add a typed-confirmation gate unless Ming asks.
- **Refactor regression.** Extracting the form from a 686-line dialog could break PAN-015c and PAN-049 behaviour (focus management, `focusExpiry`, org default timing). Keep the extraction mechanical.
- **Stale selection.** If the list refetches (for example after invalidation) while the dialog is open, the page rows can change. Hold the selected `User[]` in the dialog's props, and not live table rows.
- **Retry hazards.** React Query's default retry could double-send. The explicit `retry:false` is critical.
- **A11y.** Checkbox-column labelling, announcing the result, and the focus return after the dialog closes (the opener decides, since `onCloseAutoFocus` is prevented). Return focus to the bulk bar button, or to the table if the bar is gone after a full success. The a11y auditor should review.
- **R4.** The `admin:roles:assign` mirror is UI only. A 403 must render.
- **Server messages in results.** The per-item `error.message` may contain data. Show only the mapped copy.

### Open questions
1. Should "unchanged" results count as a success for deselection? I assume yes: only failed stay selected, as the AC says.
2. Is the hide-or-disable choice for privileged roles in bulk acceptable? The spec Q10 only bans the `admin` app, but the ticket says a super-admin-only role is handled by the API's refusal. I recommend hiding admin-app roles and keeping other privileged roles visible but flagged "needs admin:*" like today.
3. What is the exact permission action key for assign in the permission provider? Check `useActionPermission` keys; I did not look them up.
4. Is a "Try again for failed" action wanted, or is the failed-stay-selected behaviour enough? I recommend the latter (R7).
5. Is the page size capped at 100? I saw a default of 10 only. Confirm the page-size options in the table pagination.

Key files: `/home/user/admin-pan/src/features/users/components/users-table.tsx`, `/home/user/admin-pan/src/features/users/components/role-assign-dialog.tsx`, `/home/user/admin-pan/src/features/users/components/assign-pickers.tsx`, `/home/user/admin-pan/src/features/users/api/queries.ts`, `/home/user/admin-pan/src/features/users/data/errors.ts`, `/home/user/admin-pan/src/api/schema.d.ts` (lines ~373, 1860-1897), `/home/user/admin-pan/src/features/users/components/users-table.test.tsx`.
