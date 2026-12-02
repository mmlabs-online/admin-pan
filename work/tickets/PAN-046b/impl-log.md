## Attempt 1 — 2026-12-02

### Files touched
| File | Required because |
|---|---|
| `src/api/etag.ts`, `etag.test.ts`, `index.ts` | One place that parses ETags and builds `If-Match` (R2, AC2) |
| `src/api/openapi-snapshot.test.ts` | Pins the ETag response header on GET/PATCH |
| `src/test-utils/api.ts` | `json()` takes extra headers (additive) |
| `src/lib/permissions/registry.ts` | `bugReports.markDone/reopen/editNote` (R4) |
| `src/features/bug-reports/api/queries.ts`, `queries.test.ts` -> `.tsx` | Detail returns `{report, etag}`; `useUpdateBugReportMutation`. Test file renamed to `.tsx` because the hook tests use JSX |
| `src/features/bug-reports/data/note-schema.ts`, `errors.ts` + tests | Note rules (code points, controls), fixed-copy error mapping |
| `components/bug-report-actions.tsx`, `bug-report-status-dialog.tsx` | Mark done / Reopen with confirmation, captured ETag, 412 Reload |
| `components/bug-report-note.tsx`, `use-note-edit-session.ts` | Note edit/clear; session hook in its own file (react-refresh lint rule) |
| `components/bug-report-detail-sheet.tsx` | Wires the above, status region, Escape/outside guard, loading `role=status` |
| `components/*.test.tsx` | Dialog, note and sheet tests |
| `docs/adr/0009-if-match-and-etag.md` | Decision record |

### Tests added / changed
- `src/api/etag.test.ts` (parse, unwrapWithEtag, ifMatchHeader); `openapi-snapshot.test.ts › bug report GET and PATCH 200 declare an ETag header`
- `data/note-schema.test.ts`, `data/errors.test.ts`
- `api/queries.test.tsx`: detail `{report, etag}`; exact If-Match and body; null/`*`/weak etag sends nothing; success cache + invalidation; PATCH without ETag stores null; cleared cache mid-flight; 412 no invalidation, 404/503 invalidate
- `bug-report-status-dialog.test.tsx`: copy, cancel, success + focus, reopen, held PATCH, captured ETag, 412 + Reload, 404, 503, 403
- `bug-report-note.test.tsx`: add/save/announce, validation, emoji limits, clear confirm, 412 + latest note, stale banner, 422, 403, plain-text rendering
- `bug-report-detail-sheet.test.tsx`: slice-1 note test replaced by read-only user test; unknown+403; missing/weak ETag; done then note ETag chain; editing disables Mark done + Escape guard; PII; loading status

### Checks (actual output summary)
- pnpm typecheck: clean
- pnpm lint: clean (0 errors, 0 warnings)
- pnpm format:check: all files formatted
- pnpm test: 138 files, 1278 tests passed
- pnpm build: built OK
- pnpm e2e: not planned

### Out-of-plan files
- `src/features/bug-reports/components/test-fixtures.tsx` — shared stateful fake API + sheet harness for the three new test files (test support only).
- `src/features/bug-reports/components/use-note-edit-session.ts` — hook split from `bug-report-note.tsx` to satisfy `react-refresh/only-export-components`.

### Deviations from plan (smaller)
- The note draft uses `useState` instead of react-hook-form; validation runs `noteSchema.safeParse` on submit.
- Stale detection is derived (no effect) in the session hook.
- Not written as separate tests: "no-op 200 announced", "failed background refetch keeps the draft", "base ETag captured at Edit note" and the refresher-with-`createQueryClient` test; their behaviour follows from the covered paths but is not asserted.

### Manual step (before release)
Against the deployed API, confirm in a real browser that `GET /api/v1/bug-reports/{id}` exposes a strong `ETag` through Cloudflare (see ADR 0009). `fakeApi` cannot test this.

### Follow-ups (noticed, not done)
- admin-pan: discard-draft confirmation when the sheet is closed with a dirty note.
- admin-pan: lift `isUnknownOutcome` from `features/apps/data/errors.ts` to `src/lib/`.
- org-admin-api: treat a present-but-blank `If-Match` as 412/428 instead of unconditional; list `ETag` in the 412 OpenAPI headers.
- deployment/org-admin-api: Cloudflare "Respect Strong ETags" or `Cache-Control: no-transform` on versioned resources.

### Scope self-check
- Could the diff be smaller? No further without dropping planned behaviour.
- Diff size: see `git show --stat`.

## Attempt 2 (REWORK)

### Fixed
- a11y 🔴 (note validation error not announced, focus not moved): the error `<p>` in `bug-report-note.tsx` now has `role='alert'`. Focus moves to the textarea after a client-side `noteSchema` failure and after a server `invalid` (422) result.
- Reviewer Issue 2: new `it.each` test in `bug-report-detail-sheet.test.tsx` checks PII markers (`NAME-MARKER`, `alice@example.com`, `NOTE-MARKER`) across success, 412, 403 and 404 of Mark done. It covers status, alert, dialog titles, toasts and `document.title`.
- appsec 🟡 #2 (status dialog refetch while open): already covered by `bug-report-status-dialog.test.tsx › sends the ETag captured at open, not a later one`. Added nothing.

### Tests added / changed
- `bug-report-note.test.tsx`: the blank-draft test and the 422 test now assert the `role=alert` text and that the textarea has focus.
- `bug-report-detail-sheet.test.tsx`: PII `it.each` over 4 outcomes.

### Not done (non-blocking, left as follow-ups)
- Reviewer Issue 1 (three extra note tests), and the a11y 🟡 items 3-7.

### Checks
- pnpm typecheck: clean
- pnpm lint: clean
- pnpm format:check: clean
- pnpm test: 138 files, 1282 tests passed
- pnpm build: OK
