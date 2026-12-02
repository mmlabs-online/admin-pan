# PAN-036 security review (appsec-engineer)

## Attempt 1

**Verdict: no blockers and no should-fix findings.** Based on reading `git diff origin/main...HEAD` and the affected files. Checks (typecheck, lint, test, build) not run by appsec; no dependency, nginx or CI files changed.

### What was checked
- **409 copy no longer echoes server messages.** OK.
  - In `src/features/roles/data/errors.ts`, `serverText` is gone. `rolePermissionsError` (~l.129) and `roleDeleteError` (~l.155) map `details[].reason` through fixed tables (`DELETE_409`, `PERMISSIONS_409`), use the "changed by someone else" text when there is no reason, and fixed generic text when the reason is unknown.
  - The lookup uses `Object.prototype.hasOwnProperty.call`, so a reason like `__proto__` or `constructor` can't pull in a prototype value.
  - `assignRoleError` in `src/features/users/data/errors.ts` (~l.55–108) follows the same pattern.
  - `role-permissions-dialog.test.tsx` checks that "server text" does not appear.
  - The other 409 paths in the roles file (create, rename, default role) were already fixed copy.
- **API-provided names rendered as text only (R6).** OK.
  - `role_name` and `org_name` reach the screen only through `roleLabel` and `scopeLabel` (`src/features/users/data/assignments.ts`), rendered as React text children inside `<bdi>` in `user-role-assignments.tsx` (~l.192), `role-assignment-revoke-dialog.tsx` (~l.106), `role-holders-sheet.tsx` (~l.201).
  - `assignment_count` is interpolated as a number into a text string (`role-delete-dialog.tsx` l.71).
  - No `dangerouslySetInnerHTML`, `innerHTML` or data-built `href`.
- **No new requests or data in URLs (R5).** OK.
  - The revoke dialog dropped its per-assignment organization lookup (`organizationQueryOptions`): one request fewer.
  - The role-definition fetch is unchanged; it still decides `privileged`.
  - Invalidation widened from `rolesKeys.holdersOf(app)` to `rolesKeys.all(app)` (`src/features/users/api/queries.ts` l.358): refetches roles already loaded, no new endpoint or URL data.
  - No per-row (N+1) requests. No tokens or emails added to logs, toasts or URLs.
- **The UI mirrors permissions rather than deciding them (R4).** OK.
  - The org-owner marker and delete hint now come from the API's `role.is_org_owner` instead of an app-side id comparison (`roles-row-actions.tsx` l.31; `role-name-cell.tsx`).
  - The hint and the `assignment_count` note in the delete dialog are advisory; every 409 is still handled and shown.
  - Removing the `organizations.view` check in the revoke dialog is correct, because the dialog no longer fetches the organization.

### Follow-ups (outside this ticket, R7)
- **Older server-message echo (not in this diff).** `statusChangeError` in `src/features/users/data/errors.ts` (l.28) still shows `error.message.slice(0, 200)` for other API errors. Rendered as text, so no XSS risk, but against the "never the server message" direction. Map it by error code in a later ticket.
- **API-side check (org-admin-api).** `org_name` now arrives in role-assignment responses for anyone with `admin:roles:assign`, even without organization view permission. The UI previously skipped the org lookup when `organizations.view` was denied. If that should not be visible to those users, org-admin-api should decide; this repo only displays what it gets.
