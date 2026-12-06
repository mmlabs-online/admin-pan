## Findings

**Spec conflict (needs owner decision).** AC2 says the confirmation must "name the invited address". The API cannot supply it. The `OrgInvitationRead` schema says "No invitee email, token, token hash or email HMAC". The tab itself says "The API does not return the invitee's email." CLAUDE.md R1 forbids faking data in the UI. The confirmation can only name the organization (`org.name`) and the identifiers the API returns: `app`, `role_key`, `created_at` and `expires_at`.

**The API route is already in the snapshot.** `src/api/openapi.json` and `src/api/schema.d.ts` contain `DELETE /api/v1/organizations/{org_id}/invitations/{invitation_id}`.
- Operation id: `revoke_org_invitation_api_v1_organizations__org_id__invitations__invitation_id__delete`.
- Permission (`x-permission`): `admin:organizations:write`.
- Responses: 204, 401, 403, 404, 409 (reason `invitation_accepted`) and 422.
- The snapshot already has the endpoint, so I expect no regeneration. Check that `openapi-snapshot.test.ts` still passes.

**Current tab.** `src/features/organizations/components/organization-invitations-tab.tsx` is read-only.
- It has no actions column. The table headers run from Status to "Accepted / revoked".
- It already has `status` (default `pending`) and `offset` state and a `useQuery` on `orgInvitationsQueryOptions`.
- It hides the whole tab when `admin:organizations:read` is missing, via `useActionPermission('organizations.viewInvitations')` in `organization-detail-sheet.tsx:48`.
- `src/features/organizations/api/members.ts` defines `orgInvitationsKeys.all(orgId)`. It is nested under `organizationsKeys.detail`, so one invalidation covers all pages and filters.

**Patterns to reuse.**
- Mutation hook: `src/features/organizations/api/entitlements.ts` (`useEntitlementMutationOptions`).
  - It sets `meta: {handlesOwnErrors: true}`.
  - On success it invalidates the list key.
  - On 404 or 409 it invalidates the org detail key.
  - On an unknown outcome (`isUnknownOutcome`) it invalidates the list key.
- Dialog: `entitlement-enabled-dialog.tsx`. It uses `ConfirmDialog` with `destructive`, `pendingText` and an `error` slot.
  - An `inFlight` ref guards double submits.
  - `ForbiddenPanel variant='inline'` shows a 403.
  - It skips closing while a mutation is pending.
- Error mapping: `data/entitlement-errors.ts` (`isForbidden`, `forbiddenCopy`, `firstReason` helpers). A new `invitationRevokeError` mapper should follow this shape.
- Permission gating: `<Can action='…'>` and `useActionPermission` from `src/context/permission-provider.tsx`. Row actions in `data-table-row-actions.tsx` use `Can`.

**Gaps.**
- `src/lib/permissions/registry.ts` has no entry for revoke. `registry.test.ts` checks that every entry matches the operation's `x-permission`.
- Revocability is not a boolean on the invitation. Only `status` (`pending`, `accepted`, `revoked`, `expired`) and the `accepted_at` / `revoked_at` timestamps exist.

## Recommendations

1. **Registry (AC1, R4).** Add `'organizations.revokeInvitation': perm('admin:organizations:write', 'DELETE /api/v1/organizations/{org_id}/invitations/{invitation_id}')`. Gate the action with `<Can action='organizations.revokeInvitation'>`. Use the existing registry test as the drift check.
2. **When to show Revoke (AC1).** Show it only when `status === 'pending'`.
   - Do not show it for `expired`. The API's behaviour on an expired invitation is not documented, because the spec lists only 404 and 409 `invitation_accepted`. Show it for `pending` only until the owner confirms otherwise.
   - Also require `!accepted_at && !revoked_at`.
   - The "All statuses" and "Pending" views are the ones where the check matters.
3. **Table layout (AC1, R10).** Add an "Actions" column header, for example a visually hidden `<TableHead scope='col'>Actions</TableHead>` with `sr-only` text. Use a native `<Button variant='ghost' size='sm'>` per row. Give each button a unique accessible name: `Revoke invitation for <app> / <role_key>, created <date>`. Because there is no email, rows can be identical in app and role, so include the created date and the expiry date.
4. **Mutation hook (AC3, AC4, R9).** Add `useRevokeInvitationMutation(orgId, api)` in `api/members.ts`.
   - Call `api.DELETE(...)` and treat 204 as success. Check that `unwrap` copes with an empty body.
   - Set `retry: false`.
   - On success, invalidate `orgInvitationsKeys.all(orgId)`.
   - On 404, invalidate `orgInvitationsKeys.all(orgId)`.
   - On 409, invalidate `orgInvitationsKeys.all(orgId)`, so the row shows as Accepted.
   - A 404 can mean the org is gone or the invitation is gone. Invalidate `organizationsKeys.detail(orgId)` as the entitlements hook does. That key covers the invitations key because it is nested.
   - Never optimistic.
