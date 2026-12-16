Status: READY

# Plan — PAN-050: Issue the new app-credential scopes `mail:send` and `credentials:introspect`

## Scope summary
Quoted from `ticket.md` (Scope):
- "Refresh `src/api/openapi.json` from org-admin-api `main` and regenerate `src/api/schema.d.ts`."
- "Add `mail:send` and `credentials:introspect` to `APP_CREDENTIAL_SCOPES`; both are runtime scopes (backend deploy env only, never CI or browser) with a short hint each."
- "`admin` → `releases`, `mail:send`; `mail-service` → every issuable scope plus `credentials:introspect`; every other app → the issuable scopes plus `mail:send`, never `credentials:introspect`. `limits:write` stays as it is today."
- "Show the new 409 reason `scope_not_allowed_for_app` (and the changed `admin_app` meaning) in plain words."
- "The credential list shows the new scopes (and never crashes on an unknown scope value from a newer API)."

Server rules mirrored (read-only checkout /home/user/org-admin-api @ f3ecf15): `app/modules/app_credentials/service.py` `issue()` lines ~118-135 (`_ADMIN_SCOPES = {releases, mail:send}`; 409 `admin_app` "The admin app may hold only releases and mail:send credentials"; 409 `scope_not_allowed_for_app` "This scope is reserved for the mail-service app" when `credentials:introspect` on any app but `mail-service`; `limits:write` still 409 `scope_not_available`); ADR-0031 §1; `docs/consumers.md` "Verifying app credentials". Both new scopes are in the API's `RUNTIME_SCOPES` (models.py). CLAUDE.md R1/R4: the server still decides; the UI only mirrors.

Ticket text is "every issuable scope" for `mail-service`; the server also allows `mail:send` on `mail-service` (it is an enabled non-admin app), so the matrix below includes it (see Assumptions A1).

## Acceptance criteria → verification
| # | Criterion | How the reviewer verifies it |
|---|---|---|
| 1 | Dialog offers `mail:send` for a normal app and `admin`, and `credentials:introspect` only for `mail-service`; server not weakened | `app-credential-issue-dialog.test.tsx` › "offers the option matrix per app" (calechip / admin / mail-service option lists) and `data.test.ts` › `credentialScopeOptions` matrix; no client-side block of anything the server allows |
| 2 | After issuing either new scope, reveal shows the runtime advice | `app-credential-issue-dialog.test.tsx` › `it.each(['mail:send','credentials:introspect'])` reveal alert contains "store it only in the backend's deploy environment, never in CI variables or browser code"; `data.test.ts` › `isRuntimeScope` true + hint contains the runtime advice |
| 3 | 409 `scope_not_allowed_for_app` shows a clear message; existing refusal messages unchanged | `errors.test.ts` › `credentialIssueError` (new reason, new `admin_app` text, all other existing assertions untouched) and dialog test 409 table row |
| 4 | Credentials tab lists keys with the new scopes; unknown scope value renders without breaking | `app-credentials-tab.test.tsx` › new/unknown-scope rows (`mail:send`, `credentials:introspect`, `future:scope` rendered in `<code>`, no throw, Revoke still works) |
| 5 | `schema.d.ts` matches refreshed `openapi.json`; option matrix tested with MSW | Check "API types in sync" (`pnpm api:types && git diff --exit-code src/api/schema.d.ts`); `data.test.ts` › "APP_CREDENTIAL_SCOPES equals the AppCredentialScope enum in openapi.json"; dialog tests use the existing MSW `fakeApi` |

## Ming verification after merge
- Against the real API: register `mail-service` (org-admin-api M-16), open its Credentials tab, issue `credentials:introspect` and `mail:send`. (Ming-only; not in the reviewer table.)

