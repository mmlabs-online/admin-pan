Status: READY

# Plan — PAN-037: Name sort is case- and accent-insensitive; add "Members" sort to the Apps list

## Scope summary
- Ticket goal: "org-admin-api now sorts organizations and apps by name case- and accent-insensitively (Vietnamese-friendly), and apps can be sorted by `member_count`. Make the UI rely on that order and offer the new sort."
- Owner note (2026-11-29): "sort by name is now case- and accent-insensitive."
- `docs/spec-v1.md` §5.3: "List (paginated), create, detail, edit, suspend/reactivate, delete with confirmation." §5.4: "Apps registry (join policy, org mode, origins, default role), …". Neither section mentions sort or columns. The ticket's "list filters and sort, PAN-029" pointer is really to ADR 0005, not to spec text (see Assumptions A1).
- `docs/adr/0005-server-side-tables.md`, Amendment (PAN-029): "When the API offers `sort`, tables use `manualSorting` with a three-state header cycle (ascending, descending, back to the default). The default sort is omitted from the URL and from the request, and `aria-sort` is set on the `<th>` of sortable columns. Only columns the API can sort by are sortable."
- API contract (`src/api/openapi.json` line 6724, `src/api/schema.d.ts` line 4351-4352, already in the snapshot since PAN-041): apps `sort` is "One of key, -key, name, -name, created_at, -created_at, member_count, -member_count ('-' = descending); id ascending breaks ties. name is case-insensitive and locale-aware (ICU root collation)." `AppRead.member_count: number` (schema.d.ts line 1736).
- `work/decisions.md`: nothing about sort or member counts.

**Is a visible Members column in scope?** Yes. I decided it is covered and did not block on it:
1. AC2 is in the owner's own ticket: "The Apps list offers sort by Members (`member_count` / `-member_count`) in its sort control". In this UI the only sort control is the column-header `SortButton`, and ADR 0005 says sortable columns are exactly the ones the API can sort by. A Members sort therefore needs a Members column header.
2. The column is not new UI. The PAN-005 mock had a Members column. PAN-015 removed it only because the API had no data (PAN-015 ticket.md line 31 and line 47: "Do not fake member counts (R1). Either drop the Members column now … and record the follow-up"). The follow-up is still referenced in the code (`apps-columns.tsx` line 9: "No Members column yet (follow-up: `member_count` exists on AppRead)").
3. Spec §5.4 does not list the Apps table columns, so nothing conflicts with it. R11 does not apply because this is read-only data from the API.

## Acceptance criteria → verification
| # | Criterion | How the reviewer verifies it |
|---|---|---|
| 1 | Organizations and Apps lists send `sort=name` / `-name` unchanged and never re-sort names on the client. A test with mixed-case and accented names asserts the UI keeps the API order. | `organizations-table.test.tsx › keeps the API row order for mixed-case and accented names (default, name, -name)` and `apps-table.test.tsx › keeps the API row order for mixed-case and accented names (default, name, -name)` pass. Each asserts the request `sort` param and that the DOM name order equals the response order. |
| 2 | The Apps list offers sort by Members (`member_count` / `-member_count`) in its sort control and URL search schema. The OpenAPI fragment for the apps `sort` parameter is refreshed (R2). | `apps-table.test.tsx › Members header cycles member_count -> -member_count -> default …` and `› URL round-trip with sort=-member_count` pass. `app-schema.test.ts › parses member_count and -member_count` passes. `_sortsMatch` in `app-schema.ts` compares against the full `AppSort` with no `Exclude`, so `pnpm typecheck` proves the enum matches the API. The check `pnpm api:types && git diff --exit-code src/api/schema.d.ts` stays clean. |
| 3 | Existing sort values and defaults are unchanged. | The existing PAN-029 tests still pass with unchanged expectations: apps default `key` omitted from URL and request, orgs default `-created_at`, the `-name` round-trips, and `app-schema.test.ts` / `schema.test.ts` defaults. `ORG_SORTS`, `ORG_DEFAULT_SORT` and `APP_DEFAULT_SORT` are not in the diff. |
| 4 | Tests for the new sort option (request param sent, URL round-trip). | The tests named in rows 1 and 2, plus the updated `sort headers …` test that lists Members as a sortable header with `aria-sort="none"`. |

## Ming verification after merge
- On production, sort Organizations and Apps by Name and check that names starting with accented or lower-case letters (Vietnamese names) sort together with their base letter. This depends on org-admin-api merge gate M-10 (ICU collation `und-x-icu` on the prod DB). Without it, every name sort answers 500, and the list shows its "Couldn't load …" alert with Retry.
- On production, the Members column shows real counts, and Members sort orders them.

