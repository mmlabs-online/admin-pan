# Review — PAN-041

## Attempt 1 — 2026-11-30
Verdict: PASS

### Checks (run by reviewer)
- pnpm typecheck: pass (`tsc -b`, includes `tsconfig.e2e.json`, so `e2e/support/fake-api.ts` is typechecked)
- pnpm lint: pass
- pnpm format:check: pass ("All matched files use Prettier code style!")
- pnpm test (`PLAYWRIGHT_CHROMIUM_PATH=/opt/pw-browsers/chromium`): Test Files 125 passed (125), Tests 1081 passed (1081). This matches impl-log.
- pnpm build: built OK
- pnpm e2e: not in the plan, so not run. The fake-api fixture edits pass typecheck.
- Snapshot provenance: org-admin-api checkout `git rev-parse HEAD` = `419735fb069ef33c9733f788eb87351c6a09ac65`, which descends from f292148 (`merge-base --is-ancestor` ok). `uv run --frozen python -m app.cli openapi --output <scratch>/review-o.json` and then `cmp` against `src/api/openapi.json` showed the files are IDENTICAL.
- `pnpm api:types` followed by `git diff --exit-code src/api/schema.d.ts`: clean.

### Acceptance criteria
- [x] Full `openapi.json` copy at a recorded commit, with `schema.d.ts` generated from it. Evidence: the byte-identical `cmp` above and the clean regeneration of `schema.d.ts`. The SHA is recorded in README.md:52 and impl-log. ADR 0001 line 10 was updated.
- [x] Registry and drift tests cover the new keys, and no route or screen was added. Evidence: `src/lib/permissions/registry.ts` has 4 new keys. `registry.test.ts › includes the bug-reports and usage keys from the snapshot` passes, and so does the existing set-equality test. The x-permission set in the snapshot (computed by the reviewer) is exactly the registry plus `admin:*`. `git diff origin/main...HEAD -- src/routes src/routeTree.gen.ts src/features/*/index.tsx` is empty.
- [x] AC3 paths, params and headers are present. Evidence: `src/api/openapi-snapshot.test.ts` has 3 tests (14 paths; `include`/`app`/`role_id` on GET /users and the search body; optional If-Match on 5 writes), all passing.
- [x] Drift fixed minimally, larger items listed as follow-ups. Evidence: the audit enums in `audit-log/data/schema.ts` exactly equal the API's `AuditAction` (75) and `AuditTarget` (16) enums in order (checked by the reviewer with a script). The tones in `data.ts` match the plan table. `data.test.ts` gained a new test that passes. Fixture defaults were added in `roles/components/test-data.ts`. The out-of-plan files are justified in impl-log under "Out-of-plan files", and the plan allows them in its "any other file typecheck flags" row:
  - `apps/data/app-schema.ts:160`: compile guard only, `APP_SORTS` unchanged
  - `users/components/assignment-test-data.ts`: fixture
  - `e2e/support/fake-api.ts`: fixture

  Follow-ups are recorded in impl-log.
- [x] All checks and existing tests pass. See Checks. No existing test was edited.

### Issues
None.

### Rules R1–R11
No violations found. No HTTP call, route, screen or permission gating was added or changed (R1, R2, R4, R11). Types come only from regeneration (R2). Behaviour changes are deferred to follow-ups (R7).

### Security / a11y blockers
None. No appsec or a11y review was triggered: the areas are `api` and `architecture`, and the diff touches no auth code, client code, config, deps, nginx or CI.

### Nits (do not block)
- `src/features/apps/data/app-schema.ts:160`: the `Exclude<…>` guard now silently tolerates the API's `member_count` sort. That is acceptable for now. Remove the `Exclude` when the apps list offers that sort (this is in follow-ups).

### Follow-ups (out of scope)
- These are already listed in impl-log and need no new action here: If-Match/412 handling (PAN-044), `PATCH /users/{id}` `x-requires-super: conditional`, the screens for bug reports, releases, usage, deployer credentials, audit export and single entry, and assignment batches, the `member_count` sort, the obsolete flags on README line 38, the spec §5.2 "API needs" table, ADR 0001 line 12 (`ErrorEnvelope` is now in OpenAPI), and an `api:snapshot` script.
- `pnpm e2e` has not been run against the updated fake-api fixtures. Run it in PAN-023 / the next e2e-touching ticket.
