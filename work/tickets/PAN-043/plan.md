Status: READY

# Plan — PAN-043: Revoke an organization invitation

## Scope summary
- Ticket goal: "Let staff revoke a pending invitation from the organization's Invitations tab."
- `docs/spec-v1.md` §5.3 Organizations (line 83): "members per org arrive there too." The Invitations tab (PAN-018, DONE) is the read side; this ticket adds the one staff write the API offers on it.
- Ticket notes: "Inviting or removing members as staff is not included: the API offers those only to org owners." These stay out of scope (R11 / R7).
- API contract, from the snapshot `src/api/openapi.json:20497-20641`:
  - `DELETE /api/v1/organizations/{org_id}/invitations/{invitation_id}`, operationId `revoke_org_invitation_api_v1_organizations__org_id__invitations__invitation_id__delete`, `"x-permission": "admin:organizations:write"`.
  - Responses: 204 (no body), 401, 403, 404 ("Organization or invitation not found"), 409 ("Invitation already accepted (code conflict, reason invitation_accepted)"), 422.
  - No `If-Match` header, so ADR 0009 ETag handling does not apply.
  - `OrgInvitationRead` (openapi.json ~3115): "No invitee email, token, token hash or email HMAC".
- `work/decisions.md`: nothing on invitations.

**Scope conflict, flagged.** AC2 asks the confirmation to name "the invited address". The API deliberately withholds it, and R1 forbids faking it. This plan names the organization plus the app, role, created date and expiry date instead. Recorded under Assumptions as A1 for Ming's batch approval.

## Acceptance criteria → verification
| # | Criterion | How the reviewer verifies it |
|---|---|---|
| 1 | A Revoke action shows only on invitations that can still be revoked, gated by the permission the API declares for the route (R4). | `registry.test.ts` passes with the new `organizations.revokeInvitation` entry (`admin:organizations:write`, checked against `x-permission`). In `organization-invitations-tab.test.tsx`: "shows Revoke only on pending rows" (All statuses view: the pending row has the button; the accepted, revoked and expired rows do not) and "hides Revoke without admin:organizations:write". |
| 2 | An explicit confirmation names the invited address and the organization; not optimistic (R9). **Adjusted per A1:** it names the organization, app, role, created date and expiry date. | `organization-invitations-tab.test.tsx` › "confirm dialog names org, app, role and dates; Cancel sends no DELETE". "success … row still shown until refetch": no optimistic removal, the list changes only after the refetched GET. |
| 3 | 404 and 409 `invitation_accepted` get specific copy and refresh the list; 403 is handled. | Tab tests "404 shows 'This invitation or organization no longer exists.' and refetches", "409 invitation_accepted shows specific copy and refetches", "403 shows inline ForbiddenPanel in the dialog". Mapper unit tests in `invitation-errors.test.ts`. |
| 4 | After success the invitations query is invalidated, a status message is announced, and focus moves to a stable target (R10). | Tab test "success: one DELETE to the exact path, list refetched, 'Invitation revoked.' in the role=status region, focus on the Invitations heading". Hook test in `members.test.ts` checks the invalidated keys. |
| 5 | Tests: confirm/cancel, success, 403, 404, 409, hidden action. | All tests listed in **Tests to write** exist and `pnpm test` is green. Also: `pnpm typecheck && pnpm lint`, `pnpm format:check`, `pnpm build`, and `pnpm api:types && git diff --exit-code src/api/schema.d.ts` (no change expected). |

## Ming verification after merge
- Against a local or real org-admin-api with a pending invitation: revoke it from the tab, then check the row shows Revoked under "All statuses" and an audit entry exists in the API. The UI copy makes no audit claim (see A4).

