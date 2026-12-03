Status: READY

# Plan — PAN-049: Organization picker in the Assign role dialog becomes a searchable select with a pre-selected organization

## Scope summary
- `docs/spec-v1.md` §5.2.2 item 3 (line 59): "Dialog reuses the single-user assign form (PAN-015c): app → role → scope (app-wide or one org, by the app's org mode) → optional expiry."
- `docs/spec-v1.md` line 86: "role assignments per user (app scope or one org)".
- Ticket scope: "The 'Find an organization' text field + Search button (`OrgPicker` / `PickList` …) becomes a searchable select (combobox …) used when Scope = 'One organization'. On open it lists organizations from `GET /api/v1/organizations` (`sort=name`, `limit` ≤ 100); typing filters through the API `q` parameter (debounced), not by loading every organization. One organization is pre-selected by default, so the form can be submitted without opening the select."
- Owner decision 2026-12-03 (ticket, Notes from Ming): "chose option (b): searchable select with one organization pre-selected, accepting the change to the appsec F1 explicit-selection rule for this picker." The override applies to `OrgPicker` only. `PickList` and its F1 rule stay for `UserPicker`.
- API contract (`src/api/openapi.json` L18814-18987): `GET /api/v1/organizations` has `x-permission: admin:organizations:read` and takes `q`, described as "trimmed, 1..100 chars after trimming; **empty or whitespace-only is 422 (omit the parameter instead)**". It also takes `sort` (`name` is case-insensitive and ICU-collated, with id breaking ties), `limit` (1..100), `offset` and `status` (`active|suspended`). `OrganizationRead` (L3376) has `id, slug, name, description, status`.
- `work/decisions.md` has no entry on pickers or F1. Nothing there conflicts with this plan.

## Acceptance criteria → verification
| # | Criterion | How the reviewer verifies it |
|---|---|---|
| 1 | With Scope = "One organization", the org control is a labelled select box that lists orgs without pressing Search. Typing filters via the API `q`. Loading, empty, error and 403 states are shown. | `role-assign-dialog.test.tsx`: "org combobox: lists organizations on open without a search, request has no q, sort=name, limit=50"; "typing sends one debounced request with q"; "loading shows 'Loading organizations…'"; "no match shows 'No organizations match.'"; "error shows Retry and Retry refetches"; "403 shows the inline forbidden panel, no default, App-wide still works"; "more than 50 matches shows the refine hint". There is no Search button in the dialog. |
| 2 | One org is selected by default. Its name and slug are visible. Grant role is enabled once app and role are chosen. | Tests "default: first active organization by name is pre-selected, name and slug shown on the trigger and in the summary, with the 'Selected by default' note; Grant role enabled without opening the select" and "default skips suspended organizations". The rule is Assumption A1. |
| 3 | The grant uses the org shown as selected. Changing the app or the search text never silently changes the selection. | Tests "POST body carries the default org_id"; "choosing another org sends its org_id and removes the default note"; "typing a search and closing without choosing keeps the selection"; "a late response for an old term never changes the list or the selection"; "changing the app resets Scope to App-wide (visible) and re-entering One organization shows the default note again"; "422 unknown_org clears the selection and does not re-default". |
| 4 | Keyboard and screen reader: opens and selects with the keyboard, the selection is announced, focus returns to the trigger, errors are linked (R10). | Tests "keyboard: Enter/ArrowDown opens, typing filters, ArrowDown+Enter selects, focus back on the trigger, status announces the selection"; "Escape closes only the popover, not the dialog, focus on trigger"; "Grant with no org (empty list) shows 'Choose an organization.' linked to the trigger (aria-invalid, accessible description) and focuses it". The accessibility-auditor review is triggered. |
| 5 | Tests cover: default selection, search filters (`q` sent), select another org, request body carries the chosen `org_id`, empty/error/403. | All tests above are listed in **Tests to write**. `pnpm test` is green. |