## Files to create / modify
| File | Change | Required because | High path? |
|---|---|---|---|
| `src/features/apps/data/app-schema.ts` (lines 146-165) | Add `'member_count'` and `'-member_count'` to `APP_SORTS`. Change `_sortsMatch` to `Same<AppSort, (typeof APP_SORTS)[number]>` (drop the `Exclude`). Remove the "(follow-up)" comment at line 160. | AC2: the URL schema `z.enum(APP_SORTS)` drops `member_count` today. | No |
| `src/features/apps/components/apps-columns.tsx` (lines 9-10, and a new column between `origins` (line 41-46) and `created_at` (line 47)) | Add the Members column: `accessorKey: 'member_count'`, header `<SortButton column={column} title='Members' />`, cell `formatNumber(row.original.member_count)` from `@/lib/format`. Update the top comment to "Only the columns the API can sort by (key, name, created_at, member_count) have a sort button." | AC2: the sort control is the column header (ADR 0005). Putting it after Origins keeps the existing `cell.nth(5)` (Origins) assertion valid. | No |
| `src/features/apps/components/apps-table.test.tsx` | Replace the `no Members column` test (lines 188-200). Add Members to the sort-header test (lines 317-353). Add the new tests listed below. | AC1, AC2, AC4 | No |
| `src/features/apps/data/app-schema.test.ts` (line 140-153) | In the bogus-values test, change `sort: 'member_count'` to a still-invalid value (`'members'`) and update the test title. Add a parse test for both new values. | AC2, AC4. The old test would fail once `member_count` is valid. | No |
| `src/features/organizations/components/organizations-table.test.tsx` | Add one test for the name-order case. | AC1 | No |

No production change in `src/features/organizations/`, `src/lib/list-sort.ts`, `src/features/apps/api/queries.ts`, `src/api/*`, `docs/`.

## Data model / migration
None.

## API contract
| Method | Path | Request | Response | Codes | Permission |
|---|---|---|---|---|---|
| GET | `/api/v1/apps` | existing params; `sort` may now be `member_count` / `-member_count` (already in snapshot) | `Page<AppRead>` (has `member_count`) | 200, 403, 422 | `admin:apps:read` (unchanged) |

No endpoint change; `GET /api/v1/organizations` unchanged.

## Tests to write
| Test (file › name) | Covers |
|---|---|
| `apps-table.test.tsx › keeps the API row order for mixed-case and accented names (default, name, -name)` | AC1 (apps). The fake returns names that depend on the `sort` param, built in-test by spreading `APPS` with new `id`/`key`/`name` so `test-data.ts` is untouched. Default request (no `sort`): a shuffled order, `['Zoë', 'alpha', 'Cường', 'Ánh Dương', 'bảo an']`. `sort=name`: the ICU order `['alpha', 'Ánh Dương', 'bảo an', 'Cường', 'Zoë']`, which a code-point sort would reorder. `sort=-name`: its reverse. After each step, assert the request `sort` param (null, `name`, `-name`) and that the Name cells of the body rows (cell index 1), in DOM order, equal the response order. |
| `organizations-table.test.tsx › keeps the API row order for mixed-case and accented names (default, name, -name)` | AC1 (orgs). Same as the apps test, using `listCalls`/`param`, rows built by spreading `ORGS`, Name at cell index 0, and the default (`-created_at`) step first. |
| `apps-table.test.tsx › Members column shows member_count (formatted) with a sort button` | AC2. In-test data has `member_count` values such as `1234` and `0`. Asserts the `columnheader` named `Members`, the cell text `1,234`, and the `button` named `Members`. This replaces `no Members column`, and keeps its `Origins` header assertion. |
| `apps-table.test.tsx › Members header cycles member_count -> -member_count -> default (aria-sort follows; Key ascending again)` | AC2, AC3, AC4. Click 1: request `sort=member_count`, `aria-sort="ascending"`, URL holds `"sort":"member_count"`. Click 2: `-member_count`, `descending`. Click 3: `sort` param null, URL without `"sort"`, Key `aria-sort="ascending"`. |
| `apps-table.test.tsx › URL round-trip with sort=-member_count` | AC4. Render with `search: { sort: '-member_count' }`. The first list request has `sort=-member_count`, and the Members `th` has `aria-sort="descending"`. |
| `apps-table.test.tsx › sort headers: …` (existing, lines 317-353, updated) | AC3. Add `await expect.element(th('Members')).toHaveAttribute('aria-sort', 'none')`. The non-sortable loop stays `['Status', 'Join policy', 'Org mode', 'Origins']`, and the rest of the test is unchanged. |
| `app-schema.test.ts › parses member_count and -member_count` | AC2. `appsSearchSchema.parse({ sort: 'member_count' }).sort === 'member_count'`, and the same for `-member_count`. |
| `app-schema.test.ts › bogus status/join_policy/org_mode/sort -> undefined; …` (existing, updated) | AC3. Use the bogus sort value `'members'`. The `key` default case and the `-key` case stay as they are. |