5. **Error copy (AC3).** Add `invitationRevokeError(error)` returning `{kind:'forbidden'|'message'}`.
   - 403: `ForbiddenPanel` inline.
   - 404: "This invitation no longer exists." (the list is refreshed).
   - 409 with reason `invitation_accepted`: "This invitation was already accepted, so it can't be revoked."
   - An unknown outcome: "We couldn't confirm the change. Check the list."
   - A 409 with any other reason, and anything else: the fallback.
   - The UI-side 403 text should say staff lack `admin:organizations:write`.
   - Decide whether the dialog closes on 404 and 409. After the refresh the row is gone or changed, so I suggest closing the dialog and showing the copy as a toast and in the live region, because the dialog's trigger no longer exists.
6. **Confirm dialog (AC2).** Create `invitation-revoke-dialog.tsx` that mirrors the entitlement dialog.
   - Title: "Revoke invitation to {org.name}?"
   - Description names the app and role and says the invite link stops working, the revocation is recorded in the audit log, and it cannot be undone. Check the audit-log claim against the API spec before writing it.
   - The confirm button reads "Revoke" and the pending text reads "Revoking…".
7. **Success, announcement and focus (AC4, R10).**
   - Announce success with a toast. Add a persistent polite `role='status'` message in the tab, because toasts may not be announced reliably. The tab already has a `sr-only` `role='status'` region. Reuse it or add a sibling that survives the list re-render.
   - Focus: the revoked row's button disappears, so Radix will try to return focus to a missing trigger. Move focus on success to a stable target. Options: the "Status" select trigger (it has an id), or the tab's heading with `tabIndex={-1}`. I recommend the tab `<h3>` Invitations heading with `tabIndex={-1}`. Do this explicitly after the dialog closes (a `requestAnimationFrame` or the dialog's `onCloseAutoFocus` with `preventDefault`). Test it.
8. **State ownership.** Keep the "invitation to revoke" state in the tab, as a single `useState<OrgInvitation | null>`. The dialog mounts only while it is set. The tab is mounted only while selected, which matches the other dialogs.
9. **Pager.** After the last row on a page is revoked, the existing step-back logic covers the page. Keep it.
10. **Tests (AC5, R8).** Extend `organization-invitations-tab.test.tsx` and add a mutation test in `api/members.test.ts`, mocked at the network layer.
    - confirm and cancel (cancel sends no request)
    - success (204, list refetch, announcement, focus target)
    - 403
    - 404
    - 409
    - action hidden without `organizations.revokeInvitation`
    - action hidden on non-pending rows (accepted, revoked, expired)
    - double click sends one request
    - error mapper unit tests
    - the registry test

## Risks

- **AC2 cannot be met as written.** If the implementer invents an address, that breaks R1. If the AC is dropped silently, the review could fail it. The plan must record the decision.
- **Identical-looking rows.** With no email, the confirmation can name the wrong invitation if two pending invitations share app and role. Include `created_at` (and maybe the short id) in the dialog and the button names. A spoken or visible short id suffix helps.
- **Revoke on `expired` rows.** Unknown API behaviour, so it is hidden for now. If the API allows it, staff cannot clean those up in the UI.
- **Focus loss.** The row is removed and the dialog closes, so focus can drop to `<body>` (WCAG 2.4.3). Test it in a browser-mode test.
- **Stale rows.** After a 409 or 404 with the filter on Pending, the refreshed list drops the row. That is expected, but the message must remain visible, so it cannot depend on the row.
- **Permission scope.** `admin:organizations:write` is also what edits and deletes organizations. A staff member with read plus `admin:organizations:write` but not `users:read` is fine. Someone with only `admin:organizations:read` correctly sees no button.
- **Cross-repo.** The ticket says the API is on org-admin-api `main` at f292148. `/run` must record which API ticket delivered it (likely USR-23 or a follow-up) and verify it is DONE and merged. I did not check that.

## Open questions

1. AC2: confirm that the dialog names the organization plus app, role and dates, since the API gives no email. Should I record a follow-up for org-admin-api (a masked invitee email on `OrgInvitationRead`)? The privacy rule in R5 argues for at most a masked value.
2. Should `expired` invitations be revocable? Ask the API owner or read the API service code.
3. Is the focus target the tab heading or the Status filter? Choose one and keep it consistent with other flows in this repo. I did not look for an existing convention.
4. Should the dialog stay open on 404 and 409 with the message, or close and announce? The ticket says only "specific copy and refresh the list".

Files read: /home/user/admin-pan/work/tickets/PAN-043/ticket.md, src/features/organizations/components/organization-invitations-tab.tsx, src/features/organizations/api/members.ts, src/features/organizations/api/entitlements.ts, src/features/organizations/components/entitlement-enabled-dialog.tsx, src/features/organizations/data/entitlement-errors.ts, src/features/organizations/data/members.ts, src/features/organizations/components/data-table-row-actions.tsx, src/lib/permissions/registry.ts, src/api/openapi.json (lines 20497-20641 and the OrgInvitationRead schema).
