## Findings
- The UI already sends `name`/`-name` to the API and never sorts rows on the client. Both tables pass `sort` through `queries.ts` and `nextApiSort`/`toSortingState` in `src/lib/list-sort.ts`. The default sort is dropped from the URL and the request. The table comments cite ADR 0005. For names, only the test is missing.
- The OpenAPI snapshot is already refreshed for apps. In `src/api/openapi.json` (about line 6724) and `src/api/schema.d.ts` (line 4352), the apps `sort` enum already includes `member_count`/`-member_count` and the ICU wording. The orgs `sort` description (openapi.json line 18857) already mentions case-insensitive ICU. I did not diff against the live `/openapi.json`. Check that the generated snapshot matches it, and only regenerate if it differs.
- `src/features/apps/data/app-schema.ts` (lines 146-165) is where the work starts:
  - `APP_SORTS` lacks the two member_count values.
  - The `_sortsMatch` type guard does `Exclude<AppSort, 'member_count' | '-member_count'>`.
  - The comment says "follow-up".
  - `appsSearchSchema` uses `z.enum(APP_SORTS).catch(undefined)`, so `member_count` is silently dropped today.
- The "sort control" in this UI is a column-header `SortButton`, and only columns with a sort button can sort. `apps-columns.tsx` has no Members column. The comment at line 9 says it is a follow-up, although `AppRead.member_count` exists in `schema.d.ts` (lines 1736 and 1803). `apps-table.tsx` sets `aria-sort` per sortable column.
- `apps-table.test.tsx` lines 317-349 hold the PAN-029 sort tests. The pattern is: default `aria-sort`, click cycles, `param(last(seen), 'sort')` asserts the request, and a URL round-trip at lines 363-375 uses `-name`. Line 328 loops over "others not sortable", which probably lists the non-sortable header names. A new Members header must be handled there.
- `app-schema.test.ts` line 146 uses `sort: 'member_count'` as a bogus value that must become `undefined`. This test will break and needs updating.
- `test-data.ts` has `member_count: 0` for all four apps.

## Recommendations
1. AC2: in `app-schema.ts`, add `'member_count'` and `'-member_count'` to `APP_SORTS`. Drop the `Exclude` in `_sortsMatch` so the type check is exact against the OpenAPI enum, and remove the follow-up comment.
2. AC2: add a Members column to `apps-columns.tsx`.
   - Use `accessorKey: 'member_count'` and `<SortButton title='Members' />`.
   - Keep the default `sortDescFirst: false`, so the first click sorts ascending (`member_count`).
   - The cell is a plain number. Consider a numeric right-aligned style as other numeric columns do.
   - Update the comment at line 9 and fix the column-id/sort-id match. TanStack column id `member_count` maps straight to the API value.
3. AC1: add a test to each list (apps and organizations) with mixed-case and accented names.
   - The mock API returns them in a deliberately non-lexicographic order, for example `Zoë, álpha, Beta, alpha`.
   - Assert the DOM row order equals the response order, and that the request carries `sort=name`/`-name`.
   - Reuse the network mocks and the `seen`/`param` helpers from the existing tests.
4. AC3 and AC4:
   - Add Members cycle tests: `member_count`, then `-member_count`, then default (param null), with `aria-sort`.
   - Add a URL round-trip test with `sort: '-member_count'`, like the `-name` case at lines 363-375.
   - Fix the bogus-value test at `app-schema.test.ts` line 146 (use another bogus string) and add a parse test for both new values.
   - Leave the `queries.test.tsx` expectations unchanged. Optionally add a case that the request carries `sort=member_count`.
5. Do not touch the organizations sort enum: `ORG_SORTS` already matches the API. Only add the name-order test.
6. Update the doc references in `docs/spec-v1.md` §5.3/§5.4 only if they list sortable columns (I did not check).

## Risks
- The snapshot may differ from the live OpenAPI. Check it before declaring AC2 done.
- A Members column adds a table column. On narrow viewports, check there is no layout or a11y regression (R10), such as header label and `aria-sort`.
- If the "others not sortable" test loop at line 328 hard-codes names, it will not fail on its own for the new column. Make sure Members is covered.
- The ICU collation on prod (M-10) is an API deploy matter. If it is missing, name sorts return 500. The UI must already show API errors per R9/R4, so no new code is needed. Optionally confirm the existing error state test covers a 500 on the list.

## Open questions
- Should the Members column be visible by default? It adds a sort control, so I recommend yes. Confirm with the owner.
- Should `-member_count` ties show any hint? The API breaks ties by id, so no UI change is needed.
