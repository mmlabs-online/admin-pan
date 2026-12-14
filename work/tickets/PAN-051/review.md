# Review — PAN-051

## Attempt 1 — 2026-12-14
Verdict: PASS

### Checks (run by reviewer)
- `pnpm format:check` — exit 0.
- `pnpm typecheck && pnpm lint` — exit 0 / exit 0.
- `pnpm api:types && git diff --exit-code src/api/schema.d.ts` — exit 0 (regenerated output equals the committed file).
- `PLAYWRIGHT_CHROMIUM_PATH=/opt/pw-browsers/chromium pnpm test` — exit 0, "Test Files 148 passed (148), Tests 1476 passed (1476)". The `app-permissions-tab.test.tsx` "130 app permissions" timeout the implementer reported did not happen in my full run. It is load-sensitive and not caused by this diff (impl-log's 1475 + 1 matches my 1476).
- `pnpm build` — exit 0.
- e2e — not required (no routing or auth-flow change).

### Acceptance criteria
- [x] Safe `admin_url` shows "Open admin panel" in the row and the sheet, with the host in the sheet. It opens in a new tab with `rel="noopener noreferrer"`, and the accessible name includes the key. Evidence: `admin-panel-link.tsx:25-46` (`target='_blank'`, `rel`, sr-only " for {key} (opens in a new tab)"), `app-detail-sheet.tsx:185-193`. Tests: `apps-table.test.tsx › shows Open admin panel for an app with a safe admin_url` and `app-detail-sheet.test.tsx › admin panel link: href, target, rel, name with app key, host`, both pass.
- [x] `null` gives no row action and "No admin panel". An unsafe value is plain text, never a link. Evidence: `AdminPanelLink` returns null when `safeAdminPanelHref` fails, and the sheet renders `<code>` (`app-detail-sheet.tsx:195-199`). Tests: `› no row action when admin_url is null or unsafe`, `› No admin panel when null`, `› unsafe admin_url is plain text, no anchor`. `safeAdminPanelHref` (`src/lib/safe-external-href.ts:26-40`) has unit tables for https, http only on localhost / 127.0.0.1, `javascript:`, `data:`, relative, protocol-relative and credentials.
- [x] A disabled app keeps the link and shows a "(app is disabled)" note. Tests: `› disabled app keeps the link and shows the note`, `› disabled app keeps the row action`.
- [x] The link needs only `admin:apps:read` (`apps-row-actions.tsx:39`, `Can action='apps.view'`). The URL input needs `apps.update` / `apps.register`, which map to `admin:apps:write` (`registry.ts:174-175`). The admin app gets no input (`app-form-dialog.tsx:162-167`). Tests: `› read-only caller sees the link`, `› URL input shown on create with apps.register`, `› no URL input for the admin app`, `› URL input hidden without apps.update` (see nit 1).
- [x] Create and edit set `admin_url`, and clearing sends `null`. Each 422 reason shows on the field with a linked error. 403 and the 409 on `origins` are handled. Evidence: `data.ts:156-159` and `app-form-dialog.tsx:247-248`. `errors.ts` maps the five 422 reasons and `origins/admin_url_origin_in_use`, which matches org-admin-api `rbac/service.py:162-186, 505-509, 628-639`. Tests: `app-form-dialog.test.tsx › create sends admin_url`, `› create without URL omits it`, `› edit sets admin_url`, `› edit clears with null (not "")`, `› edit with unchanged URL sends nothing`, `› 422 <reason> …` (it.each over 5, checks `aria-invalid` and `aria-describedby`), `› 409 admin_url_origin_in_use on origins`, `› 403 shows the forbidden panel`. Apps queries are still invalidated through the existing mutation hooks in `src/api/queries.ts`, unchanged, and their tests pass.
- [x] Types come from the regenerated schema. `schema.d.ts` is generated, the sync check above is clean, `App` derives `admin_url` from it with no hand-written type, and `data.test.ts › openapi snapshot › has admin_url on AppCreate, AppUpdate, AppRead` passes. The snapshot refresh replaced only fragments (same approach as PAN-034). The unrelated drift is recorded as a follow-up.

Ming verification after merge (from plan): with a local or hosted org-admin-api, set an admin URL on a real app whose origin is one of the app's origins. Open it from the row and from the sheet, and check that the admin app has no URL input.

### Issues
None.

### Rules (CLAUDE.md)
No violations found.
- R1: the URL is never built from origins.
- R2: generated types only, no new HTTP code.
- R4: link needs read, input needs write, 403 handled.
- R6: `href` only after the scheme/host check, `rel` is set, and an unsafe value renders through React escaping.
- R7: every changed `src` file is in the plan's file list. The `docs/spec-v1.md`, `work/backlog.md` and `work/org-admin-api-requests-*.md` changes come from earlier solo commits on this branch, not from this attempt.
- R8: checks are green.
- R10: labelled input, linked error, and the icon is `aria-hidden`.

### Blockers from review agents
None. `a11y-review.md` attempt 1 has no blockers. Its should-fix 2 (focus ring on the sheet link) is covered: `src/styles/index.css:9` applies `outline-ring/50` to every element, and the browser's default focus outline on `<a>` is not removed. Its should-fix 1 (visible new-tab hint) is listed under nits.

### Nits (do not block)
- `app-form-dialog.test.tsx › URL input hidden without apps.update` only shows that the edit and register entry points are gone for a read-only caller. It never renders the form and asserts that the input is missing. The `writeState !== 'denied'` branch therefore has no direct test.
- The new-tab warning is sr-only. Sighted users get only the external-link icon. A visible "(new tab)" or a `title` would help (a11y should-fix 1; AA is met).
- `safeAdminPanelHref` treats `http://localhost.` (trailing dot) as unsafe. This is harmless, because such a value then shows as plain text.

### Follow-ups (out of scope)
- Refresh the full `src/api/openapi.json` from org-admin-api main in its own ticket (CredentialIntrospection, `/app-credentials/introspect`, enum values, 412 ETag headers).
- `app-permissions-tab.test.tsx` "130 app permissions" can time out under full-suite load. Raise its timeout or make it lighter.
- Shared external-link component with a visible new-tab indicator, if a second use appears.
