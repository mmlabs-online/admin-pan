## PAN-043: security-architect consult (read-only)

### Findings
1. **The route is in the snapshot and declares its permission.** `DELETE /api/v1/organizations/{org_id}/invitations/{invitation_id}` is in `/home/user/admin-pan/src/api/openapi.json` (lines 20497-20641) and in `schema.d.ts`.
   - Required permission: `x-permission: admin:organizations:write`. There is no `x-requires-super`.
   - Responses: 204 (no body), 401, 403, 404 ("Organization or invitation not found", so one status covers both), 409 (code `conflict`, reason `invitation_accepted`), and 422 (validation_error or unprocessable).
   - The registry test (`src/lib/permissions/registry.test.ts`) checks every registry entry against `x-permission`. A new entry with the wrong permission would fail CI.
2. **The API cannot supply the invitee's address, so the second criterion can't be met as written.** `OrgInvitationRead` (openapi.json:3115) says "No invitee email, token, token hash or email HMAC". The current tab says so to users too (`organization-invitations-tab.tsx:84-85`). The confirmation therefore cannot name the invited address. This is a ticket/API conflict; the UI must not work around it (R1).
3. **The "can still be revoked" check is stale by the time staff click.** The API computes `status` on the database clock, in the order accepted > revoked > expired > pending. Between the list read and the confirm, an invitation can be accepted (the API answers 409), can expire, or can be revoked by someone else. The OpenAPI does not say what DELETE returns for an invitation that is already revoked or expired: 204 (idempotent), 409, or something else. Only 409 for `invitation_accepted` is documented.
4. **Object-level authorization is the API's job.** The UI sends `org.id` from the sheet and `i.id` from the list row. Whether an invitation ID from another org is rejected (expected: 404) is enforced, and must be tested, in org-admin-api, not here.
5. **The codebase already has the pieces this needs.**
   - Closest dialog to copy: `entitlement-enabled-dialog.tsx` (ConfirmDialog, `inFlight` ref against double submit, `handleOpenChange` blocked while pending, inline ForbiddenPanel or `role='alert'` message, not optimistic).
   - Error-mapping pattern: `data/entitlement-errors.ts` (`isUnknownOutcome`, `firstReason`, `fallback` with the message capped at 200 characters).
   - Mutation pattern: `useOrganizationMutationOptions` in `api/queries.ts` (`handlesOwnErrors`, refetch on 404/409).
   - Query keys: `orgInvitationsKeys.all(orgId)` sits under `organizationsKeys.detail(orgId)`.

### Recommendations
- **R4, AC1:** add a registry entry, e.g. `'organizations.revokeInvitation': perm('admin:organizations:write', 'DELETE /api/v1/organizations/{org_id}/invitations/{invitation_id}')`. Without the permission, hide the Revoke control (or disable it, with a reason). Still handle a 403 from the API inside the dialog with the inline `ForbiddenPanel`.
- **AC1:** show Revoke only when `status === 'pending'` **and** `accepted_at == null && revoked_at == null` (belt and braces). Do not show it for expired, revoked, accepted or unknown statuses. Unknown statuses are already shown raw by `invitationStatusLabel`; the action must default to hidden for them (default deny).
- **AC2, R9:** the confirmation names the organization (`org.name`) and identifies the invitation by data the API does return: app, role key, created and expiry dates. For example: "Revoke the invitation to `<app>` as `<role_key>` in `<org.name>`, created `<date>`?" Ming must confirm this replaces "invited address". Keep it non-optimistic and use `destructive`. Do **not** put the invitation ID or other data into the URL, toasts or logs beyond what the row already shows (R5).
- **AC3:** add an `invitationRevokeError(error)` helper, modelled on `entitlementToggleError`.
  - 409 with `firstReason === 'invitation_accepted'`: "This invitation was already accepted and can't be revoked." Refetch.
  - Any other 409: generic refused copy. Refetch.
  - 404: "This invitation or organization no longer exists." The API does not say which. Refetch the invitations and the org detail; the existing `onError` refetch does this through the detail key prefix.
  - 403: inline `ForbiddenPanel`.
  - Unknown outcome (timeout or network): "We couldn't confirm the revoke. Check the list before trying again."
  - Anything else: capped message.
  - Render all API text as plain text only (R6).
- **AC4, R10:**
  - After 204, invalidate `orgInvitationsKeys.all(org.id)`. Invalidating the narrower key is enough, and it avoids refetching the org list.
  - Announce through a sonner toast plus the existing `role='status'` region.
  - Move focus to a stable target: the tab heading or the Status filter, not the removed row's button. The row may disappear under the "Pending" filter. The pager's step-back logic already handles a page that empties.
- **AC5, R8:** besides the tests the ticket lists, add:
  - (a) the Revoke button is absent for accepted, revoked, expired and unknown statuses, and for a user without `admin:organizations:write`;
  - (b) a double click on Confirm sends exactly one DELETE;
  - (c) on 409 the dialog shows the specific copy and the list refetches;
  - (d) the request goes to the exact path with both IDs (network-layer mock);
  - (e) Escape and the close button do nothing while the request is pending.
  - Add the new mapper to unit tests.

### Risks
- **Medium: stale-state race.** Staff may think they revoked an invitation that was accepted a moment earlier. The 409 copy has to be explicit that the person already joined, and that removing them is a separate, owner-only action that is out of scope.
- **Low: the UI hint drifts from the API.** If the API later moves this route to a narrower permission, the UI hint becomes wrong. The registry test catches this when the snapshot is regenerated.
- **Low: ambiguous 404.** Wrong copy is possible, but there is no security impact.
- **Not verifiable from here:** cross-org IDOR rejection and audit logging of revokes happen in org-admin-api. Confirm that f292148 has tests for an invitation ID from another org returning 404, and that it writes an audit entry.

### Open questions
1. **For Ming:** the second criterion asks to name the "invited address", but the API deliberately withholds the email. Is naming app, role, created date and organization acceptable? If not, it needs an org-admin-api follow-up, for example a masked email. Spec, ticket and API conflict here, so this should be flagged.
2. **For org-admin-api:** what does DELETE return for an invitation that is already revoked or expired: 204, 404 or 409 (with which reason)? The answer decides whether Revoke is safe to offer on expired rows and what copy the UI needs. Until it is known, show Revoke on pending rows only.
3. Does the revoke write an audit-log entry? If yes, the confirmation copy can say "recorded in the audit log", as the other dialogs do.

---
## Orchestrator note (2026-12-06): answers from org-admin-api `main` (read-only check)
- Delivered by org-admin-api PR #75 (merge 7853da2, on `main`); route `DELETE /organizations/{org_id}/invitations/{invitation_id}` in `app/modules/organizations/router.py`.
- `InvitationAdminService.revoke` (`app/modules/invitations/admin_service.py`): "Pending or expired-unrevoked: revoked and audited. Already revoked: no-op (204). Accepted: 409. Unknown or of another org: 404." The revoke is a conditional UPDATE (atomic against accept).
- Audit: writes `organization_invitation.revoked` (`AuditAction.ORGANIZATION_INVITATION_REVOKED`, `changes={"reason":"staff"}`), so the dialog may say the revoke is recorded in the audit log (plan A4).
- So plan A2 ("pending only") can widen to expired rows: the API revokes them with 204. Decision for Ming in the batch round.
