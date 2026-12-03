# PAN-049: Organization picker in the Assign role dialog becomes a searchable select with a pre-selected organization

| Field | Value |
|---|---|
| State | IN_PROGRESS |
| Priority | P2 |
| Size | M |
| Areas | ui, ux, security, a11y |
| Gate | none |
| Depends on | PAN-015c |
| Needs Ming | — |
| Attempts | 0 |
| Created | 2026-12-03 |
| Claimed by | claude@2026-12-03T10:28Z |
| PR | — |

## Goal
When staff assign a role scoped to one organization, they should pick the organization from a select box that already lists organizations, can be filtered by typing, and has one organization chosen by default, instead of typing a term and pressing Search before anything can be chosen.

## Scope reference
`docs/spec-v1.md` §5.2 single-user role assignment (PAN-015c: app → role → scope (app-wide or one org) → optional expiry); §5.2.2 item 3 (the bulk dialog, PAN-039, reuses this form). Owner request 2026-12-03 (screenshot of "Assign a role to …": "list ORG nên làm dạng selectbox có cho search. default 1 option được chọn chứ k cần search rồi mới chọn").

## Scope
- The "Find an organization" text field + Search button (`OrgPicker` / `PickList` in `src/features/users/components/assign-pickers.tsx`) becomes a searchable select (combobox, e.g. shadcn `Popover` + `Command`) used when Scope = "One organization".
- On open it lists organizations from `GET /api/v1/organizations` (`sort=name`, `limit` ≤ 100); typing filters through the API `q` parameter (debounced), not by loading every organization.
- One organization is pre-selected by default, so the form can be submitted without opening the select.

## Out of scope
- The user picker and other pickers in the dialog.
- The bulk assign dialog (PAN-039); it inherits the picker when it reuses this form.
- Any API change.

## Acceptance criteria
- [ ] With Scope = "One organization", the organization control is a labelled select box that shows organizations without pressing Search; typing filters the list via the API `q` parameter; loading, empty, error and 403 states are shown.
- [ ] One organization is selected by default (rule decided at PLAN, see open question); the selected organization's name and slug are visible, and Grant role is enabled once app and role are chosen.
- [ ] The confirmation / grant request uses the organization shown as selected; changing the app or the search text never silently changes the selection to a different organization without it being visible.
- [ ] Keyboard and screen reader: opens and selects with the keyboard, the selection is announced, focus returns to the trigger, errors are linked (R10).
- [ ] Tests: default selection, search filters (request `q` sent), select another org, request body carries the chosen `org_id`, empty/error/403 states.

## Technical notes
- Files: `src/features/users/components/assign-pickers.tsx`, `role-assign-dialog.tsx`, `role-assign-dialog.test.tsx`, possibly `src/features/users/api/queries.ts` (`orgPickerQueryOptions`).
- **Owner decision 2026-12-03 (option b):** this overrides the appsec F1 "explicit selection" rule (`PickList`: "a search never picks anything") for this picker. Assigning a role is access-changing (R9): the pre-selected organization must be clearly visible before Grant role, and the security consult should state how to keep a wrong-org grant unlikely.
- Open question for the plan: which organization is pre-selected — the first by name, the only one when the list has exactly one, or another rule (e.g. the first organization the user already belongs to).
- Risks: an org list larger than one page (100) must still be reachable by search; a stale response for an old search term must not replace the selection.

## Test plan
- Unit / component: the acceptance-criteria tests above in `role-assign-dialog.test.tsx`.
- Manual: assign a role with Scope = One organization on production, with the default org and with a searched org.

## Notes / answers from Ming
- 2026-12-03 (owner): chose option (b): searchable select with one organization pre-selected, accepting the change to the appsec F1 explicit-selection rule for this picker.

## Handoff
