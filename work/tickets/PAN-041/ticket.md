# PAN-041: Refresh the full OpenAPI snapshot and permission registry

| Field | Value |
|---|---|
| State | MERGED |
| Priority | P1 |
| Areas | api, architecture |
| Attempts | 1 |
| Created | 2026-11-30 |
| PR | https://github.com/mmlabs-online/admin-pan/pull/41 |

## Goal
Regenerate `src/api/openapi.json` and `schema.d.ts` from current org-admin-api `main` so later tickets use generated types instead of hand-merged fragments.

## Spec reference
`docs/spec-v1.md` §5 (the endpoints each feature uses) and §7; rule R2.

## Depends on
PAN-009 (DONE); org-admin-api `main` f292148 or later. Coordinate with PAN-036 (it refreshes some fragments): whichever merges second rebases.

## Acceptance criteria
- [ ] `src/api/openapi.json` is a full copy of org-admin-api `/openapi.json` at a recorded commit, and `schema.d.ts` is generated from it (R2).
- [ ] The permission registry and its drift tests cover the new keys (`admin:bug-reports:*`, `admin:usage:*`); no new route or screen is added.
- [ ] Paths now present: users `include`/`app`/`role_id` and the user search body, assignment batches, staff invitation revoke, audit export and single entry, `If-Match` headers, bug reports, releases, usage, deployer credentials.
- [ ] Drift exposed in existing screens is fixed only as far as needed to keep them working; anything larger goes to follow-ups (R7).
- [ ] All checks and existing tests pass (R8).

## Notes / answers from owner
- 2026-11-30 (owner): added to the backlog (feature review of 2026-11-30; proposed priority accepted).
- Collected from the follow-ups of PAN-018, PAN-034 and PAN-034b.
