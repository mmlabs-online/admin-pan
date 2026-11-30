Status: READY

# Plan — PAN-041: Refresh the full OpenAPI snapshot and permission registry

## Spec summary
- CLAUDE.md R2: "Request/response types come from the generated OpenAPI schema, never hand-written copies."
- `docs/spec-v1.md` §7: "Every admin task org-admin-api supports can be done in the UI, without raw API calls." This ticket only provides the types that later tickets need. It adds no screen.
- `docs/spec-v1.md` §5.8 and §5.9 name the endpoints that arrive with this snapshot: `GET /api/v1/bug-reports`, `GET/PATCH /api/v1/bug-reports/{id}` (`admin:bug-reports:read` / `:write`), and `GET /api/v1/releases`, `/releases/live`, `/releases/{id}`. They are not screens in this ticket.
- ADR 0001 (Decision, line 10): "Types come from a committed snapshot `src/api/openapi.json` … `pnpm api:types` writes `src/api/schema.d.ts`; CI regenerates it and fails on a diff."
- Ticket ACs 1–5, quoted in the table below.

Source: org-admin-api `main` at `419735fb069ef33c9733f788eb87351c6a09ac65`, checked out at `/home/user/mmlabs-online/org-admin-api`. It descends from f292148, so the dependency is met (orchestrator fact). PAN-036 is still BACKLOG, so nothing needs rebasing now.

## Acceptance criteria → verification
| # | Criterion | How the reviewer verifies it |
|---|---|---|
| 1 | `src/api/openapi.json` is a full copy of org-admin-api `/openapi.json` at a recorded commit, and `schema.d.ts` is generated from it (R2). | (a) `cd /home/user/mmlabs-online/org-admin-api && git rev-parse HEAD` equals the SHA recorded in `README.md` and `impl-log.md`. (b) `uv run python -m app.cli openapi --output <scratch>/o.json && cmp <scratch>/o.json /home/user/admin-pan/src/api/openapi.json` shows the files are byte-identical. (c) `pnpm api:types && git diff --exit-code src/api/schema.d.ts` is clean, which is the same check CI runs. |
| 2 | The permission registry and its drift tests cover the new keys (`admin:bug-reports:*`, `admin:usage:*`); no new route or screen is added. | `registry.test.ts › ADMIN_PERMISSIONS equals the set of x-permission values in openapi.json` passes. New `registry.test.ts › includes the bug-reports and usage keys from the snapshot` passes. `git diff --stat origin/main -- src/routes src/features/*/index.tsx` is empty, and `routeTree.gen.ts` is unchanged. |
| 3 | Paths now present: users `include`/`app`/`role_id` and the user search body, assignment batches, staff invitation revoke, audit export and single entry, `If-Match` headers, bug reports, releases, usage, deployer credentials. | New test `src/api/openapi-snapshot.test.ts` (see Tests) passes. |
| 4 | Drift exposed in existing screens is fixed only as far as needed to keep them working; anything larger goes to follow-ups (R7). | The diff outside the two generated files is limited to the files listed below. The `## Follow-ups` section of impl-log lists the deferred items (see Assumptions). |
| 5 | All checks and existing tests pass (R8). | `pnpm typecheck && pnpm lint && pnpm format:check && PLAYWRIGHT_CHROMIUM_PATH=/opt/pw-browsers/chromium pnpm test && pnpm build` all pass. |

