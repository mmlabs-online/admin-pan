## Findings

**Current code**
- `OrgPicker` is a thin wrapper over the shared `PickList` (assign-pickers.tsx:301-343). `PickList` is also used by `UserPicker`, so it must stay for users. Only `OrgPicker` changes.
- `OrgPicker` is rendered in one place, role-assign-dialog.tsx:534, only when `orgScope === 'org'`. Its props are `selected`, `onSelect`, `error`, `inputRef` (an HTMLInputElement ref) and `unavailable`.
- The dialog state that touches the org is:
  - `pickedOrg` and `orgError`.
  - `orgChosen = orgScope==='app' || pickedOrg!==null` (line 160), which gates `ready`.
  - `onSubmit` (239-246): with no org it sets "Choose an organization." and focuses `orgInputRef`.
  - `resetBelowApp` (263-270): clears the scope, `pickedOrg` and `orgError` when the app changes.
  - The App-wide radio (516-520): clears `pickedOrg`.
  - `send` (202): sends `org_id: pickedOrg.id`.
  - `summary` (180-181): shows the org name.
- `orgPickerQueryOptions(q, api)` (queries.ts:216) calls `GET /organizations` with `q`, `limit=PICKER_PAGE_SIZE` (10), `offset=0`, `sort=name`. The key is `['organizations','picker',{q}]`, there is no placeholder data, and `gcTime` is 5s. `q: ''` is allowed. The "list on open" call needs no new query function. Check that `q=''` is sent as an empty param, or omit it, and pin the choice in `queries.test.tsx:252`, which tests the current options.
- Page size is 10, and the ticket allows up to 100. A small bump (for example 20-50) is optional. The "More than N" hint must stay, because search is the only way to reach org 11 and beyond.
- `src/components/ui/command.tsx` wraps cmdk. `Command` passes props through, so `shouldFilter={false}` works. `CommandInput` has no label wiring of its own, so pass `aria-label`. `popover.tsx` exists.
- `src/hooks/use-debounced-value.ts` (`useDebouncedValue`) exists, and `SEARCH_DEBOUNCE_MS` is used by `list-search-input.tsx`. Reuse both.
- `role-assign-dialog.test.tsx` has many tests that use the old picker: lines 126-133, 237-305, 744-761 and 909-974. They use `getByLabelText('Find an organization')`, `searchFor`, the `Matching organizations` list and `Choose <name>` buttons. They all need rewriting.

## Recommendations

**1. New component `OrgCombobox`** (in assign-pickers.tsx, or its own file). Keep the `OrgPicker` export name so the dialog diff stays small.
- Use a `Popover` with a trigger `Button` (`role='combobox'`, `aria-expanded`, `aria-haspopup='listbox'`), then `Command shouldFilter={false}` with `CommandInput`, `CommandList` and `CommandItem`.
- `shouldFilter={false}` is required. The API does the filtering, and cmdk's client filter would fight with it.
- The visible `<Label htmlFor={triggerId}>` on the trigger gives the labelled select box (AC1, R10).
- Trigger text is the selected org: `<bdi>name</bdi>` plus `<bdi>slug</bdi>` (AC2). Do not render the name in an ARIA label unstripped. Reuse `toPlainLabel`, as PAN-030 did.
- Link `aria-describedby` and `aria-invalid` on the trigger to the `error`, `hint` and `unavailable` paragraphs, as `PickList` does today.
- Keep the `unavailable` handling. When `organizations.view` is denied, disable the trigger and show the reason.

**2. Data flow**
- Run the query when the popover is open, or when a default is needed (see 3). Use `useQuery({...orgPickerQueryOptions(debouncedTerm, api), enabled: !unavailable})`.
- Debounce the typed text with `useDebouncedValue(text.trim(), SEARCH_DEBOUNCE_MS)`. Use the debounced value only in the query key.
- Stale responses are already handled in three ways. The key is per term, there is no placeholder data, and `queryFn` receives an abort `signal`.
- Keep the existing guard that treats `isPlaceholderData` as pending, and show a "Searching…" state while `text.trim() !== debouncedTerm`. Otherwise the list shows results for an old term while the user types.
- The old `PickList` cleared the selection when the text changed. The combobox must not. The selection lives in `pickedOrg`, which holds the full org object (id, name, slug), not just the id. Typing in the search box and closing the popover leaves the selection unchanged. This meets AC3: search text never changes the selection.
- Reset the search text when the popover closes. Render the states inside the list: loading, empty (`CommandEmpty`: "No organizations match."), error with Retry, `ForbiddenPanel` for 403 (via `queryView`), and "More than N organizations match. Refine the search." when `total > items.length`.
- Put `role='status'` in an always-mounted live region. The a11y reviews in PAN-015c already flagged that mount-with-text status elements may not announce.

