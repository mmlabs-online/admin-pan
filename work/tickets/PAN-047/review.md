## Attempt 1 — 2026-12-02
Verdict: REWORK

### Checks (run by reviewer)
- pnpm typecheck: `tsc -b` exit 0
- pnpm lint: `eslint .` exit 0
- pnpm format:check: "All matched files use Prettier code style!" exit 0
- pnpm test (PLAYWRIGHT_CHROMIUM_PATH=/opt/pw-browsers/chromium):
  - Full run 1: Test Files 140 passed (140), Tests 1333 passed (1333), exit 0.
  - Full run 2: **Test Files 1 failed | 139 passed (140), Tests 1 failed | 1332 passed (1333), exit 1.** Failing test: `bug-report-attachments.test.tsx > BugReportAttachments > revokes the previous URL when another attachment is opened` (`:152` `expect(u.revoked.sort()).toEqual([...u.created].sort())`). It expected 2 revoked URLs and got 1: the second blob URL was never revoked. This is very likely the "unidentified failure" from impl-log.
  - Targeted runs (`src/features/bug-reports src/api src/lib/format.test.ts`, 5 times): 22 files / 281 tests passed each time. So the failure is timing-dependent, not deterministic. See Issue 1.
- pnpm build: built OK, exit 0
- pnpm e2e (if planned): not planned
- scripts/smoke-image.sh: not run (no Docker daemon). `bash -n` OK. Checked by reading it: `expected_csp`, with `$API` = `https://api.mmlabs.online` substituted, matches `nginx/security-headers.conf:1` (with `@API_ORIGIN@` rendered as the Dockerfile does at `Dockerfile:31`) byte for byte. `header_value` strips `\r`, so the equality check works. The `blob:` count check is correct. CI job `image` (`ci.yml:92`) and `release.yml:119` both pass an origin, so the expected string holds.

### Acceptance criteria
- [x] 1 Type and size shown; nothing downloaded until asked. Evidence: `bug-report-attachments.test.tsx › lists type and size … sends no content request before a click` passes. The existing `bug-report-detail-sheet.test.tsx` "no image request" test is still green.
- [ ] 2 Fetched with Bearer through `src/api/`; `blob:` in `<img>` only; URL revoked when the image or sheet closes; no token in URL. FAILED, see Issue 1. The rest of this criterion has evidence: `attachments.test.ts › sends one GET through bearerFetch with Authorization: Bearer, the image Accept header, and no query string`; the `<img src>` is the only use of the URL (no `href`/`download`/`window.open` in `bug-report-attachments.tsx` or `use-attachment-viewer.ts`); the Hide/unmount/rerender revoke tests pass. However, a URL created just before the sheet closes or the component unmounts is leaked.
- [x] 3 Only PNG/JPEG/WebP/GIF. Evidence: `attachments.ts:288-317`. The metadata type, response type and magic bytes must all agree, the length must match, and the Blob is rebuilt with the constant type. Tests: `attachments.test.ts › refuses …` (metadata, mismatch, magic bytes, SVG, HTML, length, ids, size cap); `client.test.ts › text/html and image/svg+xml 200 on the content path are still invalid_response`, `› a non-JSON 200 on any other path is still invalid_response`; component `unsupported metadata type …` and `refused response …`. All pass.
- [x] 4 404 maps to "Attachment unavailable"; 503 `attachment_storage_unavailable` offers Retry; 403 is handled. Evidence: `errors.ts` `attachmentError`; tests `404 attachment_unavailable/not_found …`, `503 … Retry sends a second request and shows the image`, `503 retryable:false still offers Retry …`, `403 shows the inline forbidden panel`, `errors.test.ts › attachmentError …` (also checks that server text never leaks). All pass.
- [x] 5 CSP `img-src` gains `blob:` only; smoke asserts it. Evidence: `git diff nginx/security-headers.conf` changes the one token `data:;` to `data: blob:;`; `docs/deploy.md:57` matches; smoke-script checks reviewed as described above.
- [x] 6 Text alternative; labelled, keyboard-reachable controls. Evidence: the alt text is built only from our own index, type and size; one toggle button keeps its accessible name in step with its state and carries `aria-expanded`/`aria-controls`. Test `keyboard: Tab reaches the toggle, Enter opens … Space hides; focus stays on the toggle` and `loading is role=status` pass. Error text is `role=alert`.
- [ ] 7 Tests cover load on click, the states above and blob URL revocation. FAILED, see Issues 1 and 2. One revoke test is flaky, and the planned "after unmount" leak-guard case has no test.

