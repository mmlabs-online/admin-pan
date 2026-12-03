## Attempt 1 — 2026-12-03

### Files touched
| File | Required because |
|---|---|
| src/features/users/components/assign-pickers.tsx | `OrgPicker` rewritten as a Popover + Command combobox with debounced `q`, default pre-selection, notes, live region; `PickList`/`UserPicker` untouched except the F1 comment scope |
| src/features/users/components/role-assign-dialog.tsx | new `OrgPicker` props, `orgIsDefault`/`orgDefaultAllowed`, clear on `unknown_org`, name+slug in summary, button ref, permission text no longer says "Searching" |
| src/features/users/api/queries.ts | `orgPickerQueryOptions(q?)` omits empty `q`; `ORG_PICKER_PAGE_SIZE = 50` |
| src/features/users/api/queries.test.tsx | limit 50 / sort; undefined-q test |
| src/features/users/components/assignment-test-data.ts | fake org list: 422 on blank `q`, name sort; `GLOBEX`, `AARDVARK` fixtures |
| src/features/users/components/role-assign-dialog.test.tsx | old org-picker tests rewritten for the combobox, new tests added |

### Tests added / changed
- queries.test.tsx › orgPickerQueryOptions (limit 50, sort=name); orgPickerQueryOptions(undefined) sends no q
- role-assign-dialog.test.tsx › org_mode required (default, App-wide clears); org combobox first request; default pre-selected with note and summary; default skips suspended; POST carries default org_id; choosing another org; typing sends one debounced q request; Escape keeps selection and clears text; late response ignored; "Searching…"; "Loading organizations…"; error + Retry; 403 inline; organizations.view denied; more than 50 matches; empty list + linked "Choose an organization."; keyboard flow; Escape closes only the popover; bidi/markup as text; 422 unknown_org clears selection without re-default; changing the app resets scope and the default shows again.
- Not written: "privileged role + org scope: confirm step names the org with its slug". No privileged role in the calechip fixtures (the only org_mode app), and the summary is shared by the form and confirm phases (covered by the summary assertions).
- Debounce tests use real timers (typed input, one request with q asserted), not fake timers.

### Checks (actual output summary)
- typecheck: pass
- lint: pass (0 errors, 0 warnings)
- format:check: pass
- api:types + git diff schema.d.ts: clean
- test: `pnpm test` full, 148 files passed, 1419 tests passed
- build: built OK

### Out-of-plan files
None.

### Follow-ups (noticed, not done)
- PAN-039: bulk confirm must name the org and user count.
- Optional org-admin-api: user memberships endpoint for a better default.
- Add a privileged org-mode fixture to test the confirm step with an org.

### Scope self-check
- Could the diff be smaller? No; the combobox and its tests are the ticket.
- Diff size: see `git diff --stat`.

## Attempt 2 (REWORK) — 2026-12-03

### Files touched
| File | Required because |
|---|---|
| src/features/users/components/assign-pickers.tsx | a11y 🟡: `label` on `<Command>`/`<CommandList>`; state nodes and Retry moved out of the listbox (CommandList renders only with items); chosen option has sr-only ", selected"; result count / loading / searching / empty announced in the always-mounted status region; `aria-controls` and `listId` removed; in-list `role=status` dropped |
| src/features/users/components/role-assign-dialog.test.tsx | Issue 1: new test "privileged role + One organization: confirm step names the org with its slug" (no POST before confirm, one POST with org_id ACME.id); loading test now asserts the visible text and the announced status |

### Checks
- typecheck, lint, format:check, build: exit 0
- `pnpm test` (full): 148 files passed, 1420 tests passed

### Out-of-plan files
None.

### Follow-ups
- Not done: optional `aria-busy` on trigger; optional initial cmdk highlight on the selected org; invalidating the org picker cache on unknown_org (review nit).

### Scope self-check
Only planned files; no product change for Issue 1.