## Files to create / modify
| File | Change | Required because |
|---|---|---|
| `src/api/openapi.json` | Replace the whole file with the generator output at 419735f. No hand edits, no splicing. | AC1 |
| `src/api/schema.d.ts` | Regenerate with `pnpm api:types`. No hand edits. | AC1 |
| `src/lib/permissions/registry.ts` | Add `'admin:bug-reports:read'`, `'admin:bug-reports:write'`, `'admin:usage:read'` and `'admin:usage:write'` to `ADMIN_PERMISSIONS`, keeping alphabetical order (`bug-reports` after `audit`, `usage` after `stats`). No `ROUTE_PERMISSIONS` or `ACTIONS` entries. | AC2. Without these keys the set-equality test fails. |
| `src/lib/permissions/registry.test.ts` | Add one explicit test naming the four keys. | AC2 |
| `src/api/openapi-snapshot.test.ts` (new) | Presence test for the AC3 paths, params and headers. Reads `@/api/openapi.json?raw`. | AC3 |
| `src/features/audit-log/data/schema.ts` | Add the 29 new `AuditAction` values and the 5 new `AuditTarget` values to `auditActionSchema` / `auditTargetSchema`, in the API's enum order. The `Same<>` compile guards fail until this is done. | AC4 (typecheck) |
| `src/features/audit-log/data/data.ts` | Add the same 29 actions to `actionTones`, using the tones in the table under Approach and the API's enum order. Add the 5 targets to `targetLabels`. | AC4 (typecheck: `Record<AuditAction, Tone>` and `Record<AuditTarget, string>` are exhaustive) |
| `src/features/audit-log/data/data.test.ts` | Add one test covering the new actions and targets. | AC4 |
| `src/features/roles/components/test-data.ts` | In the `role()` factory defaults, add `is_org_owner: false`, `is_super_admin: false` and `assignment_count: 0`. | AC4: `RoleDefinitionRead` now requires these fields. `apps/components/test-data.ts` reuses `role()`, so it is fixed too. |
| `src/features/users/api/queries.ts` | Only if `pnpm typecheck` flags the users list: annotate the `usersListQueryOptions` `queryFn` return as `Promise<components['schemas']['Page_UserRead_']>`, the same pattern as `userPickerQueryOptions` at line 164. Otherwise leave the file alone. | AC4. `GET /users` and `POST /users/search` now return `anyOf[Page_UserWithAccessRead_, Page_UserRead_]`, and we never send `include`. |
| `README.md` (lines 45–54 only) | Replace the inline-python/flags command with `uv run --frozen python -m app.cli openapi --output <admin-pan>/src/api/openapi.json` (or `make openapi OUT=…`) followed by `pnpm api:types`. Replace the provenance line with "Snapshot: org-admin-api main `419735fb069ef33c9733f788eb87351c6a09ac65` (2026-11-30), full document from `app.cli openapi`; regenerate the whole file, never splice fragments." | AC1 (recorded commit). The current line names the wrong commit and command (architect finding 1). |
| `docs/adr/0001-api-client.md` (line 10 only) | Replace "(dumped offline from org-admin-api with the users and RBAC flags on)" with "(the full document from org-admin-api `python -m app.cli openapi`, regenerated whole, never spliced; source commit recorded in README)". | AC1. This decision outlives the ticket, so amend the existing ADR rather than add a new one. |
| Any other file that `pnpm typecheck` or `pnpm test` flags after regeneration | Make the smallest edit that restores the previous behaviour (fixture field, enum member, drift-test constant that follows the API). Record each one in impl-log with file:line and the reason. | AC4, R7 |

## Tests to write
| Test (file › name) | Covers |
|---|---|
| `src/api/openapi-snapshot.test.ts › contains the staff paths added since PAN-009` | AC3. Asserts each key exists in `paths`: `/api/v1/users/search` (post), `/api/v1/apps/{key}/roles/{role_id}/assignment-batches`, `/api/v1/organizations/{org_id}/invitations/{invitation_id}`, `/api/v1/audit-logs/export`, `/api/v1/audit-logs/{audit_log_id}`, `/api/v1/bug-reports`, `/api/v1/bug-reports/{report_id}`, `/api/v1/releases`, `/api/v1/releases/live`, `/api/v1/releases/{release_id}`, `/api/v1/apps/{key}/usage-metrics`, `/api/v1/apps/{key}/user-usage/{user_id}`, `/api/v1/deployer-credentials`, `/api/v1/deployer-credentials/{credential_id}`. |
| `src/api/openapi-snapshot.test.ts › GET /users accepts include, app and role_id` | AC3. Checks the parameter names of `paths['/api/v1/users'].get.parameters`, and that the search body has `app`, `role_id` and `include` properties. |
| `src/api/openapi-snapshot.test.ts › If-Match is an optional header on the versioned writes` | AC3. For `PATCH /organizations/{org_id}`, `PATCH /organizations/{org_id}/entitlements/{entitlement_id}`, `PUT /apps/{key}/roles/{role_id}/permissions`, `PATCH /bug-reports/{report_id}` and `PATCH /apps/{key}/usage-metrics/{metric_id}`, a parameter with `in: 'header'`, `name` matching `/^if-match$/i` and `required` not `true`. |
| `registry.test.ts › includes the bug-reports and usage keys from the snapshot` | AC2. The four keys are in `ADMIN_PERMISSIONS`, and each one is the `x-permission` of at least one operation in the snapshot. |
| `audit-log/data/data.test.ts › bug report, release, usage and deployer credential entries are listed and parse in search` | AC4. Covers a sample from each new family (`bug_report.created`, `release.deleted`, `usage_metric.created`, `deployer_credential.revoked`): each is in `actionOptions`, and `auditLogSearchSchema.parse({action, targetType})` accepts it with the matching new target. `targetLabels.bug_report === 'Bug report'`. `actionOptions.length` equals the `AuditAction` enum length in `openapi.json`. |