### Issues
#### Issue 1 — 🔴 blocker — blob URL leak on unmount (AC2) + flaky test (R8)
- **Where**: `src/features/bug-reports/components/use-attachment-viewer.ts:53` (URL created in `onSuccess`), `:72-78` (revoke only in the `[url]` effect cleanup); symptom at `bug-report-attachments.test.tsx:143-153`.
- **Expected**: every URL that `URL.createObjectURL` returns is revoked exactly once, including when the component unmounts (sheet close or report switch) in the window after `onSuccess` ran and before React committed the new `slot`. The full suite is reliably green.
- **Actual**: `onSuccess` creates the URL and calls `setSlot`. If unmount happens before that state commits, the `[url]` effect never runs for the new URL, so its cleanup never revokes it. The unmount effect at `:78` only aborts the controller, and at that point the signal is not aborted yet. Reproduced in full run 2: 2 URLs created, 1 revoked.
- **Fix instruction**:
  1. In the hook, record each created URL in a ref when it is created, for example `const liveUrl = useRef<string | null>(null)`. In `onSuccess`, set `liveUrl.current = URL.createObjectURL(blob)` and store that value in the slot.
  2. Do the revoke in one place so no URL is revoked twice. Keep the `[url]` effect cleanup, and in it revoke `url` and clear `liveUrl.current` when the two are equal. In the unmount effect (`:78`), also `URL.revokeObjectURL(liveUrl.current)` when it is non-null and has not been revoked yet. A small `Set<string>` of live URLs, revoking and deleting on both paths, also works.
  3. Keep `revokes the previous URL when another attachment is opened` unchanged: once the hook is fixed it must pass deterministically. Run the full suite at least 3 times and record all 3 summaries in impl-log.

#### Issue 2 — 🟡 should-fix — missing "after unmount" leak-guard test (AC7, plan Tests list)
- **Where**: `bug-report-attachments.test.tsx:165` `a response that arrives after unmount or Cancel creates no URL`.
- **Expected**: the plan's test covers both a response that lands after Cancel and one that lands after unmount.
- **Actual**: only the Cancel path is tested. The name says "unmount", but the test never unmounts while the request is in flight.
- **Fix instruction**: add a second case, or an `it.each` over `cancel`/`unmount`. Click View, then call `screen.unmount()` while the response is still held, then call `release()`. Wait for the content GET and one tick, then assert `u.created` is empty, or if a URL was created, that `u.revoked` equals `u.created`.

### Scope
Every changed `src/`, `nginx/`, `docs/` and `scripts/` file is in the plan's file list. `bug-report-detail-sheet.test.tsx` is untouched, as planned. No new dependencies. The `work/` changes are workflow files only. Out-of-plan files: none.

### Rules R1–R11
- R8: violated by Issue 1 (flaky new test; one full run red).
- R1–R7, R9–R11: no violations found.
  - R2: HTTP happens only in `src/api/attachments.ts` through the shared client. The client bypass (`client.ts:76-84`) is limited to status 200, the content path with two UUIDs and an allowed image type. Error envelopes still go through `errorFromResponse`, and the tests pin this down. The base URL is origin-only (`config.ts`), so the anchored path regex is correct. The `client.ts` ↔ `attachments.ts` import cycle is safe: neither file uses the other's bindings at module top level.
  - R5: the path carries only UUIDs, no token, and the refusal error carries no ids or bytes.
  - R6: Blob type comes from a constant; the URL is used only in `<img src>`.
  - R4: 403 renders `ForbiddenPanel` inline.

### Security / a11y blockers
None in the ticket folder at review time (no `security-review.md` or `a11y-review.md`). The orchestrator should run appsec (areas include `security`, and the diff touches the API client and nginx) and the accessibility auditor (areas `ui`, `a11y`).

### Nits (do not block)
- `bug-report-attachments.tsx`: `panelId` is shared by all items. This is fine while only one panel is open at a time, but a per-item id (`${panelId}-${a.id}`) would be more robust.
- The `attachmentError` test table in `errors.test.ts` names cases as `%#` (index) only, which makes failures harder to read.

### Follow-ups (out of scope)
- PAN (new): client-side pixel-dimension cap and a streaming read that aborts past 5 MiB (plan follow-up 1).
- org-admin-api: enforce maximum pixel dimensions at upload, re-encode images and strip EXIF/GPS metadata.
- Optional: a per-path timeout in `timedFetch` if 15 s proves too short for 5 MiB images.

## Attempt 2 — 2026-12-02
Verdict: PASS

