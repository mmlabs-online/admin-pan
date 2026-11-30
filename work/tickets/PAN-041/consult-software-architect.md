# PAN-041 consult: software-architect (read-only)

## Findings
1. **The current snapshot is a patchwork, and its recorded source is wrong.** `src/api/openapi.json` started as a full dump (PAN-009, 4c01328). After that, PAN-018, PAN-034 and PAN-034b each spliced in fragments from different API commits with scratchpad Python scripts. PAN-018's impl-log records an `ErrorBody` description newer than its source commit. `README.md:54` says "c7b86dd … generated with `python -m app.cli openapi`", but that matches neither the file nor the command at `README.md:48-50` (inline python and the old `ADMIN_*_API_ENABLED` flags). `docs/spec-v1.md:69` gives yet another date (2026-11-25). Nothing records which commit the file actually reflects.
2. **The API now has a canonical, reproducible generator:** `python -m app.cli openapi --output <path>` (`org-admin-api/app/cli.py:996-1021`), wrapped by `make openapi OUT=…`. It uses `Settings.model_construct(app_env="local")`, so `.env` and environment variables don't affect output, and the feature flags are gone. `render_openapi` writes sorted keys, 2-space indent, `ensure_ascii=False`, trailing newline (`app/core/openapi.py:73-75`). The scratchpad file `openapi-419735f.json` has that layout and contains every AC3 path: users `include`/`app`/`role_id`, users/search, assignment-batches, staff invitation revoke, audit-logs export and single entry, `If-Match`, bug-reports, releases, usage, deployer-credentials.
3. **What already enforces things here:**
   - CI runs `pnpm api:types && git diff --exit-code src/api/schema.d.ts` (`.github/workflows/ci.yml:29`). That only proves `schema.d.ts` matches `openapi.json`; nothing checks `openapi.json` against the API.
   - Both files are in `.prettierignore` and the ESLint ignores, so they stay byte-identical to generator output.
   - The registry is hand-written (`src/lib/permissions/registry.ts`). `registry.test.ts:25-31` asserts `ADMIN_PERMISSIONS` equals the set of `x-permission` values in the snapshot, so the refresh fails it until `admin:bug-reports:read|write` and `admin:usage:read|write` are added. That set-equality test already covers AC2; no route or action entry is needed. No `Record<AdminPermission, …>` exists, so adding keys breaks nothing else.
   - The API now also emits `x-requires-super-when`; the registry and its test ignore it (harmless).
4. **Expected type drift once `schema.d.ts` is regenerated:**
   - **`RoleDefinitionRead`** now requires `is_org_owner`, `is_super_admin` and `assignment_count`. Fixtures typed as `RoleDefinitionRead` (roles `test-data.ts`, role mocks) will fail typecheck. Overlaps PAN-036 AC1.
   - **Exhaustive enum maps:** `src/features/audit-log/data/data.ts:25` (`Record<AuditAction, Tone>`), `:91` (`Record<AuditTarget, string>`), `:105` (`ActorKind`) and `src/features/apps/data/data.ts:29` (`AppStatus`). New audit actions/targets (bug reports, usage, releases, deployer credentials) break typecheck there.
   - **`If-Match`** is `required: false` everywhere, so existing PATCH/DELETE calls still compile.
   - **`UserRead`** unchanged in shape; `include` is optional.
   - **Existing drift tests** (`app-schema.test.ts`, `data.test.ts`, `entitlement-schema.test.ts`, `members.test.ts`, `schema.test.ts`, `role-schema.test.ts`) read the snapshot through `?raw` and will flag changed patterns, limits or enums.

## Recommendations
- **R-1 (AC1, R2): replace the file whole, no fragment splicing.** From the org-admin-api checkout: `uv run --frozen python -m app.cli openapi --output <admin-pan>/src/api/openapi.json`, then `pnpm api:types`. Never hand-edit either file. This retires the scratchpad-script method of PAN-018/034/034b.
- **R-2 (AC1): record provenance without touching the JSON.**
  - Rewrite `README.md:45-54`: the `make openapi OUT=…` / `python -m app.cli openapi` command with no flags, plus "Snapshot: org-admin-api main `<full sha>` (YYYY-MM-DD)".
  - Same sha in `impl-log.md`.
  - Optionally update the date at `docs/spec-v1.md:69` to point at that line.
  - Reviewer verifies by regenerating at the recorded sha and comparing bytes, as PAN-009's review did.
  - No `api:snapshot` script or cross-repo CI check in this ticket (follow-up at most, R7).
  - Confirm 419735f descends from f292148.
- **R-3 (AC2):** add the four keys to `ADMIN_PERMISSIONS` only; no `ROUTE_PERMISSIONS`/`ACTIONS` entries (R7, R11). Existing set-equality + pattern tests count as drift coverage; optionally add one explicit assertion naming the four keys.
- **R-4 (AC4): fix only what fails typecheck or tests.**
  - `RoleDefinitionRead` fixtures/mocks: add `is_org_owner: false`, `is_super_admin: false`, `assignment_count: 0` (or realistic values). No UI changes (badges, counts, 409 reasons are PAN-036).
  - Audit enum maps: add new members with a neutral tone and a plain label from the enum name. Display polish → follow-up.
  - Any other compile break: smallest edit that keeps the screen working, listed in `impl-log.md`.
  - Anything changing behaviour → follow-ups.
- **R-5 (R7, reviewability):** summarise the snapshot diff structurally in the PR (paths added, schemas added, required fields changed). The large generated diff is expected; hand-written edits stay small.
- **R-6 (PAN-036):** whichever merges second rebases. If PAN-041 lands first, PAN-036 AC1 ("fragments refreshed") is already met and its plan should drop the fragment step; fixture fields added here are reused.

## Risks
- **Hidden behaviour drift:** a changed description, pattern or limit can make a mock-era form accept/reject differently. `?raw` drift tests catch the encoded ones. Mitigation: the planner diffs `components.schemas` for every schema a feature imports before IMPLEMENT.
- **Snapshot vs deployed:** snapshot reflects `main`, not production; bug-reports/usage/releases may not be deployed. Low risk while no screen calls them.
- **Unicode churn:** `ensure_ascii=False` changes escaped characters across the file; cosmetic, larger diff.
- **Conflict with PAN-036:** same two generated files, total rebase conflict. Resolve by regenerating, never by merging hunks.

## Open questions
1. Pin 419735f or a later `main` at implementation time? Recommendation: pin whatever the generated file came from and record the full sha.
2. README provenance line as the single source, with `spec-v1.md:69` linking to it? Small doc touch; planner/owner decides.
3. Follow-up ticket for a scripted `api:snapshot` (sibling checkout) or a reviewer checklist item to prevent fragment splicing?