## Ming verification after merge
- On production (`admin-portal.mmlabs.online`), assign a role with Scope = One organization twice: once keeping the default org, once with a searched org (ticket test plan). Check that the granted assignment shows the expected org in the user's access.
- In the PR, confirm Assumptions A1 (default rule), A2 (no extra confirm step for non-privileged org grants) and A3 (page size 50).

## Files to create / modify
| File | Change | Required because | High path? |
|---|---|---|---|
| `src/features/users/components/assign-pickers.tsx` | Rewrite `OrgPicker` (L300-343) as a combobox built from `Popover`, `Command shouldFilter={false}`, a debounced API search, the default pre-selection, a default note, a live region and in-list states. It no longer uses `PickList`. Keep `PickList` and `UserPicker` (L24-298) unchanged, but scope the F1 comment (L59-61) to `PickList`/users and add an owner-override note on `OrgPicker`. New props: `triggerRef` (replaces `inputRef`), `selectedIsDefault`, `autoSelectDefault`, `onSelect(org, how)`. | AC1-AC4 | No |
| `src/features/users/components/role-assign-dialog.tsx` | `orgInputRef` becomes `useRef<HTMLButtonElement>` (L104). Add `orgIsDefault` state and an `orgDefaultAllowed` state. Wire the new `OrgPicker` props (L534-548). Set `orgDefaultAllowed` true on the "One organization" radio (L529). On 422 `unknown_org` (L220), clear `pickedOrg` and disallow the default. The summary scope (L180-187) shows `name (slug)` in `<bdi>`. App-wide radio (L516-520) and `resetBelowApp` (L263-270) also clear `orgIsDefault`. | AC2, AC3, wrong-org mitigations | No |
| `src/features/users/api/queries.ts` | Change `orgPickerQueryOptions(q, api)` (L215-231) to take `q: string \| undefined`. Omit `q` from the request when it is undefined (the API returns 422 for an empty `q`). The key becomes `['organizations','picker',{ q: q ?? null }]`. Add `ORG_PICKER_PAGE_SIZE = 50` next to `PICKER_PAGE_SIZE` (L35) and use it for orgs only. | AC1 (list on open), A3 | No |
| `src/features/users/api/queries.test.tsx` | Update the test at L252 (limit 50). Add a test that undefined `q` sends no `q` param, plus `sort=name`. | R8 | No |
| `src/features/users/components/assignment-test-data.ts` | Make the fake `/api/v1/organizations` (L181-192) answer 422 `validation_error` when `q` is present but blank after trimming, as the real API does. Sort by name. Add fixtures `GLOBEX` (active, "Globex Inc"/`globex`) and `AARDVARK` (suspended, "Aardvark Ltd"/`aardvark`, which sorts first by name). | Tests can catch the empty-`q` bug and the suspended skip | No |
| `src/features/users/components/role-assign-dialog.test.tsx` | Rewrite the old org-picker tests (L110-135 scope part, L228-312, L518-531, L744-764, L909-927, L929-964, L966-977) for the combobox. Add the tests below. Adjust any summary/confirm expectations that now include the slug. `searchFor` stays for the user picker. | AC5, R8 | No |

No other files. Do not edit `src/components/ui/*` (guardrail). Use `Popover`, `PopoverTrigger`, `PopoverContent`, `Command*` and `Button` as they are.

## Data model / migration
None.

## API contract
None changed. Used as-is:

| Method | Path | Request | Response | Codes | Permission |
|---|---|---|---|---|---|
| GET | `/api/v1/organizations` | `sort=name`, `limit=50`, `offset=0`, `q` only when non-empty after trim (1..100) | `Page_OrganizationRead_` | 200, 401, 403, 422 | `admin:organizations:read` (UI: `useActionPermission('organizations.view')`, existing) |
| POST | `/api/v1/users/{user_id}/role-assignments` (existing `useAssignRoleMutation`) | `AssignmentCreate` with `org_id` of the selected org | assignment | 201, 403, 409, 422 (`unknown_org`, …) | `admin:roles:assign` (unchanged) |