## Approach
1. Change `app-schema.ts` (APP_SORTS and an exact `_sortsMatch`). `pnpm typecheck` proves the list equals the OpenAPI enum (R2: types come from the generated schema, not hand-written). Do not regenerate `schema.d.ts`, because it already contains both values. The "API types in sync" check confirms it.
2. Add the Members column to `apps-columns.tsx`. It is not marked `enableSorting: false`, so `getCanSort()` is true and `apps-table.tsx` (line 178-182) sets `aria-sort` on its `<th>` without any change (R10). The table's `sortDescFirst: false` (line 91) makes the first click ascending. `toSortingState`/`nextApiSort` map the column id `member_count` straight to the API value. The default stays `key`.
3. Do not touch `queries.ts`. It already passes `sort` through and drops the default (line 127).
4. Write and update the tests listed above. They use the injected fake `fetch` (`fakeApi`, `json`; ADR 0005) and never MSW or a real server, and they query by role.
5. Run all checks from `loop.config.md`: format, typecheck, lint, api:types diff, test, build. Skip e2e, because no routing or auth change is made and `e2e/support/fake-api.ts` already serves `member_count`. The existing e2e axe scan of the apps list still covers the new column.

Rules: R1 (the counts come from `AppRead.member_count`, nothing is faked), R2 (types from the schema), R7 (no other changes), R8 (checks plus tests for the main states), R10 (the sortable header has a button name and `aria-sort`). R4, R9 and R11 do not apply because this is a read-only list with an unchanged permission.

## Specialist input used
From `consult-frontend-developer.md`:
- Adopted recommendation 1: APP_SORTS plus an exact `_sortsMatch`.
- Adopted recommendation 2: Members column with `accessorKey: 'member_count'` and the default `sortDescFirst`. Placed after Origins so the `cell.nth(5)` assertion is kept.
- Recommendation 2, right-aligned numeric style: rejected. No other `*-columns.tsx` right-aligns numbers (Origins is plain), and a right-aligned `SortButton` header would be a new pattern. The cell uses `formatNumber` for thousands separators.
- Adopted recommendations 3 and 4: the order tests, the cycle and round-trip tests, and the fix for the `app-schema.test.ts` bogus value. Added a shuffled default-order step so that a client sort of any kind, including `localeCompare`, would fail the test.
- Optional extra `queries.test.tsx` case: rejected. The table tests already assert the request param, and R7 keeps the diff small.
- Adopted recommendation 5: no change to the orgs enum.
- Recommendation 6 (spec doc): §5.3/§5.4 do not list sortable columns, so no doc change.
- Risk about the "others not sortable" loop: covered by the explicit `th('Members')` assertion.
- Risk about the 500 when M-10 is missing: the existing `error shows an alert and Retry refetches` tests (apps line 109, orgs line 87) already use a 500, so no new code is needed. Recorded under Ming verification.
- Open question about a visible-by-default column: answered here as yes (the table has no column-visibility toggle). See the Scope summary.

## Assumptions
- A1. The ticket points at "spec §5.3, §5.4 (list filters and sort, PAN-029)", but those sections contain no sort text. The real scope source for sort behaviour is the ADR 0005 PAN-029 amendment. This is not a conflict, only a loose reference.
- A2. The Members column is a restoration of PAN-005/PAN-015 scope that AC2 requires, not new scope (reasoning in the Scope summary). The PR description should say "restores the Members column dropped in PAN-015 (R1), now backed by `member_count`" so Ming sees it.
- A3. The header label is "Members", as in the ticket title and the PAN-005 mock. The label language follows ADR 0008, and the other headers are English.
- A4. The snapshot is trusted as the current contract: it was regenerated by PAN-041 and already carries ADM-026's wording. I did not diff it against the live `/openapi.json`. If the "API types in sync" check is clean, that is enough.
- A5. Hotspots: no other ticket is `IN_PROGRESS`, `REVIEW` or `DONE` (backlog checked on 2026-12-03). `PAN-040` (BACKLOG) touches the users feature, not these files.

## Blocking questions
None.

## Split proposal
None. The diff is about 20 lines of production code and about 150 lines of tests.
