
# Implementation log — PAN-041

## Attempt 1

### Snapshot
- Source: org-admin-api `419735fb069ef33c9733f788eb87351c6a09ac65` (`git rev-parse HEAD`).
- Command: `uv run --frozen python -m app.cli openapi --output /home/user/admin-pan/src/api/openapi.json` (`--frozen` worked). `cmp` against the orchestrator's reference dump: identical. `pnpm api:types` regenerated `schema.d.ts`.

### Files changed
- `src/api/openapi.json`, `src/api/schema.d.ts`: regenerated.
- `src/lib/permissions/registry.ts` (+4 keys), `registry.test.ts` (+1 test).
- `src/api/openapi-snapshot.test.ts` (new, 3 tests).
- `src/features/audit-log/data/{schema,data}.ts`: 29 actions and 5 targets in API order, tones per plan table; `data.test.ts` +1 test.
- `src/features/roles/components/test-data.ts`: `is_org_owner`, `is_super_admin`, `assignment_count` defaults.
- `README.md`, `docs/adr/0001-api-client.md`: provenance and command.
- `usersListQueryOptions`: not flagged by typecheck, left alone.

### Out-of-plan files (typecheck drift, smallest edit)
- `src/features/apps/data/app-schema.ts` (~160): API `sort` gained `member_count`/`-member_count`; the `_sortsMatch` guard now uses `Exclude<..., 'member_count' | '-member_count'>`. `APP_SORTS` unchanged, so behaviour is unchanged.
- `src/features/users/components/assignment-test-data.ts`: `AssignmentRead` now requires `role_name`, `org_name`; added `'Viewer'` / `null`.
- `e2e/support/fake-api.ts`: `roleDef` gets the three new role defaults; created assignment row gets `org_name: null`, `role_name: role.name`. (e2e not run.)

### Checks
- `pnpm typecheck`: pass. `pnpm lint`: pass. `pnpm format:check`: pass.
- `pnpm test`: Test Files 125 passed (125), Tests 1081 passed (1081).
- `pnpm build`: built OK.
- No existing test was edited.

### Follow-ups
- If-Match/ETag/412 handling on the five versioned writes (org PATCH, entitlement PATCH, role permissions PUT, bug report PATCH, usage metric PATCH).
- `PATCH /users/{id}` now `x-requires-super: conditional`; `users.setStatus` could become `superOf(...)`.
- Screens: bug reports, releases, usage, deployer credentials, audit export and single entry, assignment batches, users Access column and filters.
- Apps list could offer `member_count` sort (API supports it).
- Remove obsolete `ADMIN_USERS_API_ENABLED` / `ADMIN_RBAC_API_ENABLED` from README line 38.
- Refresh spec §5.2 "API needs" table; ADR 0001 line 12 (`ErrorEnvelope` now in OpenAPI).
- An `api:snapshot` script / reviewer check against fragment splicing.
- e2e (`pnpm e2e`) not run; fake-api typechecks.