## Tests to write
All tests are in `src/features/users/components/role-assign-dialog.test.tsx` unless named otherwise. Use the fake API (`fakeApi` + `assignmentsServer`), never a real server. Query by role and label. Debounce tests use `vi.useFakeTimers()` + `vi.advanceTimersByTimeAsync(SEARCH_DEBOUNCE_MS)`, as in `organizations-table.test.tsx:219-221`.

| Test (file › name) | Covers |
|---|---|
| queries.test.tsx › `orgPickerQueryOptions: GET /organizations?q=ac&limit=50&offset=0&sort=name; key under ['organizations']` (updated L252) | A3 page size, `q` sent |
| queries.test.tsx › `orgPickerQueryOptions(undefined): no q param at all, sort=name` | No 422 from an empty `q` |
| › `org combobox: One organization shows a combobox labelled "Organization"; the first request has no q, sort=name, limit=50; no Search button` | AC1 |
| › `default: first active organization by name is pre-selected; trigger and summary show name and slug; "Selected by default" note linked to the trigger; Grant role enabled without opening` | AC2 |
| › `default skips suspended organizations; suspended rows are listed with "Suspended"` (orgs: AARDVARK suspended, ACME, GLOBEX → default ACME) | A1, A4 |
| › `no default when the list is empty: "No organizations match." in the list, Grant shows "Choose an organization." linked to the trigger (aria-invalid + accessible description) and focuses it; nothing sent` (replaces L909) | AC1 empty, AC4 linked error |
| › `POST body carries the default org_id` | AC3, AC5 |
| › `choosing another org (open, click option) sends its org_id; default note disappears; summary names the new org` | AC3, AC5 |
| › `typing sends one request with q after the debounce (several keystrokes → one request, trimmed); results replace the list` | AC1, AC5 |
| › `typing a search and closing (Escape) without choosing keeps the selected org; search text is cleared on reopen` | AC3 |
| › `a late response for an old term never shows in the list or changes the selection` (resolve the first `q` request after the second) | AC3, stale-response risk |
| › `while typing, the list shows "Searching…" until the debounced request answers` | AC1 loading |
| › `loading on open shows "Loading organizations…" (status)` | AC1 loading |
| › `error: "Couldn't load organizations." with Retry; Retry refetches; no default while the load failed` | AC1 error |
| › `403 on the org list: inline forbidden panel (under the trigger and in the list), no default, App-wide still grants` (replaces L290) | AC1 403, R4 |
| › `organizations.view denied: trigger disabled with the reason; App-wide works` | existing `unavailable`, R4 |
| › `more than 50 matches shows "More than 50 organizations match. Keep typing to narrow."` (replaces L744) | page > limit is reachable by search |
| › `changing the app resets Scope to App-wide; choosing One organization again shows the default and its note` (extends L110) | AC3 |
| › `422 unknown_org: "This organization no longer exists." on the org field, selection cleared, no re-default (also after Back from confirm)` (extends L518) | AC3, A5 |
| › `privileged role + org scope: confirm step names the org with its slug` (extends L386) | wrong-org mitigation |
| › `keyboard: focus trigger, Enter opens with focus in the search input, ArrowDown + Enter selects, popover closes, focus back on trigger, status says "Selected Globex Inc (globex)"` | AC4 |
| › `Escape inside the popover closes only the popover; the dialog stays open and onDone is not called` | AC4, popover-in-dialog risk |
| › `option and trigger names have no bidi controls and render markup as text` (replaces L929; org name with `<b>` and U+202E) | R6, `toPlainLabel` |