The existing tests must pass unchanged, except for drift tests whose constant must follow the API. Any such edit goes in impl-log.

## Approach
1. **Regenerate, don't splice (AC1, R2).** Run `cd /home/user/mmlabs-online/org-admin-api && git rev-parse HEAD`, which should give 419735fb…. Then run `uv run --frozen python -m app.cli openapi --output /home/user/admin-pan/src/api/openapi.json`. If `--frozen` fails, run without it and note that in impl-log. Check with `cmp` that the output matches `/tmp/claude-0/-home-user-admin-pan/e916e16e-5d87-549f-aaac-e06122df3d7a/scratchpad/openapi-419735f.json`. Then run `pnpm api:types`. Both files are in `.prettierignore` and the ESLint ignores; don't format them. If `main` has moved and the implementer uses a newer SHA, record that SHA everywhere instead of 419735f.
2. **Registry (AC2).** Add the four keys and the explicit test. The set-equality test (`registry.test.ts:25`) is the drift signal. Commit it together with the snapshot.
3. **Typecheck-driven drift fix (AC4).** Run `pnpm typecheck` and fix only what it flags. Expected breaks and fixes:
   - **Audit enums.** `AuditAction` gains 29 values and `AuditTarget` gains 5 (diffed against the current snapshot at lines 761–996). The tones below follow the existing verb conventions in `data.ts` (created/issued/granted → success, updated/synced → info, revoked/purged → warning, deleted → danger, reads/logouts → neutral):

     | Action | Tone |
     |---|---|
     | `organization.members_read`, `organization.invitations_read`, `usage.read` | neutral |
     | `organization.member_removed` | warning |
     | `user.display_name_changed` | info |
     | `deployer_credential.issued` | success |
     | `deployer_credential.revoked` | warning |
     | `usage_events.purged` | warning |
     | `audit_log.exported` | info |
     | `bug_report.created`, `bug_report.attachment_added` | info |
     | `bug_report.marked_done` | success |
     | `bug_report.reopened` | warning |
     | `bug_report.note_updated` | info |
     | `release.created` | success |
     | `release.updated`, `release.deployment_reported` | info |
     | `release.deleted` | danger |
     | `usage_metric.created` | success |
     | `usage_metric.updated` | info |
     | `usage_metric.archived` | warning |
     | `usage_metric.restored` | success |
     | `usage_limit_override.set` | success |
     | `usage_limit_override.updated` | info |
     | `usage_limit_override.removed` | warning |
     | `usage.consumed`, `usage.settled`, `usage.refunded` | neutral |
     | `token.super_admin_org_issued` | warning |

     Target labels: `deployer_credential` → 'Deployer credential', `bug_report` → 'Bug report', `release` → 'Release', `usage_metric` → 'Usage metric', `usage_limit_override` → 'Usage limit override'. `ActorKind` and `AuditOutcome` are unchanged. `AuditLogRead` is unchanged: `actor_label` and `app_key` were already in the snapshot.
   - **`RoleDefinitionRead`** now requires `is_org_owner`, `is_super_admin` and `assignment_count`. Fix it with factory defaults in `roles/components/test-data.ts`. There is no production mock data typed with it. The untyped JSON literal in `role-permissions-dialog.test.tsx:65` doesn't need a change. Don't add UI for these fields (that is PAN-036).
   - **Users list union.** Use the narrowing annotation only if flagged. `UserWithAccessRead` is a structural superset of `UserRead`, so it probably compiles as is.
   - **`UserStatusUpdate` → `UserUpdate`.** Nothing in `src/` names it, and `{status}` is still valid. No change.
   - `AppStatus`, `PermissionScope`, `AppCredentialScope`, `JoinPolicy`, `OrgMode`, `InvitationStatus` and `UserStatus` are unchanged (checked).
