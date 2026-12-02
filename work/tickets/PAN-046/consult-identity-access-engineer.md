## PAN-046 consult: identity and access (route guard, registry, nav, 403, read-only users)

The permission system is already in place: the registry, `RoutePermissionGuard`, `filterNavGroups` (which drives both the sidebar and the command menu), `Can`, `queryView`, `ForbiddenPanel`, the refetch of permissions after a 403, and the cache clear on auth change. PAN-046 should plug into these and build no new auth code. The biggest risk is not a guard question. It is whether the browser can read the `ETag` header across origins at all, which `If-Match` and the 412 handling depend on (Risk 1).

### Findings

1. **Registry.** `admin:bug-reports:read` and `admin:bug-reports:write` are already in `ADMIN_PERMISSIONS` (PAN-041). There is no route entry and no `ACTIONS` entry for them yet. The snapshot names these operations:
   - `GET /api/v1/bug-reports` and `GET /api/v1/bug-reports/{report_id}`: `x-permission: admin:bug-reports:read`
   - `PATCH /api/v1/bug-reports/{report_id}`: `admin:bug-reports:write`
   - None of them has `x-requires-super`, so `perm()` is correct and `superOf()` is not.
2. **Route coverage is enforced.** `ROUTE_PERMISSIONS ... satisfies Record<AuthenticatedRouteId, Requirement>`, so a new `/_authenticated/bug-reports/` route (and any child detail route) fails typecheck until it has a registry entry. `RoutePermissionGate` keys on the last matched route id and only special-cases `kind: 'permission'`.
3. **Nav.** `sidebarData` items take `permission: RP[...]`, and `useVisibleNavGroups()` feeds both `app-sidebar.tsx` and `command-menu.tsx`. One entry gates both.
4. **Fail-open is the design (ADR 0004 and its PAN-011b amendment).** A permission state of `unknown` (loading or any error on `/me/permissions`) shows everything, and the API is the gate. Today only `admin:*` holders have bug-report permissions (spec §5.8: seeded, granted to no role). In practice the screen is super-admin only, but the code must not assume that.
5. **403 plumbing.** Queries go through `queryView`, which checks error before data so stale rows are not shown after a revoke. The mutation cache already calls the permission refresher (403 → refetch `/me/permissions`, at most every 5 s) and `handleServerError`, unless `meta.handlesOwnErrors` is set.
6. **Contract details that matter for access.**
   - `reporter.email` is PII (`BugReportReporter`).
   - The list filters on `reporter_id` (a UUID), not on email, so nothing forces an email into a URL.
   - `release` comes from `ReleaseSummary`. Release screens are `admin:*` only (§5.9, PAN-048, not built yet).
   - The PATCH description says reopen keeps the note and `resolution_note: null` clears it. A blank note is 422.
7. **ETag is new ground for the client.** Nothing in `src/` reads `ETag` or sends `If-Match` yet (PAN-044 is still BACKLOG). `unwrap()` throws away the `Response`, and the client forces `mode: 'cors'` against `api.mmlabs.online`.

### Recommendations

**R4 / AC1: registry entries**
- Route: `'/_authenticated/bug-reports/': perm('admin:bug-reports:read', 'GET /api/v1/bug-reports')`.
- If detail is its own route (for example `bug-reports/$reportId`), add `perm('admin:bug-reports:read', 'GET /api/v1/bug-reports/{report_id}')`. Prefer the existing pattern instead: a detail sheet driven by an `id` search param (a UUID is fine in a URL; email is not). Then there is only one route entry.
- Actions:
  - `'bugReports.view'`: read, `GET …/{report_id}`
  - `'bugReports.markDone'`, `'bugReports.reopen'`, `'bugReports.editNote'`: all `perm('admin:bug-reports:write', 'PATCH /api/v1/bug-reports/{report_id}')`
  - Separate ids keep tests and copy clear; `registry.test.ts` will check each one against the snapshot automatically.
- Do not reuse `admin:*` for these actions. That would hide the controls from a future holder of `:write` who is not a super admin.

**AC1: nav**
- One sidebar item, for example under "Governance" or a new "Support" group, with `permission: RP['/_authenticated/bug-reports/']`.
- Add a `nav-filter.test.ts` case: read granted → visible; denied → hidden; unknown → visible.

**AC1 / AC7 (read-only user): hide or disable, following ADR 0004**
- Row menu actions (done or reopen in the table) are hidden when `:write` is denied. If every item in a row menu is denied, hide the menu trigger.
- In the detail view, Mark done / Reopen / Edit note are disabled (`Can disable`), with the visible reason "Requires admin:bug-reports:write". The note itself still shows as read-only plain text.
- Test the read-only user explicitly:
  - The source grants only `:read`: controls are disabled or hidden, and data still renders.
  - The source is `unknown`: controls are enabled, and a mocked `PATCH` 403 `permission_denied` is shown.

**AC1 / AC5: 403 handling**
- List and detail queries render through `queryView` + `ForbiddenPanel`, not a generic error state.
- The done/reopen/note dialogs set `meta: { handlesOwnErrors: true }` and show `ForbiddenPanel variant='inline'`. On a 403 the dialog stays open and the typed note is kept (same rule as for 412).
- The global refresher already refetches permissions after the 403, so the controls become disabled on their own. Do not add a "learned denial" (owner rule, ADR 0004). Never show the server `message`; `required` is shown only through the pattern check in `forbiddenCopy`.

