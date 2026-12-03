# PAN-049 — Accessibility review (WCAG 2.2 AA)

## Attempt 1

Accessibility review of PAN-049 attempt 1 (WCAG 2.2 AA), diff origin/main...HEAD under src/features/users/. I read the code and the cmdk source. I did not run axe, a screen reader or a browser, so the points marked "verify" are untested.

Both the Command and Popover primitives are used inside the Dialog. `assign-pickers.tsx` is the main file.

## 🔴 Blockers
None found that I could confirm from the code alone. The first item under should-fix could become a blocker if the verify step shows an empty accessible name.

## 🟡 Should-fix

1. **Search input name may be empty (4.1.2 Name, Role, Value, 3.3.2 Labels or Instructions).** Location: `assign-pickers.tsx` ~L440, `<CommandInput aria-label='Search organizations'>`.
   - cmdk renders `aria-labelledby=<cmdk label id>` on the input, and `aria-labelledby` outranks `aria-label`.
   - cmdk's hidden label is filled from the `label` prop of `<Command>`. This code doesn't set it, so the label is empty.
   - Chrome usually falls back to `aria-label` when the referenced text is empty. Safari/VoiceOver and Firefox are not guaranteed to.
   - Fix: pass `<Command shouldFilter={false} label='Search organizations'>`. Keep the `aria-label` as well. Verify the computed name in the Chrome accessibility tree.

2. **Status and alert elements inside the listbox (4.1.2, 1.3.1; axe `aria-required-children`).** Location: `assign-pickers.tsx` ~L445-L500.
   - The loading, "Searching…", "No organizations match." and "More than N…" paragraphs, the `role='alert'` retry block, and `ForbiddenPanel` are all children of `CommandList`. cmdk gives that element `role=listbox`.
   - A listbox may only own options and groups. The Retry button is also a focusable control inside a listbox.
   - Focus stays in the input, so a keyboard user cannot reach Retry without leaving the popover pattern.
   - Fix: render these states as siblings of `CommandList`, between `CommandInput` and the list. Render `CommandList` only when there are items. Make Retry reachable by Tab, or add a second `aria-live` status element.

3. **Currently selected organization is not exposed in the list (1.3.1, 4.1.2).** Location: ~L487, `<Check aria-hidden='true'>`.
   - cmdk sets `aria-selected` for the highlighted item, not the chosen one. The only cue for the chosen org is a decorative icon, so a screen reader user cannot tell which option is chosen.
   - Fix: add `<span className='sr-only'>, selected</span>` next to the Check icon. Do the same for "Suspended", which is already text.
   - Optionally set the initial highlighted cmdk value to the selected org's id with `<Command value={selected?.id}>`. Then opening the list lands on the current choice.

4. **Result and state changes while typing are not reliably announced (4.1.3 Status Messages).** Location: the `role='status'` paragraphs at ~L458-L470 and the always-mounted sr-only region at ~L548.
   - The paragraphs are inserted together with their content, which many screen readers do not announce.
   - The count of results is never announced.
   - The sr-only region only announces the selection.
   - Fix: add to the always-mounted sr-only `role=status` region a message such as `${n} organizations. Use arrow keys.`, `No organizations match` or `Loading organizations`. Drop the in-list `role=status` attributes once the messages move there.

5. **Loading and failure while the popover is closed (4.1.3).** Location: `loadFailed` / `showInline`, ~L370.
   - When the picker first appears, the trigger reads "Choose an organization" while the default is being fetched. Nothing says it is loading, and the default then appears silently, apart from the announcement in the sr-only region.
   - The retry `role='alert'` and forbidden panel appear inline only when `!selected && !open`.
   - Fix: also announce "Loading organizations" via the sr-only region. Optionally set `aria-busy` on the trigger.

6. **`aria-controls` points to nothing (4.1.2).** Location: trigger ~L398.
   - The trigger has `aria-controls={listId}`. cmdk overrides the `id` passed to `CommandList` with its own `listId`, which comes after the prop spread in the source. The popover is also unmounted while closed.
   - The reference is therefore dangling, and `aria-controls` on the trigger also points at an element that does not exist when closed.
   - Fix: remove the `listId` prop from `CommandList`. Drop `aria-controls` from the trigger, or set it only while `open`, using the id of the popover content. `aria-haspopup='listbox'` and `aria-expanded` are enough.

7. **List and region names are generic (2.4.6 Headings and Labels).** Location: `CommandList`.
   - cmdk's default `aria-label` is "Suggestions". Pass `label='Organizations'`.

## 🟢 Notes (no action required)

