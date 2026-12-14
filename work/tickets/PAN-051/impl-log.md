# Implementation log — PAN-051

## Attempt 1 — 2026-12-14

### OpenAPI refresh (Approach 0)
- org-admin-api clone at `0f4e41d`; `app/modules/rbac/models.py:141` has `admin_url` (PR #127 in).
- Command: `UV_PROJECT_ENVIRONMENT=<scratchpad>/oaa-venv DATABASE_URL=postgresql+asyncpg://x:x@localhost/x uv run python -m app.cli openapi --output <scratchpad>/openapi-0f4e41d.json` (clone not edited).
- Full diff against `src/api/openapi.json` has unrelated changes (CredentialIntrospection, `/app-credentials/introspect`, AuditAction / AppCredentialScope enums, 412 ETag headers). So a fragment replace was used (as PAN-034): `AppCreate`, `AppRead`, `AppUpdate`, `POST /apps`, `PATCH /apps/{key}`. All `$ref` targets exist and are deep-equal.
- `pnpm api:types`; diff stat: `openapi.json` +40/-4, `schema.d.ts` +19/-4 (only `admin_url` and the new 409/422 texts). A second run gives no diff. `AppRead.admin_url` is generated optional (`admin_url?: string | null`), read with `?? ''` via `adminUrlFormValue`.

### Files touched
| File | Required because |
|---|---|
| `src/api/openapi.json` | Snapshot refresh (fragments), R2, AC 6 |
| `src/api/schema.d.ts` | Output of `pnpm api:types` |
| `src/lib/safe-external-href.ts` | `safeAdminPanelHref` (Q17 b, R6) |
| `src/lib/safe-external-href.test.ts` | Tests for it |
| `src/features/apps/data/app-schema.ts` | `ADMIN_URL_MAX`, `admin_url` in `appFormSchema` |
| `src/features/apps/data/app-schema.test.ts` | admin_url schema tests; form helper gets `admin_url: ''` |
| `src/features/apps/data/data.ts` | `adminUrlFormValue`, `admin_url` in `appUpdateDiff` |
| `src/features/apps/data/data.test.ts` | Diff tests, openapi guard; `formOf` gets `admin_url` |
| `src/features/apps/data/errors.ts` | `admin_url` field, five 422 reasons, 409 `origins/admin_url_origin_in_use` |
| `src/features/apps/data/errors.test.ts` | New mapping tests |
| `src/features/apps/components/admin-panel-link.tsx` (new) | Shared link for row and sheet |
| `src/features/apps/components/apps-row-actions.tsx` | Row action under `Can apps.view` |
| `src/features/apps/components/app-detail-sheet.tsx` | "Admin panel" row (link + host + disabled note / No admin panel / plain text) |
| `src/features/apps/components/app-form-dialog.tsx` | "Admin panel URL" input, create body, default value |
| `src/features/apps/components/test-data.ts` | Fixtures: calechip and stoktok get an `admin_url`, admin app `null` |
| `src/features/apps/components/apps-table.test.tsx`, `app-detail-sheet.test.tsx`, `app-form-dialog.test.tsx` | Component tests |

### Tests added / changed
- `safe-external-href.test.ts › safeAdminPanelHref` (accept/reject tables)
- `app-schema.test.ts › admin_url` (empty, 2048, 2049, trimmed)
- `data.test.ts › appUpdateDiff admin_url` (5 cases), `› openapi snapshot has admin_url`
- `errors.test.ts › appFormError admin_url` (5 reasons, 409, 403)
- `apps-table.test.tsx › AppsTable admin panel row action` (4)
- `app-detail-sheet.test.tsx › admin panel row` (5). Changed the existing Overview test: links are now 2 (Manage roles + admin panel) because the stoktok fixture has an `admin_url`.
- `app-form-dialog.test.tsx › App form: admin_url` (create with/without, edit set/clear/unchanged, 422 x5, 409, 403, hidden without write, shown with register, hidden for admin app)

### Checks (actual output summary)
- format:check: "All matched files use Prettier code style!"
- typecheck: `tsc -b` clean; lint: `eslint .` clean
- api types in sync: `pnpm api:types` run twice, identical output (the `git diff --exit-code` form is only clean after commit, as the file is uncommitted now)
- test: full run `1475 passed, 1 failed` (148 files); the one failure was `app-permissions-tab.test.tsx` "130 app permissions" (15 s timeout, unrelated, load-sensitive); the file re-run alone: `11 passed`. The new and changed tests all pass.
- build: `pnpm build` exit 0, "built in 911ms"

### Out-of-plan files
None.

### Follow-ups (noticed, not done)
- `src/api/openapi.json` is still behind org-admin-api main in unrelated places (CredentialIntrospection, `/app-credentials/introspect`, enum values, 412 ETag headers); refresh in its own ticket.
- `app-permissions-tab.test.tsx` "130 app permissions" can time out under full-suite load.
- The form uses `type='url'`; the form has `noValidate` so the browser does not block `http://` values (the API answers 422).

### Scope self-check
- Could the diff be smaller? No; every file is in the plan.
- Diff size: about +626 / -11 lines across 17 modified files plus 1 new (tests are most of it).