### Checks (run by reviewer)
- pnpm typecheck: `tsc -b` exit 0
- pnpm lint: `eslint .` exit 0
- pnpm format:check: "All matched files use Prettier code style!"
- pnpm test (PLAYWRIGHT_CHROMIUM_PATH=/opt/pw-browsers/chromium), full suite 3 times: each run Test Files 140 passed (140), Tests 1334 passed (1334), exit 0. This matches the impl-log Attempt 2 numbers. `bug-report-attachments.test.tsx` was also run alone 5 times, with 22/22 passing each time. The Attempt 1 flake did not reappear.
- pnpm build: "built in 2.08s", exit 0
- pnpm e2e (if planned): not planned
- scripts/smoke-image.sh: unchanged since Attempt 1, which reviewed it by reading. CI job `image` must be green before merge (no Docker here).

### Acceptance criteria
- [x] 1 Type and size shown; nothing downloaded before a click. Evidence: `lists type and size … sends no content request before a click` passes, and the detail-sheet "no image request" test is green.
- [x] 2 Bearer through `src/api/`; `blob:` only in `<img>`; revoked on hide or close; no token in a URL. Evidence: the Attempt 1 evidence still holds, and the leak is now fixed. `use-attachment-viewer.ts:26` adds a `live` Set ref, and `:52-53` adds each URL to it at creation. The `[url]` cleanup (`:74`) revokes only when `live.delete(url)` succeeds. The unmount effect (`:78-85`) aborts and revokes whatever is still in the Set. As a result every created URL is revoked exactly once, including one created before its state commits. The unchanged test `revokes the previous URL when another attachment is opened` now passes in all 3 full runs and all 5 file runs. The StrictMode mount/unmount/mount cycle is safe: the Set is empty and the controller is null at mount.
- [x] 3 Only PNG/JPEG/WebP/GIF. The code is unchanged since Attempt 1, and its tests pass.
- [x] 4 404, 503 + Retry and 403. The tests pass. The Retry test now also asserts that focus lands on the row toggle (`bug-report-attachments.test.tsx:217-219`).
- [x] 5 CSP `blob:` only. Unchanged since Attempt 1.
- [x] 6 Text alternative; labelled, keyboard-reachable controls. Evidence:
  - The always-mounted `sr-only` `role=status` region (`bug-report-attachments.tsx:39-45`) announces "Loading image…" and "Image loaded"; the visible loading text is `aria-hidden`.
  - Retry moves focus to the toggle before the view reloads (`:105-114`).
  - The row has `flex-wrap`.
  - This addresses a11y 🟡 1, 2 and 4.
  - a11y 🟡 3 (name change plus `aria-expanded`) is kept as planned (plan Approach step 5). The auditor listed it as should-fix, not a blocker.
- [x] 7 Tests: load on click, states, revocation. Evidence: `it.each(['cancel','unmount'])('a response that arrives after %s creates no URL')` (`:165-189`). The unmount case calls `screen.unmount()` while the response is held, then releases it and asserts `u.created` is empty. Both cases pass. All planned tests exist.

### Issues
None. Attempt 1 Issue 1 (blob URL leak and flaky test) and Issue 2 (missing unmount leak-guard test) are fixed.

### Scope
The Attempt 2 diff (`719b202..d1ccfb6`) touches only `use-attachment-viewer.ts`, `bug-report-attachments.tsx`, `bug-report-attachments.test.tsx` and `impl-log.md`, all in the plan. There are no new dependencies and no out-of-plan files.

### Rules R1–R11
No violations found. R8 is now met (full suite stable).

### Security / a11y blockers
None. security-review.md Attempt 1 is PASS. a11y-review.md has no 🔴 items, and 🟡 1, 2 and 4 are addressed.

### Nits (do not block)
- `bug-report-attachments.tsx:107-111`: Retry finds the toggle with `closest('li')?.querySelector('[aria-expanded]')`. A ref per row, or a `data-attachment-id` lookup, would hold up better if more `aria-expanded` elements are ever added to the row.
- The sr-only status text could name the image ("Image 2 loaded"), as the a11y review suggested.
- The Attempt 1 nits (shared `panelId`, `%#` test names in `errors.test.ts`) are still open.

### Follow-ups (out of scope)
- Carried from Attempt 1: a PAN ticket for a pixel-dimension cap and a streaming 5 MiB read; org-admin-api: pixel caps, re-encoding and EXIF stripping at upload; an optional per-path timeout.
- a11y 🟡 3: revisit a stable toggle name with `aria-expanded` as the only state signal; also run axe on the open sheet once PAN-023 lands.
- Break the `client.ts` ↔ `attachments.ts` import cycle (security note 6).