## Files to create / modify
| File | Change | Required because | High path? |
|---|---|---|---|
| `src/api/openapi.json` | Refresh from org-admin-api (command under Approach step 1) | Scope item 1; adds enum values, `/api/v1/app-credentials/introspect`, `CredentialIntrospect*` schemas, audit action | No |
| `src/api/schema.d.ts` | Regenerate with `pnpm api:types` (never hand-edit) | Types only from generated schema (R2) | No |
| `src/features/apps/data/app-schema.ts` (l.130-145) | Append `'mail:send'`, `'credentials:introspect'` to `APP_CREDENTIAL_SCOPES` in the API enum order (`..., 'limits:write', 'mail:send', 'credentials:introspect'`); the `Same<>` guard then compiles; add `export const MAIL_SERVICE_APP_KEY = 'mail-service'` next to `ADMIN_APP_KEY` | Scope item 2/3 | No |
| `src/features/apps/data/data.ts` (l.83-121) | `credentialScopeOptions` matrix, `RUNTIME_SCOPES` + 2, `credentialScopeHints` + 2, doc comments | Scope items 2/3 | No |
| `src/features/apps/data/errors.ts` (l.396-412) | `credentialIssueError`: new `scope_not_allowed_for_app` case, new `admin_app` text | Scope item 4 | No |
| `src/features/apps/components/app-credential-issue-dialog.tsx` (l.329-336) | Pre-issue runtime note: add branches for the two new scopes (currently the `else` says "read or report usage", wrong for them); pass-through otherwise | Honest per-scope warning (AC2) | No |
| `src/features/apps/data/data.test.ts` | Update matrix/runtime tests, add mail-service case | AC1, AC2, AC5 | No |
| `src/features/apps/data/errors.test.ts` (l.426-465) | New reason + new admin_app text | AC3 | No |
| `src/features/apps/components/app-credential-issue-dialog.test.tsx` | Update "calechip offers 5 scopes" (l.335), "admin offers only releases" (l.351), leak-regression `it.each`, add mail-service, reveal-advice, 409 row (l.276-301) | AC1-3 | No |
| `src/features/apps/components/app-credentials-tab.test.tsx` and `src/features/apps/components/test-data.ts` | Add credentials with the new and an unknown scope to fixtures; list test | AC4 | No |
| `src/features/apps/components/test-fixtures.tsx` | Only if an app `mail-service` fixture is needed to open the dialog for that key (check `openDialog(screen, key)` first); else untouched | AC1 | No |

`app-credentials-tab.tsx` needs no change: it already renders `<code>{credential.scope}</code>` (l.145) with no scope lookup. Do not edit other files; none match a High path.

## Data model / migration
None.

## API contract
| Method | Path | Request | Response | Codes | Permission |
|---|---|---|---|---|---|
| POST | `/api/v1/apps/{key}/credentials` (existing) | `{scope}` now also `mail:send`, `credentials:introspect` | `AppCredentialIssued` (scope enum widened) | 409 reasons: `admin_app`, `scope_not_allowed_for_app`, `app_disabled`, `scope_not_available`, `credential_limit` | `admin:apps:write` + `admin:*` (unchanged) |
| POST | `/api/v1/app-credentials/introspect` (new in snapshot) | server-to-server for mail-service | n/a | n/a | not used by this UI; no `x-permission` (service credential) |

## Scope-option matrix (`credentialScopeOptions(appKey)`, option order = API enum order)
`ISSUABLE_SCOPES` stays `manifest, releases, org-members:read, usage:read, usage:write` (unchanged; `limits:write` never offered).

| App key | Options offered | Server refusals still possible |
|---|---|---|
| `admin` | `releases`, `mail:send` | 409 `credential_limit` |
| `mail-service` | `manifest`, `releases`, `org-members:read`, `usage:read`, `usage:write`, `mail:send`, `credentials:introspect` | `app_disabled`, `credential_limit` |
| any other (e.g. `calechip`) | `manifest`, `releases`, `org-members:read`, `usage:read`, `usage:write`, `mail:send` | `app_disabled`, `credential_limit` |

Match `app.key` exactly (case-sensitive; app keys are immutable lowercase).

## Copy (exact text)
- Hint `mail:send`: `Callers of mail-service authenticate with it to send mail for this app. Backend deploy environment only, never CI or browser code.`
- Hint `credentials:introspect`: `mail-service asks org-admin-api with it whether a caller's mail:send key is active. Backend deploy environment only, never CI or browser code.`
- Pre-issue runtime note (dialog, `role=status`): `mail:send` → `This key lets the holder send mail as ${app.name}.`; `credentials:introspect` → `This key can check whether any mail:send credential is active.` (existing two texts unchanged.)
- 409 `scope_not_allowed_for_app`: `Only the mail-service app can have credentials:introspect credentials.`
- 409 `admin_app` (replaces `The admin app can only have releases credentials.`): `The admin app can only have releases and mail:send credentials.`
- All other messages unchanged. Server `message` text is never shown for mapped reasons (existing convention).