- Good: the trigger is a real `<button role=combobox>` with a `<Label htmlFor>`. It uses `aria-labelledby` of label plus value, so the name reads "Organization <name> <slug>". It also has `aria-expanded`, `aria-invalid` and `aria-describedby` for the default note, the error and the reason. A disabled state is explained in visible text.
- Good: the "Selected by default" note is visible text, linked by `aria-describedby`, and repeated through the live region. That is the right mitigation for pre-selecting something that grants access.
- Good: the error uses `role=alert`, and focus goes to the trigger on submit via `orgInputRef` (`role-assign-dialog.tsx:257`).
- Good: `Popover modal` inside the Dialog means Escape closes only the popover. Focus returns to the trigger on close, and `bdi` handles bidi text.
- The default is applied after the first org response with no user action. It is mitigated as above and meets 3.2.2 On Input. Make sure the default is also in the final confirm summary. `role-assign-dialog.tsx` does show name and slug there.
- Verify visually: `text-muted-foreground` for the slug and "Suspended" needs ≥ 4.5:1 on the popover and highlighted-row background (1.4.3). Also check focus visibility (2.4.7) on the trigger and on the cmdk highlighted row, and that the popover reflows at 400% zoom (1.4.10).
- Unchanged from before, so not re-audited: `UserPicker` and `PickList`. The comment about F1 applying only to them is correct.

## Follow-ups
- Add an axe/Playwright check on the Assign role dialog once PAN-023 lands. The Vitest tests should assert the input's accessible name, that the listbox has only option children, and the selected-option text.
- Verify with VoiceOver+Safari and NVDA+Firefox. cmdk's `aria-activedescendant` pattern differs between them, and DOM-based tests will not show this.

Files: /home/user/admin-pan/src/features/users/components/assign-pickers.tsx and /home/user/admin-pan/src/features/users/components/role-assign-dialog.tsx. Nothing was edited.

## Attempt 2

PAN-049 attempt 2 a11y review (WCAG 2.2 AA). I read the code and the e25495b diff. I did not run axe, a browser or a screen reader.

## 🔴 Blockers
None.

## 🟡 Should-fix
None.

## Attempt-1 items
All seven are resolved.
1. **Search input name** (`assign-pickers.tsx:467`): `<Command label='Search organizations'>` now fills cmdk's label. The `aria-label` on the input (L469) stays. Resolved. Still worth checking the computed name once in Chrome devtools.
2. **Non-option children inside the listbox** (L474-528): the forbidden, error and retry blocks, and the loading, searching, empty and "More than N" paragraphs, are now siblings of `CommandList`. `CommandList` renders only when there are items and holds only `CommandItem`s. Retry is a normal tabbable button inside the modal popover. Resolved.
3. **Chosen org not exposed** (L512-517): the Check icon is `aria-hidden`, and a `<span className='sr-only'>, selected</span>` sits next to it. Resolved. The optional initial highlight on the chosen org (`Command value`) was not adopted. That is fine.
4. **Status messages** (L364-386, L554): the always-mounted `role=status` region now announces "Searching organizations", "Loading organizations", "No organizations match" and "N organizations. Use arrow keys." These take precedence over the selection text. The in-list `role=status` attributes are gone. Resolved.
5. **Loading while the popover is closed** (L365-368): "Loading organizations" is announced when nothing is selected, the popover is closed, and the picker is not unavailable. The retry `role=alert` and forbidden panel (L548-553) are unchanged and still correct. Resolved. `aria-busy` on the trigger was optional and was not added.
6. **Dangling `aria-controls`**: removed from the trigger and the `listId` prop is gone. `aria-haspopup='listbox'` and `aria-expanded` remain (L442-443). Resolved.
7. **Generic list name** (L492): `CommandList label='Organizations'`. Resolved.

## Regressions
None found. The trigger name (label plus value), `aria-describedby` for the default note, error and reason, the `role=alert` error, `Popover modal`, and the sr-only "Selected by default" announcement are all intact. When the state message is empty, the selection text is still announced. The new test at `role-assign-dialog.test.tsx` covers the confirm step naming "Acme Corp (acme)" and sending one POST with that `org_id`. The loading test now asserts the `role=status` text.

## 🟢 Notes
- `assign-pickers.tsx:480-490`: while loading, searching, empty or in error, cmdk's `CommandInput` still carries `aria-controls` pointing at a `CommandList` that is not rendered. This is a dangling reference on a non-critical attribute. Screen readers ignore it, and axe usually does not flag it. No action needed.
- L379: "1 organizations" is a grammar slip when there is one result. It is cosmetic. Use `organization` when the count is 1.
- L379: this message and "Searching organizations" are announced on every debounce change. That is acceptable. Do not make the region `assertive`.
- Still to verify visually: contrast of `text-muted-foreground` on the highlighted row (1.4.3), focus visibility on the trigger and the cmdk row (2.4.7), and reflow at 400% zoom (1.4.10).

## Follow-ups
- When PAN-023 lands, add axe/Playwright coverage for the Assign role dialog, and test with VoiceOver+Safari and NVDA+Firefox.

Overall: PASS from the accessibility side. Nothing was edited.
