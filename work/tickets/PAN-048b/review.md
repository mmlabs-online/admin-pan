## Attempt 1 — 2026-12-03
Verdict: PASS

### Checks (run by reviewer)
- `pnpm format:check` — exit 0, "All matched files use Prettier code style!"
- `pnpm typecheck && pnpm lint` — exit 0 / exit 0, no lint output.
- `pnpm api:types && git diff --exit-code src/api/schema.d.ts` — exit 0, schema unchanged.
- `pnpm test` (PLAYWRIGHT_CHROMIUM_PATH=/opt/pw-browsers/chromium) — exit 0, "Test Files 148 passed (148) / Tests 1400 passed (1400)"; matches impl-log.
- `pnpm build` — exit 0, "built in 1.15s".
- e2e — not required (no routing / auth-flow change, plan lists no e2e).

### Acceptance criteria
- [x] AC1 Delete only in the detail sheet, gated on `admin:*`, 403 inline — evidence: `src/lib/permissions/registry.ts:270` (`releases.delete` → `perm('admin:*', 'DELETE /api/v1/releases/{release_id}')`, pinned by registry.test.ts, green); `release-detail-sheet.tsx` `<Can action='releases.delete'>` inside `DetailBody` only (absent while loading/failed/gone/403); tests `release-detail-sheet.test.tsx › Delete button: shown with admin:*, hidden without it`, `› no Delete button while the detail is loading or failed`, `releases-table.test.tsx › the page has no Delete button outside the detail sheet`, `release-delete-dialog.test.tsx › 403 on DELETE shows the inline forbidden panel…` — all pass.
- [x] AC2 Confirmation names app/env/version, recreate + bug-report sentences, not optimistic — evidence: `release-delete-dialog.tsx` desc; tests `› confirmation names app, environment and version…`, `› not optimistic: while DELETE is held…`, `› double click on Delete sends exactly one DELETE…, without If-Match`, `› the label is the value at open…` — pass. No `onMutate` in `useDeleteReleaseMutation`.
- [x] AC3 Invalidation, sheet closes, announced — evidence: `queries.ts` `invalidate()` (lists, lives, `bugReportsKeys.all`; never `releasesKeys.all`/details, per D2), detail removed after unmount in `index.tsx` `useEffect([search.release])`; tests `› success: invalidates releases list and live and bug-reports, never releases detail…` and `releases-table.test.tsx › delete from the sheet: the sheet closes…, focus lands on the "All releases" heading` (detail GET exactly once, no "no longer exists") — pass. Announcement = sonner toast.
- [x] AC4 404 = already deleted; other errors fixed copy — evidence: `mutationFn` maps `isApiError(e, 404)` → `'already_deleted'`; `data/errors.ts` uses no `fallback()` and never reads `error.message`; tests `› 404: treated as deleted…`, `› 500 with markup in message…`, `› 422: fixed "refused" copy…`, `errors.test.ts` (4 branches, asserts no "SERVER TEXT") — pass.
- [x] AC5 Tests for confirm, cancel (no request), 404, 403, 5xx, not optimistic, invalidation — all present and green (see above, plus `› Cancel sends no request and returns focus to the Delete button`).

### Security consult recommendations
- Fixed error copy (finding 5 / D1): honoured — `releaseDeleteError` returns fixed strings only; markup-in-500 test asserts no API text and no `img`.
- No If-Match (finding 1): honoured — DELETE sends only path param; test asserts no `if-match` header.
- Snapshot at open: honoured — `setConfirm({ id, app_key, environment, version })` on click; dialog uses `target` for copy and DELETE id; refetch test proves label stability.
- Close-before-remove ordering: honoured — `onDeleted` clears `release` in the URL first; `removeQueries(detail(id), exact)` runs in an effect after `search.release` changes; page test proves no flash and a single detail GET.
- R4: `Can` gate + inline `ForbiddenPanel`; `meta.handlesOwnErrors` keeps the permission refresher on 403.
- R5: no logging of error bodies; toasts name only app/env/version.
- R6: all labels are text nodes, version via `toPlainLabel` + `<bdi>`, no HTML sinks.
- R9: confirmation names target, `inFlight` ref + ConfirmDialog block double submit and dismissal while pending, `retry: false`, invalidation on success and on unknown outcome (dialog stays open).
- Consult's "disabled while loading" is implemented as "absent" (the button only renders in `DetailBody`) — stricter, acceptable, matches plan.

### Issues
None.

### Scope
All changed product files are in the plan's file list. `work/backlog.md`, `work/tickets/PAN-048/ticket.md`, `work/tickets/PAN-048b/*` are orchestrator workflow files. No High path touched.

### Rules (CLAUDE.md)
No violations found (R2: HTTP only via injected `ApiClient`; R4, R5, R6, R9, R10 as above).

### Blockers from review agents
None (to be filled by the orchestrator if `a11y-review.md` reports any).

### Nits (do not block)
- `release-detail-sheet.tsx` Cancel path refocuses the Delete button with `setTimeout(…, 0)` (Radix did not restore focus inside the nested Sheet); works and is tested, but a timer-based focus is fragile. Consider `onCloseAutoFocus` on the dialog content if ConfirmDialog ever exposes it.
- `release-delete-dialog.test.tsx` duplicates `show()` from the sheet test (noted in impl-log); a shared test helper in `test-fixtures` would remove it.
- `ReleaseDetailSheet` `onDeleted` prop is optional; without it a successful delete leaves the sheet open on stale data. Only the page uses the sheet today, so harmless.

### Follow-ups (out of scope)
- UX: warn in the confirmation when the target is the current "Live now" release (security consult Q3).
- org-admin-api: document whether a retried CI `PUT /apps/{key}/releases/{env}/{version}` after a delete creates a new row (security consult Q2).