## Files to create / modify
| File | Change | Required because | High path? |
|---|---|---|---|
| `src/lib/permissions/registry.ts` (after line 155, `organizations.viewInvitations`) | Add `'organizations.revokeInvitation': perm('admin:organizations:write', 'DELETE /api/v1/organizations/{org_id}/invitations/{invitation_id}')` | AC1, R4; covered by the existing `registry.test.ts` drift check | No |
| `src/features/organizations/api/members.ts` | Add `useRevokeInvitationMutation(orgId, api, options?)`: DELETE + `unwrap` (204 → `undefined`, see `src/api/client.ts:137-138`), `retry: false`, `meta: { handlesOwnErrors: true }`, invalidation per Approach step 2 | AC3, AC4, R2, R9 | No |
| `src/features/organizations/data/invitation-errors.ts` (new) | `invitationRevokeError(error): { kind: 'forbidden'; copy } \| { kind: 'message'; text }`, modelled on `entitlementToggleError` (`data/entitlement-errors.ts:119-126`) with a local `firstReason`/`fallback` | AC3; pure logic first | No |
| `src/features/organizations/data/invitation-errors.test.ts` (new) | Mapper unit tests | R8 | No |
| `src/features/organizations/components/invitation-revoke-dialog.tsx` (new) | `ConfirmDialog` that mirrors `src/features/apps/components/app-credential-revoke-dialog.tsx`, with `onDone('success' \| 'cancel')` | AC2, AC3, R9 | No |
| `src/features/organizations/components/organization-invitations-tab.tsx` | Actions column, gated Revoke button per pending row, `revoking` state, focus management, success status region; mounts the dialog | AC1, AC4, R10 | No |
| `src/features/organizations/components/organization-invitations-tab.test.tsx` | New tests (see Tests) | AC5 | No |
| `src/features/organizations/components/test-fixtures.tsx` (near `invitationCalls`, line 141) | Add `revokeInvitationCalls(seen, orgId)` (DELETE on `…/invitations/{id}`) | Test helper | No |
| `src/features/organizations/api/members.test.ts` | Hook test with `renderHook` from `vitest-browser-react`, as in `entitlements.test.ts:58-92` | R8 | No |

No High-path files. No new dependencies.

## Data model / migration
None.

## API contract
| Method | Path | Request | Response | Codes | Permission |
|---|---|---|---|---|---|
| DELETE | `/api/v1/organizations/{org_id}/invitations/{invitation_id}` (consumed, existing) | path `org_id`, `invitation_id` (uuid); no body | empty | 204, 401, 403, 404, 409 `conflict`/`invitation_accepted`, 422 | `admin:organizations:write` |

No endpoint change. The schema is already in `schema.d.ts:1278`.

## Tests to write
| Test (file › name) | Covers |
|---|---|
| `data/invitation-errors.test.ts` › 403 → `{kind:'forbidden'}` | AC3 |
| `data/invitation-errors.test.ts` › 404 → "This invitation or organization no longer exists. The list has been refreshed." | AC3 |
| `data/invitation-errors.test.ts` › 409 reason `invitation_accepted` → "This invitation was already accepted, so it can't be revoked. The person is already a member. The list has been refreshed." | AC3 |
| `data/invitation-errors.test.ts` › any other 409 → "The API refused to revoke this invitation. The list has been refreshed." | AC3 |
| `data/invitation-errors.test.ts` › unknown outcome (`isUnknownOutcome`) → "We couldn't confirm the revoke. Check the list before trying again." | AC3 |
| `data/invitation-errors.test.ts` › any other ApiError → message capped at 200 chars; a non-API error → "Something went wrong." | AC3, R6 |
| `api/members.test.ts` › useRevokeInvitationMutation: DELETE `/api/v1/organizations/{org}/invitations/{inv}` with no body; 204 resolves and invalidates `orgInvitationsKeys.all(org)` only (not `organizationsKeys.lists()`); 409 invalidates `orgInvitationsKeys.all(org)`; 404 invalidates `organizationsKeys.detail(org)`; a 502 sends exactly one DELETE (no retry) and invalidates `orgInvitationsKeys.all(org)` | AC3, AC4, R9 |
| `organization-invitations-tab.test.tsx` › shows Revoke only on pending rows (All statuses: accepted, revoked and expired rows have no button); the button's accessible name includes app, role and created date | AC1 |
| `organization-invitations-tab.test.tsx` › hides Revoke without admin:organizations:write (`granted` with only `admin:organizations:read`); the tab and list still render | AC1, R4 |
| `organization-invitations-tab.test.tsx` › confirm dialog names org, app, role and dates; Cancel (and Escape) closes it, sends no DELETE, and returns focus to that row's Revoke button | AC2, AC5 |
| `organization-invitations-tab.test.tsx` › success: one DELETE to the exact path with both ids; a double click on Revoke in the dialog still sends one; the list refetches (GET count +1) and the row is gone from Pending; "Invitation revoked." in the `role='status'` region; focus on the Invitations heading | AC4, AC5, R9, R10 |
| `organization-invitations-tab.test.tsx` › while the DELETE is pending, Escape does not close the dialog and the confirm button shows "Revoking…" | R9 |
| `organization-invitations-tab.test.tsx` › 403: the dialog shows the inline ForbiddenPanel; the dialog stays open | AC3, R4 |
| `organization-invitations-tab.test.tsx` › 404: the dialog shows the 404 copy as `role='alert'` and the invitations GET is re-sent; after Close, focus goes to the heading when the row is gone | AC3, R10 |
| `organization-invitations-tab.test.tsx` › 409 invitation_accepted: the specific copy is shown and the invitations GET is re-sent | AC3 |
| `src/lib/permissions/registry.test.ts` (existing, unchanged) | drift check of the new entry |

