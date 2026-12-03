## Findings
- Current OrgPicker (`/home/user/admin-pan/src/features/users/components/assign-pickers.tsx` L301-343) wraps the generic `PickList` (typed term plus Search button, no query until a term is submitted, typing clears the selection). `orgPickerQueryOptions(q)` in `src/features/users/api/queries.ts` L216 already sends `q`, `limit=PICKER_PAGE_SIZE` (=10), `offset=0`, `sort=name`. Its key is `['organizations','picker',{q}]`, with no placeholderData. A stale response therefore cannot overwrite state, because the key changes with `q` and the query is not tied to the selection.
- In `role-assign-dialog.tsx`, `pickedOrg` is dialog state. Choosing the app (`resetBelowApp`) and switching the radio to App-wide both reset it to null. The grant body uses `pickedOrg.id` (L202). The summary/confirm text shows `pickedOrg.name` (L180). `onSubmit` blocks with "Choose an organization." when there is no pick (L241). `orgsPermission === 'denied'` disables the picker.
- shadcn `command.tsx` and `popover.tsx` already exist in `src/components/ui/`. No new dependency is needed.

## Recommendations
1. Default rule (answers the open question). Pre-select only when it is unambiguous and cheap to verify:
   - On switching Scope to "One organization", fetch `q=''`, `sort=name`, limit 10 (or up to 100; keep the existing page size unless the list needs more).
   - If the result has exactly one organization (`total === 1`), pre-select it.
   - Otherwise pre-select the first by name, as the owner asked, because "the form can be submitted without opening the select" is an acceptance criterion. Do not use "the user's own org". I found no endpoint for a user's memberships in `src/api`, and R1 forbids faking it. Record a follow-up for org-admin-api.
   - Apply the default once per entry into org scope, only while `pickedOrg === null` and the user has not touched the control (a `touched` ref). Never re-apply it after the user clears the selection, after search text changes, or after the query refetches. When the app changes, `resetBelowApp` already puts scope back to App-wide, so the default re-applies only when the user chooses "One organization" again. Keep the pre-selected org across app changes only if scope stays "org". Simplest and safest: keep the existing reset.
   - Never let the search result list change `pickedOrg`. Only an explicit click on an option (or the initial default) sets it. The listbox filter is separate from the selected value.
2. Making a pre-selected org obvious (wrong-org mitigation). Compensating controls for overriding F1:
   - The trigger button shows the org name and slug (`<bdi>`) in full, with no truncation. Add a visible "Organization" label. Next to it, show text that is not colour-only, such as "Default: first organization by name. Check it before granting.", shown until the user opens or changes the control. Do not auto-focus the control. Do not use a tooltip.
   - Show the name and slug again in the summary line "Grant X in app to user, <org>." Always show the confirm phase for org-scoped grants even when the role is not privileged (a one-extra-step Review grant). This is cheap and is the main safeguard. If the owner rejects this, at least keep the summary visible next to the Grant button.
   - Expose the default state to assistive tech by linking the hint text through `aria-describedby` on the trigger.
   - Optionally show the org id prefix (8 characters, as the user picker does) so two organizations with similar names can be told apart.
3. States. Open: `Popover` with `Command` and `shouldFilter={false}` (the API filters). The `CommandInput` is debounced about 250 ms into `q`. Use `useDeferredValue` or a small debounce hook, and trim and cap the length at 100 characters. Use `queryView` for loading ("Loading organizations…" in a `role=status`), empty ("No organizations match."), error (a `role=alert` message with Retry), and 403 (`ForbiddenPanel` inline). Show "More than N organizations. Keep typing to narrow." when `total > items.length`. This keeps organizations beyond the first 10 reachable by search. Keep `placeholderData` off, so a stale list is never shown for the new term. While loading, keep the previously chosen org visible on the trigger. Do not clear the selection on search.
4. Keyboard and a11y (R10).
   - Use `Button role='combobox'` with `aria-expanded`, `aria-haspopup='listbox'` and `aria-controls`. Link the label with `htmlFor`/`aria-labelledby` to the trigger.
   - Enter, Space or ArrowDown opens it. The input has focus inside the popup. Arrow keys move through the options (cmdk handles this). Enter selects. Esc closes the popover only. Make sure Esc does not close the surrounding Dialog. Radix handles nested layering, but add a test for it.
   - On close, focus returns to the trigger (Radix does this by default).
   - Announce the selection. The trigger text changes, but add a polite `role=status` sr-only text such as "Selected Acme (acme)" so the change is announced when the popover closes.
   - Link the error with `aria-invalid` and `aria-describedby` to the error id on the trigger. `orgInputRef` must now point to the trigger button (type `RefObject<HTMLButtonElement>`), so the dialog's focus-on-error still works.
   - The option rows carry a name and slug. Use `aria-selected` and a check icon (shadcn does this). The popover width should be at least the trigger width, and the list needs a `max-h` scroll.
   - If the popover is rendered in a portal inside the Dialog, set the container correctly. Otherwise focus-trap and `pointer-events` problems appear (a known Radix Dialog + Popover issue). Test in browser mode.
5. Tests (`role-assign-dialog.test.tsx` and a new picker test). Cover:
   - default selected (name and slug visible, Grant role enabled with no interaction);
   - typing sends `q` after the debounce;
   - selecting another org changes the `org_id` in the POST body;
   - the changed app or the search text does not change the displayed selection;
   - the empty, error (with Retry) and 403 states;
   - keyboard open/select/Esc/focus return, and that Esc does not close the dialog;
   - a stale response resolving late does not alter the selection;
   - a test of the confirm step showing the org.
6. Remove the F1 comment in `PickList` for the org case. Keep `PickList` for the user picker. Remove the Search button and `OrgPicker`'s dependence on `PickList`. Update `docs`/the decision log (`work/decisions.md`) to record the owner's override, so the reviewer does not flag it as an R9-style regression.

## Risks
- A wrong-org grant is more likely with a default. Mitigated only by visibility (rec. 2) and the confirm step. The owner accepted this risk; the report should state it in the ticket.
- If the default fetch returns 403 or fails, there is no default. The form must show the error, keep Grant disabled and not pre-select anything.
- First-by-name is an arbitrary default and may be a test or alphabetically-early org. The hint text reduces the risk.
- Race: the default must not apply after the user has already chosen or cleared a selection (the `touched` ref).
- The Popover inside a Dialog has focus/portal quirks. The change is also reused by the bulk dialog (PAN-039), so keep props backward compatible.

## Open questions
- Does the owner accept the extra Review step for org-scoped grants of non-privileged roles? (Recommended, but it is a small behaviour change.)
- Is "first by name" acceptable as the final default rule, or would the owner prefer a "None selected, but listed" default for ambiguous lists? (The ticket says one default is required.)
- Should a follow-up ask org-admin-api for the user's memberships or the actor's own organizations, to allow a better default?
