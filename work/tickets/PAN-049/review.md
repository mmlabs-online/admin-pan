## Attempt 1 — 2026-12-03
Verdict: REWORK

### Checks (run by reviewer)
- `pnpm format:check` — exit 0, "All matched files use Prettier code style!"
- `pnpm typecheck` — exit 0 (`tsc -b`, no output)
- `pnpm lint` — exit 0 (no findings)
- `pnpm api:types && git diff --exit-code src/api/schema.d.ts` — exit 0, schema unchanged
- `pnpm test` (PLAYWRIGHT_CHROMIUM_PATH=/opt/pw-browsers/chromium) — exit 0, "Test Files 148 passed (148) / Tests 1419 passed (1419)". This matches impl-log.
- `pnpm build` — exit 0, "built in 1.43s"
- e2e — not required (no routing or auth-flow change, and the plan lists no e2e)

### Acceptance criteria
- [x] AC1: labelled select that lists orgs without Search; typing filters via `q`; loading, empty, error and 403 states. Evidence: role-assign-dialog.test.tsx:279 (first request has no q, sort=name, limit=50, no Search button), :363 (debounced q), :442 (Searching…), :470 (loading), :490 (error + Retry), :516 (403 inline), :537 (organizations.view denied), :995 (more than 50), :1157 (empty); queries.test.tsx (limit 50, undefined q sends no q).
- [x] AC2: default selected; name and slug visible; Grant enabled. Evidence: tests :257, :298 (trigger, note linked via accessible description, summary "Acme Corp (acme)", submit enabled) and :316 (suspended skipped).
- [ ] AC3: the confirmation and the grant request use the org shown as selected; neither an app change nor search text silently changes it. The grant request, search and app-change parts are covered: :328 (POST carries the default org_id), :340 (another org), :386 (Escape keeps the selection), :405 (late response), :129 (app change resets scope), :758 (unknown_org clears the selection and does not re-default). The **confirmation** part has no test. See Issue 1.
- [x] AC4: keyboard and screen reader. Evidence: :1178 (Enter opens, ArrowDown + Enter selects, focus goes back to the trigger, status announces the selection), :1195 (Escape closes only the popover), :1157 (linked error, focus). The a11y auditor's 🟡 items are in a11y-review.md.
- [ ] AC5: tests. Every listed category is present except the plan's "privileged role + org scope: confirm step names the org with its slug" (Issue 1).

Scope: every changed source file is in the plan's file list. `work/decisions.md` (D1), `work/backlog.md` and `work/tickets/PAN-037/ticket.md` are orchestrator commits (plan A8 and the board), not implementer changes.

### Issues
#### Issue 1 — 🔴 blocker — missing test for the wrong-org mitigation (R8, R9, AC3)
- **Where**: `src/features/users/components/role-assign-dialog.test.tsx`. The test is absent. The plan lists it in "Tests to write" as "privileged role + org scope: confirm step names the org with its slug" (extends L386 of the old file), and Wrong-org mitigation #2 depends on it.
- **Expected**: A test where a privileged role in an org-mode app (calechip) with Scope = One organization reaches the confirm step. The confirm step names the org (`Acme Corp (acme)` by default), and Confirm sends one POST with that `org_id`.
- **Actual**: The test was skipped with the reason "no privileged role in the calechip fixtures". That reason does not hold. `assignmentsServer({ over })` can serve any role list, and the test at :166 already does this (it overrides `/api/v1/apps/stoktok/role-definitions` with `privileged: i === 0`). The code does reuse the same `summary` node in the confirm phase (role-assign-dialog.tsx:340). However, this is the highest-impact wrong-org path (an admin-level role granted in an org that was picked by default), and no security consult ran. So the plan's mitigation needs its own test, not only a code reading.
- **Fix instruction**: Add the test in the `RoleAssignDialog, user fixed` block. Use `assignmentsServer({ over: (req) => path(req) === '/api/v1/apps/calechip/role-definitions' ? json(pageOf([role('calechip', <uuid>, 'operator', { privileged: true })], limit, offset)) : undefined })`. Alternatively, add the `orgs`/`roles` option the fixture already supports. Then:
  1. Choose App = Calechip, choose that role and select One organization. Wait for the trigger to show `Acme Corp`.
  2. Click `Review grant`. Assert that the confirm dialog text matches `/Acme Corp \(acme\)/` and that no POST was sent.
  3. Click `Grant role`. Assert exactly one POST whose body includes `org_id: ACME.id`.
  4. Optional: pick Globex before Review and assert that the confirm step shows `Globex Inc (globex)`.

  Do not change product code for this.

### Rules (CLAUDE.md)
I found no violations. I checked these rules myself, since no security consult ran:
- R1/R2: only `orgPickerQueryOptions` on the `src/api` client, with types from `components['schemas']`. A blank `q` is never sent (queries.ts:230), which respects the API's 422.
- R4: `organizations.view` gates the picker (disabled trigger with the reason). A 403 is shown inline both in the list and under the trigger (assign-pickers.tsx `showInline`). App-wide still works.
- R5: no emails or tokens are added to URLs or logs. The org query carries only name/slug search text.
- R6: names and slugs render as text in `<bdi>`, and announcements go through `toPlainLabel`. There are no HTML sinks (test :1212).
- R9: the grant is not optimistic and the existing invalidation is unchanged. D1 (the owner overrides F1 for this picker only) is followed. `PickList`/`UserPicker` keep the explicit-selection rule unchanged. The mitigations are in place:
  - a visible default note linked by `aria-describedby`;
  - name + slug on the trigger and in the summary;
  - the default is the first active org only;
  - the default is not applied after the list is opened (`touched`), after a refetch (`applied`), during a search (`term === undefined`) or after unknown_org (`orgDefaultAllowed=false`);
  - search results never change the selection (per-term key, no placeholder data, "Searching…" hides stale rows);
  - an app change resets to App-wide.

### Blockers from review agents
None. a11y-review.md attempt 1 has no 🔴. Its 🟡 items are: the cmdk input label, state nodes inside `role=listbox`, the chosen option not exposed, result-count announcements, and closed-popover loading. The implementer should address them in this rework if they are cheap, especially passing `label='Search organizations'` to `<Command>`.

### Nits (do not block)
- 💭 After a 422 `unknown_org`, the picker's cached unfiltered list (global staleTime 10s, src/lib/query-client.ts:45) still holds the deleted org. If the user switches to App-wide and back to One organization within that window, the default is that same deleted org again. The API rejects it again, so this is never a wrong-org grant. Invalidating `['organizations','picker']` in the unknown_org branch (role-assign-dialog.tsx:228) would avoid the loop.
- 💭 impl-log says the debounce tests use real timers rather than the planned fake timers. That is acceptable: the tests assert a single request with `q`.
- 💭 The board (`work/backlog.md`) and the PAN-037 state were edited on this branch, but CLAUDE.md says the board changes only on main. This is an orchestrator note, not an implementer issue.

### Follow-ups (out of scope)
- PAN-039: the bulk confirm must name the org (name + slug) and the user count.
- `org-admin-api: list a user's organization memberships` (for a better default, A1), if Ming wants it.
- Ming verification after merge (from plan): on production, assign with Scope = One organization once with the default org and once with a searched org, and check the org in the user's access. In the PR, confirm A1 (default rule), A2 (no extra confirm for non-privileged org grants) and A3 (page size 50).