All network mocking goes through the existing `fakeApi` / `orgsServer(write, …)` helpers (the write handler answers the DELETE). Never use a real server.

## Approach
1. **Registry (R4).** Add the entry from Files. Gate with `<Can action='organizations.revokeInvitation'>` (hide, as the credentials tab does at `app-credentials-tab.tsx:177`).
2. **Mutation hook (R2, R9)** in `api/members.ts`, next to `orgInvitationsQueryOptions`:
   - `mutationFn: (invitationId: string) => unwrap(await api.DELETE('/api/v1/organizations/{org_id}/invitations/{invitation_id}', { params: { path: { org_id: orgId, invitation_id: invitationId } } }))`
   - `retry: false`, `meta: { handlesOwnErrors: true }`.
   - `onSuccess`: invalidate `orgInvitationsKeys.all(orgId)`, then `options?.onSuccess`.
   - `onError`: on 404, invalidate `organizationsKeys.detail(orgId)` (it is the parent of the invitations key, `members.ts:30-32`). On 409 or `isUnknownOutcome`, invalidate `orgInvitationsKeys.all(orgId)`.
   - Never optimistic.
   - Use `MutationSuccessOptions` from `@/lib/mutation-success`, as `entitlements.ts` does.
3. **Error mapper** `data/invitation-errors.ts`. Rules in order:
   1. unknown outcome
   2. 409 + `invitation_accepted`
   3. any other 409
   4. 404
   5. fallback (403 → forbidden copy via `isForbidden`/`forbiddenCopy` from `@/lib/forbidden`; ApiError → `message.slice(0, 200)`; anything else → "Something went wrong.")

   Copy is in the Tests table. All of it renders as plain text (R6).
4. **Dialog** `invitation-revoke-dialog.tsx`. Copy the structure of `app-credential-revoke-dialog.tsx`: `inFlight` ref, `onOpenChange` ignored while pending, `revoke.reset()` on cancel, `destructive`, `pendingText='Revoking…'`, `confirmText='Revoke'`, and an error slot with ForbiddenPanel or `role='alert'`.
   - Title: `Revoke invitation to {org.name}?`
   - Description: "Revoke the pending invitation to join {org.name} in app `{app}` as role `{role_key}`, created {formatDate(created_at)}, expires {formatDate(expires_at)}? The invitation link stops working. This can't be undone." App and role use `font-mono`. No email, no invitation id (A1, R5).
   - Toast on success: `Invitation to {org.name} revoked.`
   - On 404/409 the dialog **stays open** and shows the copy. This matches the credential-revoke and join-request precedents. The list refetches behind it. Closing goes through the cancel path (A3).
