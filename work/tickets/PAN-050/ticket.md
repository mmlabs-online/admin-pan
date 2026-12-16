# PAN-050: Issue the new app-credential scopes `mail:send` and `credentials:introspect`

| Field | Value |
|---|---|
| State | MERGED |
| Priority | P1 |
| Size | S |
| Areas | ui, security |
| Gate | none |
| Depends on | org-admin-api USR-45 |
| Needs Ming | — |
| Attempts | 0 |
| Created | 2026-12-07 |
| Claimed by | claude@2026-12-07T13:28:56Z |
| PR | https://github.com/mmlabs-online/admin-pan/pull/54 |

## Goal
Staff can issue the two app-credential scopes that org-admin-api USR-45 added (ADR-0031) from the app's Credentials
tab, so Ming can set up mail-service (org-admin-api M-16) without curl.

## Scope reference
- spaceM issue #112 (debt, project:admin-pan).
- org-admin-api USR-45 (merged, PR #126): ADR-0031, `docs/consumers.md` "Verifying app credentials", R3 class 4 (a);
  issuance rules in `app/modules/app_credentials/service.py` `issue()`; OpenAPI from org-admin-api `main`.
- Existing feature: Credentials tab and Issue credential dialog (`src/features/apps/components/app-credential-*`,
  `src/features/apps/data/app-schema.ts`, `data.ts`).

## Scope
- Refresh `src/api/openapi.json` from org-admin-api `main` and regenerate `src/api/schema.d.ts`.
- Add `mail:send` and `credentials:introspect` to `APP_CREDENTIAL_SCOPES`; both are runtime scopes (backend deploy env
  only, never CI or browser) with a short hint each.
- Scope options per app, mirroring the server rules: `admin` → `releases`, `mail:send`; `mail-service` → every
  issuable scope plus `credentials:introspect`; every other app → the issuable scopes plus `mail:send`, never
  `credentials:introspect`. `limits:write` stays as it is today.
- Show the new 409 reason `scope_not_allowed_for_app` (and the changed `admin_app` meaning) in plain words.
- The credential list shows the new scopes (and never crashes on an unknown scope value from a newer API).

## Out of scope
- Any org-admin-api change; registering the `mail-service` app (Ming, org-admin-api M-16).

## Acceptance criteria
- [ ] The Issue credential dialog offers `mail:send` for a normal app and for `admin`, and `credentials:introspect` only
  for the app with key `mail-service`; the server rules are not weakened (the server still decides).
- [ ] After issuing either new scope, the reveal step shows the runtime advice (backend deploy environment only).
- [ ] A 409 with `scope_not_allowed_for_app` shows a clear message; existing refusal messages unchanged.
- [ ] The Credentials tab lists keys with the new scopes, and an unknown scope value renders without breaking.
- [ ] `schema.d.ts` matches the refreshed `openapi.json`; tests cover the option matrix (MSW, no real server).

## Technical notes
- Files: `src/api/openapi.json`, `src/api/schema.d.ts`, `src/features/apps/data/app-schema.ts`, `data.ts`,
  `app-credential-issue-dialog.tsx` (+ tests), error mapping for credential issuance, test fixtures.
- Risk: offering a scope the server refuses only costs a 409; hiding one blocks Ming. Mirror the server exactly.

## Test plan
- Unit/browser (Vitest browser mode): option matrix per app key, hints, 409 message, list with new/unknown scopes.

## Notes / answers from Ming
- 2026-12-07 (orchestrator): created at Ming's request ("làm #112").

## Handoff
- 2026-12-07 — claude — DONE. Fast lane: planner (sonnet), implementer (sonnet), reviewer PASS (opus), a11y PASS (sonnet) = 4 calls. After review the orchestrator fixed the a11y 🟡 (runtime note live region always mounted). Snapshot refresh also brought 4 bug-report audit actions, an ETag header and If-Match description text (harmless). Medium tier: waiting for Ming's merge approval.
- 2026-12-16 — claude — MERGED by Ming (PR #54).