## Approach
1. **Query options** (`queries.ts`). Add `ORG_PICKER_PAGE_SIZE = 50`. Change `orgPickerQueryOptions(q: string | undefined, api)` to send `{ ...(q ? { q } : {}), limit: ORG_PICKER_PAGE_SIZE, offset: 0, sort: 'name' }`. Keep no `placeholderData`, keep `PICKER_GC_TIME_MS`, and keep passing `signal`. Update `queries.test.tsx`.
2. **Fake server** (`assignment-test-data.ts`). Return 422 for a present but blank `q`, sort by name, and add the `GLOBEX`/`AARDVARK` fixtures.
3. **`OrgPicker` combobox** (`assign-pickers.tsx`), self-contained so PAN-039 can reuse it.
   - Props: `api`, `selected: Organization | null`, `selectedIsDefault: boolean`, `autoSelectDefault: boolean`, `onSelect(org: Organization | null, how: 'default' | 'user')`, `unavailable?`, `error?`, `triggerRef?: RefObject<HTMLButtonElement | null>`.
   - State: `open`, `text`. `term = toSearchTerm(useDebouncedValue(text, SEARCH_DEBOUNCE_MS))`, with `SEARCH_MAX` (100) as `maxLength`. Run `useQuery({...orgPickerQueryOptions(term, api), enabled: !unavailable})`. The query runs on mount with `term` undefined: that is the default load and the "list on open" data. Keep the `isPlaceholderData → pending` guard through `queryView`. Treat `toSearchTerm(text) !== term` as "Searching…".
   - Markup: a visible `<Label id={labelId} htmlFor={triggerId}>Organization</Label>`. Then `<Popover modal open onOpenChange>` with a `PopoverTrigger asChild` `Button type='button' variant='outline' role='combobox' aria-expanded aria-haspopup='listbox' aria-controls={listId} aria-labelledby={`${labelId} ${valueId}`}`. The trigger also gets `aria-invalid` and `aria-describedby` = default-note, error and unavailable ids, plus `disabled={!!unavailable}` and `ref={triggerRef}`. Trigger content `<span id={valueId}>`: `<bdi>{name}</bdi> <bdi>{slug}</bdi>`, or "Choose an organization" when empty, with no truncation (wrap). `PopoverContent className='p-0 w-(--radix-popover-trigger-width) min-w-72'`. Inside it, `Command shouldFilter={false}`, `CommandInput aria-label='Search organizations' value={text} onValueChange={setText} maxLength={SEARCH_MAX}`, and `CommandList id={listId} className='max-h-64'`. The list shows the states: pending "Loading organizations…" or "Searching…", empty "No organizations match.", error "Couldn't load organizations." with a Retry button, 403 `ForbiddenPanel variant='inline'`, else `CommandItem value={org.id}` per row (name, slug, "Suspended" text when `status === 'suspended'`, a check icon on the selected row), and the hint "More than N organizations match. Keep typing to narrow." when `total > items.length`. `onSelect` on an item looks up the row by id (case-insensitive, because cmdk lowercases values), calls `onSelect(row, 'user')` and closes the popover. Closing resets `text` to ''. Radix returns focus to the trigger. Use `modal` so the list scrolls and focus stays inside the Dialog's layer stack.
   - Default: a `useEffect` with `touched` and `applied` refs. When `autoSelectDefault && selected === null && !touched.current && !applied.current && term === undefined && data` (data for the unfiltered key only), pick `first = data.items.find(o => o.status === 'active')`. If it exists, set `applied.current = true` and call `onSelect(first, 'default')`. Opening the popover sets `touched.current = true`, so a default never lands while the user is browsing. A refetch never re-applies, because of `applied`. There is no default on error, 403, empty or all-suspended.
   - Below the trigger: when `selectedIsDefault`, show a visible note `<p id={noteId}>Selected by default (first active organization by name). Check it before granting.</p>`. Show `unavailable` and `error` (`role='alert'`) as `PickList` does today. When the popover is closed, `selected === null` and the unfiltered load failed or returned 403, show the same error/Retry or `ForbiddenPanel` inline, so the state is visible without opening.
   - Live region: an always-mounted `<p role='status' aria-live='polite' className='sr-only'>`. It says "Selected {name} ({slug})", or "{name} ({slug}) selected by default. Check it before granting.", passed through `toPlainLabel`.
   - Comments: L59-61 stays for `PickList` (users). On `OrgPicker` add: "Owner decision 2026-12-03 (PAN-049, option b): pre-selects one organization; the F1 explicit-selection rule no longer applies to this picker. Mitigations: visible default note, name+slug on trigger and summary, active-only default, no default after the user opened the list or after unknown_org."