**AC5 / R9: If-Match**
- Add a function in `src/api/` that returns `{ data, etag }` for `GET …/{report_id}` and takes `etag` for `PATCH`. Do not read headers in feature code (R2).
- Keep the ETag in query data, not in a module variable, so `clearOnAuthChange` clears it too.
- If no ETag could be read, do not send an unconditional PATCH. Disable the write and show an error, or re-fetch. Otherwise lost-update protection silently disappears (see Risk 1).

**Cross-links (R4): the reporter, org, app and release data come from other resources**
- Reporter → user detail needs `admin:users:read`. Org → `admin:organizations:read`. Release → the PAN-048 route, which is `admin:*`.
- Render each as a link only when the target's route requirement is not `denied`; otherwise plain text.
- Until PAN-048 exists, the release is plain text: version plus a "guess" label for `inferred`, and "release deleted" for `reported`/`inferred` with `release: null`.
- Never build a link with the email in it (R5).

**AC2: filter options**
- The app filter's choices would come from `GET /api/v1/apps`, which needs `admin:apps:read`. A bug-reports-only reader would get a 403 on the picker.
- When that query is forbidden or denied, the filter must degrade (for example, fall back to the `app_key` values seen in the page, or a constrained text input matching `^[a-z][a-z0-9-]{1,31}$`). It must not blank the page or show a full-page 403.
- `release_id` arrives in the URL from the PAN-048 links (Q15). Validate it as a UUID in the route search schema. Show it as a removable chip using `release.version` from the result rows when available; do not call the release API to resolve it.

**R5: PII**
- Email may appear only in the rendered DOM.
- Keep it out of search params, query keys, `document.title`, toast and `role=status` text (announce "Report marked done", not the reporter's address), and any console or error-reporting path.
- Add a test asserting `location.search` never contains `@` after using the filters and opening a detail.

### Risks

1. **CORS and the ETag header (blocks AC5).** The API is cross-origin, and the browser hides `ETag` unless org-admin-api sends `Access-Control-Expose-Headers: ETag`. The 412 response "carries the current ETag" too. If the header is not exposed, `If-Match` cannot work, and because `If-Match` is optional on the API, a naive client falls back to unconditional writes (lost updates). This cannot be verified from this repo. Check it against a local org-admin-api before IMPLEMENT, and if it is missing, file a follow-up there.
2. **Per-app admins (owner note, spec §5.8 Q16).** Anyone with `admin:bug-reports:read` sees every app's reports. There must be no client-side filtering by "my apps" presented as access control, and no copy suggesting per-app scoping. If someone grants `:read` to an app's admins as a stopgap, that is a cross-tenant data leak the UI cannot prevent. Name this in the plan as out of scope and API-owned.
3. **Fail-open window.** While `/me/permissions` is loading or failing, read-only users see enabled write controls. This is intended. It is safe only if every write path handles a 403 inline and keeps the typed note; the tests in AC7 must cover the `unknown` source, not only `granted`/`denied`.
4. **PII in memory.** The list and detail are `no-store` on the API, but TanStack Query keeps them in memory until the auth change clears it. Do not add any persister, and do not put report data into the zustand stores.
5. **Release links to screens a reader cannot open.** Linking a release for non-super users produces a 403 panel when clicked. Gate the link as above.

### Open questions

1. Does org-admin-api send `Access-Control-Expose-Headers: ETag` on the bug-report GET, PATCH and 412 responses? If not: follow-up ticket there, and is PAN-046 blocked or shipped with writes disabled?
2. Where does the 412 carry the current ETag (header only, or also in `error.details`)? If only in the header, the same CORS question applies. The plan's "offer reload" can re-GET instead, which avoids depending on it.
3. Detail as its own route or as a sheet with `?id=`? This decides one or two `ROUTE_PERMISSIONS` entries and how a 403 or 404 on deep links behaves. Recommendation: a sheet with `?id=`.
4. Which nav group, and the label language (spec §8 Q3)?
5. App filter for a reader without `admin:apps:read`: is a constrained text input acceptable, or should the filter be hidden?

Relevant files:
- /home/user/admin-pan/work/tickets/PAN-046/ticket.md
- /home/user/admin-pan/docs/spec-v1.md (§5.8, §5.9, Q16)
- /home/user/admin-pan/src/lib/permissions/registry.ts
- /home/user/admin-pan/src/lib/permissions/registry.test.ts
- /home/user/admin-pan/src/components/permissions/route-permission-guard.tsx
- /home/user/admin-pan/src/components/permissions/can.tsx
- /home/user/admin-pan/src/components/layout/data/sidebar-data.ts
- /home/user/admin-pan/src/components/layout/nav-filter.ts
- /home/user/admin-pan/src/lib/forbidden.ts
- /home/user/admin-pan/src/lib/query-view.ts
- /home/user/admin-pan/src/lib/query-client.ts
- /home/user/admin-pan/src/context/permission-provider.tsx
- /home/user/admin-pan/src/api/client.ts (`unwrap` discards headers; ETag support needed here)
- /home/user/admin-pan/src/api/openapi.json (bug-reports operations at lines 17689-18260; schemas at 1499-1848)
- /home/user/admin-pan/docs/adr/0004-permission-mirroring-and-403-handling.md