**3. Default pre-selection rule** (open question; this is my recommendation)
- Default to the first organization by name, from `GET /organizations?sort=name&limit=...` with no `q`. That is the first row of the list the user sees on open.
- A wrong-org default is risky on an access-changing action (R9). The owner chose option (b), so mitigate it instead of reverting:
  - Show the pre-selected org prominently in the trigger and in the summary line "Grant … in app to X, <org name>". The summary already exists. Keep it, and make it appear as soon as an org is chosen.
  - Mark a defaulted selection with visible text, for example "Default — check it is the right organization", until the user picks an org themselves. Clear that note once they do.
  - The privileged-role confirm step (`phase='confirm'`) already repeats the scope.
  - The default fires only when the user switches Scope to "One organization" and `pickedOrg` is null. It never overrides an existing `pickedOrg`, and it never runs after the user opened the picker and chose something.
  - If the first load fails, is empty or returns 403, there is no default, and the existing "Choose an organization." validation applies.
  - If the list has exactly one org, the default is that org, so the one-org case is covered by the same rule.
  - Do not pick "the first org the user already belongs to". It needs an extra call (user's memberships), and a role the user already holds in one org makes a duplicate grant more likely.
- Where to implement the default: a `useEffect` in `OrgPicker` that calls `onSelect(first)` once, guarded by a `defaulted` ref and `selected === null`, only for the unfiltered term. The dialog then needs no change except to pass an `onSelect` that distinguishes a default from a user pick, for example `onSelect(org, {isDefault})`. Alternatively, the dialog can hold `orgIsDefault` state.
- Add an `aria-live` announcement ("Organization X selected by default") so screen reader users hear the default.

**4. Dialog changes** (role-assign-dialog.tsx)
- `orgInputRef` becomes a trigger-button ref (`HTMLButtonElement`). `onSubmit` still focuses it on the "Choose an organization." error.
- The change from `resetBelowApp` / App-wide radio is unchanged: both reset `pickedOrg`. Because the picker remounts, the default re-runs. This is correct, but the user can then see a different org than before after changing the app. The default note makes that visible (AC3).
- The default can fire while `ready` is true, so Grant becomes enabled without any click. That is the intended AC2.
- The orgError alert for `orgScope !== 'org'` (550-554) stays.
- On 422 `unknown_org` (line 220), `setOrgError` already shows the message. Also clear `pickedOrg`, or the stale org stays selected. This is existing behavior, but the default would otherwise re-pick the same missing org. Do not re-default after that error.
- Focus: closing the popover returns focus to the trigger. Radix Popover does this by default, but check it with the Dialog's focus trap. The Popover portals outside the Dialog, so use the shadcn pattern (portal into the dialog, or `modal` on the Popover) and test it. Otherwise clicks inside the popover can be treated as outside clicks and the Dialog can close.

**5. Tests** (role-assign-dialog.test.tsx; rewrite the old org-picker tests)
- Selecting "One organization" lists orgs without any search click, and the default org is selected and visible with name and slug. Grant enabled once app and role are chosen.
- Typing sends `q` once after the debounce (use virtual time as `organizations-table.test.tsx` does). Several keystrokes send one request.
- A stale slow response for an old term is not shown (resolve the first request after the second).
- Select another org: the body has the chosen `org_id`.
- A search or close-without-choosing leaves the selection unchanged.
- Empty, error with Retry, and 403 states.
- "More than 10 match" hint.
- The `unavailable` state when `organizations.view` is denied.
- Keyboard: open with Enter or ArrowDown, pick with Enter, and focus is back on the trigger. The selection is announced.
- A 422 `unknown_org` shows the error and does not re-default.
- Update `queries.test.tsx:252` if the page size or empty-`q` behavior changes.

**6. PAN-039 reuse**
- The bulk dialog will reuse this form, so make `OrgPicker` self-contained, with the `selected`/`onSelect` contract and no knowledge of `RoleAssignDialog`.
- The default-selection note and the aria-live announcement must live in `OrgPicker`, so the bulk dialog gets them for free.
- In bulk, a default org applies to many users at once, which raises the cost of a wrong default. The PAN-039 plan should require the confirm step to name the org and the user count. Record this as a follow-up for PAN-039.

## Risks
- **Wrong-org grant (appsec F1 overridden):** a default plus a one-click Grant makes a mistaken grant easier. Mitigations are the visible "Default" note, the summary line, the confirm step for privileged roles, and a default only from the first load. Ask the security consult to confirm. Consider making the default not silent for roles with `privileged`.
- **Popover inside Dialog:** focus trap and outside-click handling. This is the most likely source of test and a11y failures. Test it in the browser.
- **cmdk:** it filters and sorts on its own unless `shouldFilter={false}`. It also keeps its own `value` per item, so use `value={org.id}` (unique) rather than the name, since names can collide. cmdk lowercases `value`.
- **More than one page:** with page size 10, an org beyond the first 10 is reachable only by search. The hint must stay. Consider raising the page size (up to 100) for a better list, at the cost of a longer list in the popover.
- **Stale default:** the default effect must not fire again after the user cleared or changed the selection, or after the app changes without the user noticing. A `defaulted` ref, reset only on remount, handles this.
- **Debounce vs tests:** real timers make negative assertions flaky. Use virtual time.
- **`gcTime` of 5s:** reopening the popover later refetches, which is fine. The default effect must not re-run on a refetch.
- **R5:** org names are API data, so no HTML sinks, and keep the `toPlainLabel` use for any ARIA labels.

## Open questions
1. Is "first by name" acceptable as the default, or does the owner prefer "only when exactly one" plus a placeholder otherwise? The ticket says the form should be submittable without opening the select, so "first by name" is the closest fit, but it needs Ming's explicit OK.
2. Should the default be applied for privileged roles (`admin:*`, super-admin)? A stricter option is no default for those.
3. Raise the picker page size from 10, or keep 10?
4. Does the backend return organizations that are suspended or disabled? If yes, should the default skip them? Check the `OrganizationRead` status field in openapi.json.

Files: /home/user/admin-pan/src/features/users/components/assign-pickers.tsx, /home/user/admin-pan/src/features/users/components/role-assign-dialog.tsx, /home/user/admin-pan/src/features/users/components/role-assign-dialog.test.tsx, /home/user/admin-pan/src/features/users/api/queries.ts, /home/user/admin-pan/src/features/users/api/queries.test.tsx, /home/user/admin-pan/src/components/ui/command.tsx, /home/user/admin-pan/src/components/ui/popover.tsx, /home/user/admin-pan/src/hooks/use-debounced-value.ts.