5. **Tab**, following `app-join-requests-tab.tsx:50-68`:
   - `const [revoking, setRevoking] = useState<OrgInvitation | null>(null)`. Use the item type from the page data; no hand-written type.
   - `heading` ref on the existing `<h3>` with `tabIndex={-1}`.
   - `buttons` Map ref keyed by invitation id.
   - `focusAfter` ref plus a `useEffect` on `revoking`. Focus the row button if `isConnected`, else the heading. Success always targets the heading.
   - Add a final `<TableHead scope='col'><span className='sr-only'>Actions</span></TableHead>` and a cell with `className='text-end'`.
   - Show the button only when `i.status === 'pending' && !i.accepted_at && !i.revoked_at` (default deny for unknown statuses).
   - Button: `size='sm' variant='outline'`, visible text "Revoke", `aria-label={`Revoke invitation to ${i.app} as ${i.role_key}, created ${formatDate(i.created_at)}`}`.
   - Add a second sr-only `<p role='status' aria-live='polite'>` holding `announcement` state. It is set to "Invitation revoked." on success and cleared when a new revoke starts. It lives outside the list branch, so it survives the re-render (R10). Keep the existing count region unchanged.
   - Keep the existing step-back pager logic (lines 61-70). It handles a page that empties after the revoke.
6. **Tests** as listed. Then run all checks from `loop.config.md`.

Rules applied: R1 (no invented email), R2 (the hook goes through the `src/api` client, with types from `schema.d.ts`), R4 (registry plus `Can`, 403 handled in the dialog), R6 (plain text), R8, R9 (confirm, non-optimistic, invalidate), R10 (labelled button, sr-only header, status region, focus).

## Specialist input used
- frontend-developer:
  - Adopted: registry entry, pending-only visibility, mutation hook location and invalidation, mapper shape, dialog pattern, heading as focus target, `useState<OrgInvitation | null>` in the tab, keeping the pager step-back, test list.
  - Rejected: closing the dialog on 404/409 and moving the copy to a toast. The repo precedent (credential revoke, join requests) keeps the dialog open with `role='alert'`, and the fallback to the heading solves the missing-trigger problem.
  - Rejected: a short-id suffix in names. It is not shown in the table, so it would not help sighted users.
- security-architect:
  - Adopted: belt-and-braces visibility check with default deny, generic copy for other 409s, ambiguous-404 copy ("invitation or organization"), no id in toasts or URLs, double-click and pending-Escape tests, exact-path test, explicit "already a member" in the 409 copy.
  - Narrowed: invalidating only `orgInvitationsKeys.all` on success (adopted), but `organizationsKeys.detail` on 404 (org may be gone).
  - Not verifiable here: cross-org IDOR rejection and the audit entry belong to org-admin-api (A4, A5).

## Assumptions
- **A1 (needs Ming in the batch round; AC2 conflict).** The API does not return the invitee email (`OrgInvitationRead`: "No invitee email…"). Under R1 the confirmation names the **organization, app, role, created date and expiry date** instead of "the invited address".
  - Recommended default: accept this as the meaning of AC2.
  - Optional follow-up for org-admin-api: return a masked invitee email (for example `j***@example.com`) on `OrgInvitationRead`. Under R5 it should be masked at most. It is not filed by this ticket unless Ming asks.
- **A2 (needs Ming, low impact).** Revoke shows on `pending` rows only, not `expired`. The API documents only 404 and 409 `invitation_accepted`; its behaviour on expired or already-revoked invitations is undocumented.
  - Recommended default: pending only.
  - Follow-up question to org-admin-api: what does DELETE return for expired or revoked invitations?
- **A3.** On 404, 409 or 403 the dialog stays open with the error and the list refetches behind it, as the existing revoke dialogs do. The ticket only says "specific copy and refresh the list".
- **A4.** The dialog does not claim "recorded in the audit log": the OpenAPI snapshot does not document it. Ming can check it after merge.
- **A5.** Object-level authorization (an invitation id from another org gives 404) is enforced and tested in org-admin-api (f292148), not here.
- **A6 (cross-repo).** The ticket says the route is on org-admin-api `main` at f292148, and the endpoint is already in the local snapshot. `/run` records the delivering API ticket and confirms it is DONE and merged. No `schema.d.ts` regeneration is expected.
- **A7 (hotspot).** `src/lib/permissions/registry.ts` is likely also edited by PAN-039 (bulk role assign), and possibly PAN-040 and PAN-045, in this batch. Expect a trivial rebase conflict in the `ACTIONS` map. No other files in this plan are shared with those tickets (they touch `users` and `audit-log`).
- **A8.** UI labels are in English, as in the existing tab (ADR 0008).
- Size: about 200 lines of product code plus about 250 lines of tests. One cycle; no split.

## Blocking questions
None. A1 and A2 go to Ming in the batch approval round with recommended defaults.

## Split proposal
None.
