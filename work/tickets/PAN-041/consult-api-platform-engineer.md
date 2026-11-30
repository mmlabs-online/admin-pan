# PAN-041 consult: api-platform-engineer (read-only)

Source compared: `src/api/openapi.json` (current snapshot) vs org-admin-api `main` 419735f, generated with `uv run python -m app.cli openapi --output <path>`. The agent had only Read/Grep/Glob, so it could not run `tsc` or a real diff. The findings come from comparing path lists, schema-name lists and spot-reads of the two JSON files.

## Findings

**Paths and schemas (snapshot vs 419735f)**
- The snapshot has 49 paths and the new document has 77. Every old path survives, and none was removed.
- Schemas were only added. The one removal is `UserStatusUpdate`, replaced by `UserUpdate`. `UserUpdate` has `display_name` (nullable) and `status` (optional and nullable), with `additionalProperties: false`.
- `useSetUserStatusMutation` in `src/features/users/api/queries.ts` (line ~209) sends `{status}`. That still type-checks. Nothing in `src/` names `UserStatusUpdate`.
- **Likely type break:** `GET /users` and `POST /users/search` now return `anyOf[Page_UserWithAccessRead_, Page_UserRead_]`. The old responses were a single `Page_UserRead_`. The users list and search hooks and their tests (`queries.ts`, `queries.test.tsx`) will probably need a narrowing step or a cast. The cleanest fix is to read the response as `Page_UserRead_`, since `UserWithAccessRead` is `UserRead` plus `access`/`access_truncated`. Without `include=access` the API returns `UserRead`. Not confirmed against the generated `schema.d.ts`.
- `GET /users` and `POST /users/search` gain the `include`, `app` and `role_id` params and the search body. Those are additive.
- New schema families that are unused by `src/` today: bug reports, releases, usage metrics and user usage, assignment batches, deployer credentials, `AppOrgMemberRead`, `AppOrgInvitationRead`, `OrgMemberRemove`, and `DisplayNameSet`.
- New app-scoped org member and invitation paths exist under `/apps/{key}/orgs/{org_id}/...`.
- Other paths that fit the ticket's list:
  - `/apps/{key}/roles/{role_id}/assignment-batches`
  - `/audit-logs/export`
  - `/audit-logs/{audit_log_id}`
  - `/organizations/{org_id}/invitations/{invitation_id}` (staff invitation revoke)
  - `/releases`, `/releases/live` and `/releases/{release_id}`
  - `/apps/{key}/releases/{environment}/{version}` and `.../deployment`
  - `/deployer-credentials` and `/deployer-credentials/{credential_id}`
- The new document also has `/auth/bug-reports*`, `/auth/profile`, `/auth/orgs/{org_id}/members/{user_id}/remove` and the usage consume/refund/settle paths. These are not staff-UI paths. `/auth/*` and the app-credential or deployer-credential usage endpoints use other auth schemes. The new `deployerCredential` security scheme is also present. Keep them in the snapshot (full copy), but add no code for them.
- Some `AuditLogRead` fields (`actor_label`, `app_key`) look new or changed (only the top of the schema was read). Check `src/features/audit-log` after regeneration.

**Permission registry**
- The registry is `src/lib/permissions/registry.ts`: a hand-written `ADMIN_PERMISSIONS` array, plus `ROUTE_PERMISSIONS` and `ACTIONS` that each name the operations they cover.
- The drift tests are in `registry.test.ts`. The first test asserts that the set of `x-permission` values in `src/api/openapi.json` equals `ADMIN_PERMISSIONS` exactly. It will fail on regeneration until the new keys are added; that is the intended drift signal.
- New `x-permission` keys: `admin:bug-reports:read`, `admin:bug-reports:write`, `admin:usage:read`, `admin:usage:write`. The existing 12 keys are unchanged.
- Releases and deployer credentials use only `admin:*`, already in the list. Deployer credentials use `admin:*` everywhere. For releases, `GET /releases` carries `admin:users:read`; `/releases/live` and the `/releases/{release_id}` group carry `admin:*`. `/apps/{key}/releases/...` and `/releases/{release_id}` were not read; check them when adding keys.
- `/roles/{role_id}/assignment-batches` is `admin:roles:assign`, an existing key.
- 10 operations carry `x-requires-super`, more than before. The "super" test only checks the operations that `ACTIONS` names, so extra super operations won't fail it.
- `source.test.ts` iterates `ADMIN_PERMISSIONS` and expects `unknown` from the production source; it passes without edits.
- `permits.test.ts`, `me-permissions.test.tsx` and similar tests mention keys but were not read. A new key might break a test that enumerates all of them.
- Since no new route or screen is added, the new keys go into `ADMIN_PERMISSIONS` only. No `ACTIONS` entries, because `ACTIONS` needs operations a screen uses.
- `ADMIN_PERMISSION_PATTERN` already accepts `bug-reports` (hyphens allowed).

**If-Match**
- Five operations take an optional `If-Match` header (`required: false`) and return `ETag`; stale values give 412 `precondition_failed`:
  - `PUT /apps/{key}/roles/{role_id}/permissions`
  - `PATCH /apps/{key}/usage-metrics/{metric_id}`
  - `PATCH /bug-reports/{report_id}`
  - `PATCH /organizations/{org_id}`
  - `PATCH /organizations/{org_id}/entitlements/{entitlement_id}`
- Existing code is unaffected: nothing in `src/` handles If-Match or ETag.
- Wiring `If-Match` is a follow-up (R7). Regenerated PATCH hooks still compile, because the header is optional.

**Source commit**
- `info.version` is `0.1.0`, which says nothing about the commit.
- Nothing in the repo records the commit today. ADR 0001 says the snapshot is "dumped offline".
- `pnpm api:types` (`openapi-typescript src/api/openapi.json -o src/api/schema.d.ts`) reads only the local file, so regeneration is deterministic. CI regenerates the types and fails on a diff.

## Recommendations
1. Copy the new document to `src/api/openapi.json` as is; don't hand-edit it (AC1, R2). Then run `pnpm api:types`.
2. Record the commit in a small sidecar such as `src/api/openapi.source.md` / `.json`: repo, full SHA, date and generation command. Mention it in `package.json` and ADR 0001 (which says the snapshot is "dumped offline with the users and RBAC flags on"; the new one is a full dump). Don't put the SHA inside `openapi.json`. Optionally add a test that checks the sidecar exists.
3. Add the four new keys to `ADMIN_PERMISSIONS`, sorted. No `ACTIONS` or `ROUTE_PERMISSIONS` entries (AC2). Check other tests that enumerate permissions.
4. Fix the users list response type to cover the two-member union, as small as possible (AC4). Run `pnpm typecheck` and fix only what it flags.
5. `If-Match` wiring, ETag/412 handling and screens for the new endpoints → follow-ups, noted in impl-log.
6. Coordinate with PAN-036: whoever merges second takes the new document and reruns `api:types`.

## Risks
- The users list type break is the most likely `tsc` failure, along with possible audit-log field changes. Neither verified.
- The registry test fails until the keys are added, so both changes must go in the same commit.
- A large snapshot diff (~17k lines) raises review cost, and a PAN-036 rebase conflicts on the JSON. Take the whole file from the newer source rather than merging by hand.
- If `main` moves before merge, the snapshot differs from `main`; the sidecar names the SHA actually used.

## Open questions
- Keep `/auth/*` and credential-authenticated paths in the snapshot? The ticket says "full copy", so yes by default.
- Sidecar in `src/api/` or ADR 0001 only? Recommend both, sidecar as source of truth.