4. **Dialog** (`role-assign-dialog.tsx`).
   - `orgInputRef` becomes `useRef<HTMLButtonElement>(null)`. The focus-on-error at L244 is unchanged.
   - Add state `orgIsDefault` (false) and `orgDefaultAllowed` (false). The "One organization" radio sets `orgScope='org'` and `orgDefaultAllowed=true`. App-wide and `resetBelowApp` also reset `orgIsDefault=false`.
   - Pass `selectedIsDefault={orgIsDefault}` and `autoSelectDefault={orgDefaultAllowed}`. `onSelect={(o, how) => { setPickedOrg(o); setOrgIsDefault(how === 'default'); setOrgDefaultAllowed(false); setOrgError(null) }}`. The default is then applied at most once per entry into org scope, including after Back from the confirm phase, which remounts the picker with `selected` set.
   - In `onError`, when `mapped.fields.org` is set, also run `setPickedOrg(null); setOrgIsDefault(false); setOrgDefaultAllowed(false)`.
   - Summary (L180-187): when org-scoped, render `<bdi>{pickedOrg.name}</bdi> (<bdi>{pickedOrg.slug}</bdi>)`. The confirm phase reuses `summary`.
   - Nothing else changes: `ready`/`orgChosen`, the privileged confirm and `send` (`org_id: pickedOrg.id`).
5. **Tests**: write the tests above, then run `pnpm format`, `pnpm typecheck`, `pnpm lint`, `pnpm test` and `pnpm build`.

How the rules are met:
- R1/R2: data only via `orgPickerQueryOptions` on the `src/api` client, with types from `components['schemas']`. No `q=''` is ever sent (the API 422 is respected).
- R4: `admin:organizations:read` is mirrored by the existing `organizations.view` check, and a 403 is handled inline.
- R6: names and slugs are text in `<bdi>`, ARIA strings go through `toPlainLabel`, and there are no HTML sinks.
- R9: the grant is not optimistic and the existing invalidation is unchanged. The selected org is shown with name and slug on the trigger and in the summary next to Grant role. Privileged grants still confirm and name the org.
- R10: labelled combobox, linked errors, keyboard flow, announced selection and focus return.
- R7: only the files listed above.

**Wrong-org grant mitigations** (covering the missing security consult; F1 is overridden by the owner):
1. The default is never silent. A visible text note (not colour-only), linked via `aria-describedby`, plus a polite announcement, until the user picks.
2. Name and slug are shown on the trigger, in the summary line next to the submit button, and in the privileged confirm step.
3. The default is only the first **active** org of the unfiltered, name-sorted first page. Suspended orgs are never defaulted.
4. The default applies once per entry into "One organization". It never applies after the user opened the list, after a refetch, after a search, or after a 422 `unknown_org`. It never overrides an existing selection.
5. Search results never change the selection. Only an explicit option select does, and the selected row comes from the list rendered for the current term (per-term query key, no placeholder data, aborted stale requests).
6. Changing the app keeps today's visible reset to App-wide.
7. No auto-focus on the control and no tooltip-only information.
8. Follow-up for PAN-039: the bulk confirm must name the org and the user count, because a wrong default there affects many users.

## Specialist input used
- frontend-developer:
  - Adopted: keep the `OrgPicker` name and leave `PickList` for users; `Popover` + `Command shouldFilter={false}`; `role='combobox'` trigger with a visible label; `toPlainLabel`; reuse `useDebouncedValue` and `SEARCH_DEBOUNCE_MS`; keep the per-term key with no placeholder; show "Searching…" while text differs from the debounced term; the selection never changes on typing; reset text on close; in-list states plus an always-mounted live region; the default effect lives in `OrgPicker`, guarded by refs; `onSelect(org, how)`; the trigger ref replaces the input ref; clear `pickedOrg` on `unknown_org` and do not re-default; test Escape and focus in the Dialog; `value={org.id}` in cmdk; keep the "More than N" hint; the PAN-039 follow-up.
  - Adjusted: the consult left open whether to send `q=''`. The OpenAPI says an empty `q` is a 422, so `q` is omitted.
  - Adjusted: the default rule is first **active** org by name (consult open question 4, answered from `OrganizationRead.status`).
  - Adopted from the consult's own suggestion: page size 10 → 50 (A3).