4. **Tests.** Run `PLAYWRIGHT_CHROMIUM_PATH=/opt/pw-browsers/chromium pnpm test`. The `?raw` drift tests (`app-schema.test.ts`, `apps/data/data.test.ts`, `entitlement-schema.test.ts`, `members.test.ts`, `organizations/data/schema.test.ts`, `role-schema.test.ts`, `users/api/queries.test.tsx`) may flag a changed pattern, limit or enum. Update the mirrored constant to the API value only when that keeps the current screen's behaviour. If a change alters what a form accepts or what a screen shows, record it as a follow-up and stop to report it, rather than redesigning.
5. **Docs (AC1).** Edit README lines 45–54 and ADR 0001 line 10 as listed above. Record the SHA, the command and the `cmp` result in impl-log.
6. **Checks (R8).** Run typecheck, lint, format:check, test and build. The PR body summarises the snapshot diff structurally: 49 → 77 paths, the new schema families, `RoleDefinitionRead` required-field changes, the `UserStatusUpdate` → `UserUpdate` rename, and 4 new permission keys. Reviewers then don't have to read the ~17k generated lines.

Rules:
- **R1, R11:** no endpoint is called, faked or given a UI.
- **R2:** types come only from regeneration.
- **R4:** the registry mirrors the API's keys.
- **R7:** behaviour changes go to follow-ups.
- **R8:** see step 6.
- **R3, R5, R6, R9, R10:** not affected.

## Specialist input used
- **api-platform-engineer.**
  - Adopted rec 1 (copy whole, then `api:types`), rec 3 (four keys, registry only), rec 4 (narrow the users union only if flagged), rec 5 (If-Match → follow-up) and rec 6 (PAN-036 coordination).
  - Rec 2 (a sidecar `openapi.source.*` file): rejected in favour of the architect's README line. One provenance location is enough, and the reviewer checks it by regenerating and comparing bytes.
  - Open question "keep `/auth/*` paths?": yes, it is a full copy (AC1).
- **software-architect.**
  - Adopted R-1 (generator, no splicing), R-2 (README + impl-log provenance; ADR 0001 amended), R-3 (keys only, plus one explicit assertion), R-4 (fixture defaults and audit enum members; tones chosen per the existing convention rather than all neutral, so the reviewer has a fixed table), R-5 (structural PR summary) and R-6.
  - Not adopted: updating `docs/spec-v1.md:69`. That line dates the §5.2.1–§5.2.2 gap analysis, not the current snapshot; refreshing that table is scope (follow-up).
  - Q3 (`api:snapshot` script / CI check): follow-up.

## Assumptions
- 419735f is the pinned source. If the implementer finds `main` has moved, using a newer SHA is fine as long as it is recorded consistently and AC3 still holds.
- Adding the four keys to `ADMIN_PERMISSIONS` changes no runtime behaviour. They are only used by test fixtures that grant "all permissions" (`ADMIN_PERMISSIONS` as `granted`), which stays a superset.
- Follow-ups for impl-log (R7), not this diff:
  - `If-Match`/ETag/412 handling on the five versioned writes. The PATCH org, entitlement and role-permissions screens exist today.
  - `PATCH /users/{user_id}` now carries `x-requires-super: conditional` ("Target user holds a privileged role assignment"). `users.setStatus` could become `superOf(...)`, but that changes UI behaviour, so it is left for a later ticket.
  - Screens for bug reports (§5.8), releases (§5.9), usage, deployer credentials, audit export and single entry, assignment batches (§5.2.2) and the users Access column and filters (§5.2.1).
  - Remove the obsolete `ADMIN_USERS_API_ENABLED` / `ADMIN_RBAC_API_ENABLED` flags from README line 38 (dev run command).
  - Refresh the `docs/spec-v1.md` §5.2 "API needs" table, which still says "missing" for `include=access`, `app`/`role_id` and the bulk endpoint.
  - ADR 0001 line 12 says the OpenAPI declares no error envelope; the snapshot now has `ErrorEnvelope`. Consider generating `ApiError`'s envelope type.
  - An `api:snapshot` script or reviewer checklist item to prevent fragment splicing.
- Coordination with PAN-036 (BACKLOG): if this lands first, PAN-036 drops its "refresh fragments" step and reuses the three fixture defaults added here.

## Blocking questions
None

## Split proposal
None. The generated diff is large but mechanical, and the hand-written changes are about 150 lines.

## Screens
None. No route or screen is added or changed in behaviour. The audit-log filter's action and target option lists grow, because they are derived from the generated enums.

## API calls used
None. No call is added or changed. `usersListQueryOptions` may gain only a return-type annotation; the request is unchanged.