## Tests to write
| Test (file › name) | Covers |
|---|---|
| `data.test.ts` › `credentialScopeOptions` matrix: admin → `['releases','mail:send']`; `mail-service` → 7 values above; calechip → 6 values; `credentials:introspect` absent for admin and calechip; `limits:write` absent everywhere | AC1 |
| `data.test.ts` › runtime/hint test: runtime set = `org-members:read, usage:read, usage:write, limits:write, mail:send, credentials:introspect`; new hints contain "Backend deploy environment only, never CI or browser code" | AC2 |
| `data.test.ts` › enum equals `openapi.json` (existing; passes only after refresh) | AC5 |
| `errors.test.ts` › `scope_not_allowed_for_app` text; `admin_app` new text; others unchanged | AC3 |
| `app-credential-issue-dialog.test.tsx` › "calechip offers 6 scopes (no limits:write, no credentials:introspect)" | AC1 |
| same › "admin offers releases and mail:send" (control-plane note kept) | AC1 |
| same › "mail-service offers 7 scopes incl. credentials:introspect" (open dialog for app key `mail-service`; add fixture if missing) | AC1 |
| same › `it.each(['mail:send','credentials:introspect'])` issue then reveal alert shows backend-deploy-only advice; pre-issue note shown; secret not in caches/DOM after close (extend leak regression `it.each`) | AC2 |
| same › 409 table: `scope_not_allowed_for_app` and new `admin_app` messages; dialog stays in confirm phase | AC3 |
| `app-credentials-tab.test.tsx` › "lists mail:send, credentials:introspect and an unknown scope value; table and Revoke still work" | AC4 |
| CI check "API types in sync" | AC5 |

All dialog/tab tests use the existing MSW `fakeApi`; never a real server.

## Approach
1. Refresh the snapshot (earlier tickets PAN-014 / PAN-015b did it this way; checkout is read-only, so use a temp venv and an output path outside the repos):
   `cd /home/user/org-admin-api && UV_PROJECT_ENVIRONMENT=<scratch>/venv uv run --frozen python -m app.cli openapi --output <scratch>/openapi.json` (equivalent: `make openapi OUT=<path>`), then `cp <scratch>/openapi.json /home/user/admin-pan/src/api/openapi.json` and `pnpm api:types`. Record the org-admin-api commit (`git -C /home/user/org-admin-api rev-parse --short HEAD`, currently f3ecf15) in impl-log. No hand edits. I ran this dry-run during planning: the generated doc differs from the current snapshot by ~290 diff lines, all USR-45-related (new enum values, introspect path, `CredentialIntrospect*` schemas, `app_credential.introspected` audit action, 409 description); the new path carries no `x-permission`, so `registry.test.ts` should stay green. If any other test goes red from unrelated drift, fix only what the diff forces and record it (R7); fall back to a hand-patch only if the full regeneration breaks unrelated tests, as PAN-013 did, and say so in impl-log.
2. Run `pnpm typecheck`: the `Same<>` guard in `app-schema.ts` and the `Record<AppCredentialScope, string>` hints force the TypeScript edits in steps 3-4.
3. `app-schema.ts`: extend `APP_CREDENTIAL_SCOPES`, add `MAIL_SERVICE_APP_KEY`.
4. `data.ts`: matrix, runtime set, hints. `errors.ts`: copy above. Dialog: per-scope pre-issue note via a small lookup, not nested ternaries.
5. Tests per the table; `pnpm format`, then the checks in loop.config.md (format, typecheck, lint, api:types diff, test, build). E2E not required (no routing/auth change).
Rules: R1/R4 (server decides; no client block beyond the mirrored options), R2 (types from generated schema), R5/R7 (ADR 0007: secret only in component state; unchanged), R10 (existing select/labels unchanged).

## Specialist input used
None (fast lane, no consults).

## Assumptions
- A1. `mail-service` also gets `mail:send` (server allows it; ticket says "every issuable scope plus `credentials:introspect`"). Harmless: a wrong offer costs only a 409, hiding one would block Ming. Easy to drop if Ming disagrees.
- A2. The unknown-scope AC needs no component change (the tab prints the string verbatim); the test is the deliverable. `isRuntimeScope`/hint lookups are only done for chosen/issued scopes, so an unknown value from a newer API in the reveal step falls through to the non-runtime advice; acceptable, not changed (R7).
- A3. Hotspots: PAN-049 (Assign role dialog) touches other files; no other open ticket is known to edit `src/features/apps/data/*` or `openapi.json`/`schema.d.ts`; if one is open, expect a rebase on the generated files (regenerate rather than merge).
- A4. Size estimate ~120 hand-written lines (excluding generated), within one cycle.

## Blocking questions
None.

## Split proposal
None.