- ux-architect:
  - Adopted: visible label; name and slug on the trigger, unwrapped; the "Selected by default … Check it before granting." note linked via `aria-describedby`; no auto-focus and no tooltip; name and slug in the summary; the `touched` guard; an exactly-one org is covered by the same rule; keep the existing app-change reset; Escape closes only the popover (tested); the sr-only status announcement; a max-height list.
  - Rejected: the 8-character id prefix on rows (name + slug is unique enough, since slug is unique).
  - Rejected: `useDeferredValue` (the codebase already has a debounce hook).
  - Rejected for now: the extra Review step for all org-scoped grants. It would change AC2 ("Grant role is enabled"); see A2.
  - Not done: editing `work/decisions.md` from the branch (see A8).
- Both consults recommended "first by name" and rejected "first org the user belongs to" (no endpoint for it, and R1). The plan follows them, with the active-only refinement.

## Assumptions
- **A1 (Ming to confirm in the PR): default rule.** The first organization with `status='active'` in `GET /organizations?sort=name&limit=50` (no `q`). With exactly one active org, that org is the default. There is no default when the load fails, returns 403, is empty, or the first page holds no active org; the existing "Choose an organization." validation then applies. "The user's own organization" is not possible without an org-admin-api endpoint for a user's memberships (R1). If wanted, that is a follow-up: `org-admin-api: list a user's organization memberships for a better default`.
- **A2 (Ming to confirm in the PR): no extra confirm step for non-privileged org-scoped grants.** AC2 says "Grant role is enabled once app and role are chosen". The org is visible on the trigger, in the default note and in the summary next to the button. Privileged/admin-app grants keep their confirm step, which now names the org with its slug. If Ming wants the extra step, it is a one-line change: in `onSubmit`, `phase === 'form' && (privileged || orgIsDefault)` → "Review grant".
- **A3 (Ming to confirm in the PR): org picker page size 50** (`ORG_PICKER_PAGE_SIZE`). The user picker stays at 10. Orgs beyond 50 are reachable by search, and the hint says so.
- **A4:** suspended orgs stay selectable (the API's assignment endpoint lists no suspended-org rejection, only `unknown_org`), but they are labelled "Suspended" in the list and never defaulted.
- **A5:** after a 422 `unknown_org`, the selection is cleared and no default is re-applied until the user leaves and re-enters "One organization".
- **A6:** the popover uses `modal`. Radix layers handle Escape and focus return inside the Dialog. If browser tests show a focus-trap problem, fix it inside `assign-pickers.tsx` (for example `onCloseAutoFocus` to the trigger), never in `src/components/ui/`.
- **A7:** the default load runs on mount of `OrgPicker` (Scope = One organization), not only on open. That is one request, which is needed to pre-select.
- **A8:** the orchestrator records the owner's F1 override for `OrgPicker` in `work/decisions.md` on `main`. The implementer does not edit work files.
- **A9: hotspots.** No ticket is `IN_PROGRESS`, `REVIEW` or `DONE` on the board. PAN-039 (BACKLOG) will reuse `OrgPicker` and `role-assign-dialog.tsx` after this one.
- **A10: size.** About 200 lines of product code plus about 350 lines of rewritten and added tests. Test-heavy, but one implement/review cycle.
- **Follow-ups (not in this diff):**
  - PAN-039 plan: the bulk confirm names the org (name + slug) and the user count.
  - Optional: `org-admin-api: user memberships endpoint` (A1).

## Blocking questions
None.

## Split proposal
None.
