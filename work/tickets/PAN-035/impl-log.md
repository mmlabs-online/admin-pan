## Attempt 1 — 2026-11-29

### Files touched
| File | Required because |
|---|---|
| `src/api/openapi.json` | +462 / -0: `paths['/api/v1/users/search'].post` and schemas `Page_UserWithAccessRead_`, `UserWithAccessRead`, `AppAccess`, `AccessRole` (R2, AC4) |
| `src/api/schema.d.ts` | `pnpm api:types` output, +228 / -0 |
| `src/lib/permissions/registry.ts` | `users.search` action (`admin:users:read`, `POST /api/v1/users/search`) |
| `src/features/users/components/role-assign-dialog.tsx` | `useActionPermission('users.search')` |
| `src/features/users/api/queries.ts` | `PICKER_EMAIL_MAX_LENGTH`, picker key with `email_match`, `userPickerQueryOptions` uses `api.POST('/api/v1/users/search')` |
| `src/features/users/components/assign-pickers.tsx` | `PickList` props `emptyText`, `hint`, `errorText`; `UserPicker` hint, maxLength 254, empty copy, fixed 422 copy |
| `src/features/users/components/assignment-test-data.ts` | POST search branch in the fixture; `writes()` excludes the search |
| `src/features/users/api/queries.test.tsx` | POST test, key + clearOnAuthChange test, drift test |
| `src/features/users/components/role-assign-dialog.test.tsx` | exact-match tests, no-account/403, org "More than 10", 422, 500+Retry, URL guard, a11y description |
| `src/features/roles/components/role-holders-sheet.test.tsx` | search the full email |

### OpenAPI snapshot (R2)
- org-admin-api commit `1b0f03e` (`git rev-parse --short HEAD` verified; clone not modified).
- Generated: `UV_PROJECT_ENVIRONMENT=<scratchpad>/oaa-venv DATABASE_URL=postgresql+asyncpg://x:x@localhost/x uv run python -m app.cli openapi --output <scratchpad>/openapi-1b0f03e.json`.
- Fragment copied by script (`<scratchpad>/frag35.mjs`): only the POST path plus the 4 missing schemas. Existing schemas compared deep-equal; `ErrorBody` differs by `description` text only (the generated one lists more codes), snapshot kept, as in PAN-018.
- JSON.stringify turned 4 existing `0.0` / `9007199254740991.0` literals into integers; restored them by diff so the change is insertions only.
- `pnpm api:types`; `git diff --numstat src/api/`: `462 0 openapi.json`, `228 0 schema.d.ts`.

### Tests added / changed
- queries.test.tsx › POST /users/search body, no query string, no `@`/`%40` in the URL; usersKeys.picker + clearOnAuthChange; drift (maxLength 254, enum).
- role-assign-dialog.test.tsx › search fires on Search/Enter only (exact match, not auto-selected, body asserted); late response; no-account + 403; org picker "More than 10"; 422 fixed copy (two shapes); non-422 error + Retry; email only in the body (every URL checked); accessible description incl. hint.
- role-holders-sheet.test.tsx › searches `ada@example.com`.

### Checks (actual output summary)
- pnpm typecheck: pass
- pnpm lint: pass (no output)
- pnpm format:check: All matched files use Prettier code style
- pnpm test: Test Files 124 passed (124), Tests 1076 passed (1076)
- pnpm build: built in 2.44s
- pnpm e2e: 30 passed

### Out-of-plan files
None.

### Follow-ups (noticed, not done)
- admin-pan: Users list search (`GET /users?email=`) still puts the email in the URL; move to `POST /users/search` with `email_match: 'contains'`.
- admin-pan: `e2e/pages.e2e.ts` role-assignments test (line 446) still names `/users?email=` in its title and may use the GET mock; passes, not touched (not in plan).
- org-admin-api: `Cache-Control: no-store` on `POST /users/search`.
- org-admin-api: publish the 422 `details[].reason` values as an enum in the OpenAPI.

### Scope self-check
- Could the diff be smaller? No (about +105 / -33 outside tests and generated files).
- Diff size: see `git diff --numstat` (462+228 generated lines; ~300 source/test lines).
