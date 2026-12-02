# PAN-047 — Security review

## Attempt 1

## PAN-047 security review, attempt 1 (read-only)

**Verdict: PASS.** I found no blockers and nothing that must be fixed before merge. All checks pass locally: typecheck, lint, format:check, test (140 files, 1333 tests), build, and `pnpm audit --prod`, which found no known vulnerabilities. `scripts/smoke-image.sh` has not been run yet. Docker is not available here, so only a `bash -n` syntax check was done. CI's `image` job will run it (`.github/workflows/ci.yml:92`), and the PR should not merge until that job is green.

### Findings

🔴 Blockers: none.
🟡 Should-fix: none.

💭 Notes (all verified, none needs action):

1. **Client bypass is narrow, as recommended (R-1 met).**
   - `src/api/client.ts:76-84` skips the JSON check only when all three hold: the status is 200, the path matches `^/api/v1/bug-reports/<uuid>/attachments/<uuid>/content$` (`src/api/attachments.ts:21-27`), and the normalized `Content-Type` is on the allow-list.
   - Any other non-JSON 2xx still throws `invalid_response`; a test covers this (`src/api/client.test.ts:350`).
   - Error envelopes on the content path still become `ApiError`, and a 401 still reaches the gate (`client.test.ts:369`).
   - Requests still go through `timedFetch` and `bearerFetch`, which force `credentials:'omit'`, `redirect:'error'`, `cache:'no-store'` and `no-referrer`. The token is never put in a URL (`attachments.test.ts:68`).

2. **Type allow-list (R-2 met).** `src/api/attachments.ts:70-99` checks the following, and the response is refused if any check fails:
   - Both IDs are UUIDs.
   - The metadata type is on the allow-list.
   - `size_bytes` is greater than 0 and at most 5 MiB.
   - The response `Content-Type` equals the metadata type.
   - `byteLength` equals `size_bytes` and is at most 5 MiB.
   - The magic bytes equal the metadata type.

   The Blob is rebuilt with the validated type (`new Blob([data], { type })`). `response.blob()` is never used. There are tests for an SVG body and an HTML body served as `image/png`, a type mismatch and a length mismatch (`attachments.test.ts:94-147`).

3. **Blob URL lifecycle (R-4 met).**
   - `use-attachment-viewer.ts` uses a mutation with `retry:false` and `gcTime:0`, so the bytes never enter the query cache and are never refetched on focus.
   - The URL is created only on success and only if the request was not aborted (`:48-55`).
   - The URL is revoked in the cleanup that runs when it changes (`:72-77`), and an abort runs on unmount (`:78`).
   - The sheet keys the component by `report.id` (`bug-report-detail-sheet.tsx:317`).
   - Sign-out unmounts it: `AuthGate` replaces its children whenever the status is not ready (`src/features/auth/gate/auth-gate.tsx:19-42`).
   - The `blob:` URL appears only in `<img src>`. There is no `href` and no download or open-in-tab control.
   - Tests cover revoking on hide, on unmount, on switching attachments and on removal from the list, plus no URL being created after unmount or cancel.

4. **Errors and PII (R-5 and R-7 met).** `src/features/bug-reports/data/errors.ts:64-95` uses fixed text only: 404 shows "Attachment unavailable" with no retry; 503 `attachment_storage_unavailable` shows a Retry the user presses; 403 shows `ForbiddenPanel`. Server text is never shown. The alt text is fixed and contains no reporter data (`bug-report-attachments.tsx:163`).

5. **CSP (R-6 met).**
   - `nginx/security-headers.conf:1` changes only `img-src 'self' data:` to `img-src 'self' data: blob:`.
   - `docs/deploy.md:57` is updated to match.
   - `scripts/smoke-image.sh:89-91` checks that the whole CSP equals the expected string exactly, and that `blob:` appears exactly once.
   - The CSP string is not repeated anywhere else.

6. **Circular import, maintainability only.** `src/api/client.ts:2-6` imports from `./attachments`, and `src/api/attachments.ts:4` imports `unwrap` from `./client`. This is safe today because each module uses the other's exports only when a function runs, never while the module loads, and the build and tests pass. If a later change uses one of those imports at load time, it will break. A cheap fix later is to move `ALLOWED_IMAGE_TYPES`, `isAttachmentContentPath` and `normalizeContentType` into a leaf module, such as `src/api/attachment-types.ts`.

7. **Deliberately deferred parts of my consult.** The plan (`plan.md:124`, `:134`) defers two R-3 items with a stated reason (R7, availability only, the right fix is server-side). I accept that deferral, because the 5 MiB cap is enforced both before the request (via `size_bytes`) and after it (via `byteLength`):
   - pixel-dimension caps, which guard against decompression bombs;
   - a streaming read that stops once the cap is passed.

### Follow-ups (out of scope)
- PAN, new ticket: client-side pixel-dimension cap (PNG IHDR, GIF logical screen, WebP VP8/VP8L/VP8X, JPEG SOF0-15), plus a streaming read that aborts past 5 MiB (plan follow-up 1).
- org-admin-api, propose there: enforce maximum pixel dimensions on upload, re-encode images, and strip EXIF/GPS metadata.
- Residual risks to record: decoder zero-days in the allowed formats, animated-GIF frame bombs, and EXIF PII held in memory while an image is shown.
- Optional refactor: break the `client.ts` ↔ `attachments.ts` import cycle (note 6).

Files reviewed: `/home/user/admin-pan/src/api/client.ts`, `/home/user/admin-pan/src/api/attachments.ts`, `/home/user/admin-pan/src/api/index.ts`, `/home/user/admin-pan/src/features/bug-reports/components/use-attachment-viewer.ts`, `/home/user/admin-pan/src/features/bug-reports/components/bug-report-attachments.tsx`, `/home/user/admin-pan/src/features/bug-reports/data/errors.ts`, `/home/user/admin-pan/nginx/security-headers.conf`, `/home/user/admin-pan/scripts/smoke-image.sh`, `/home/user/admin-pan/docs/deploy.md`

## Attempt 2

## PAN-047 security review, attempt 2 (read-only; covers rework commit d1ccfb6 only)

**Verdict: PASS.** The rework closes the blob URL leak (review Issue 1 and AC2). It adds no new XSS sink, no new way for the token or PII to leak, and does not change the CSP. I found no 🔴 blockers and no 🟡 should-fix items.

**Checks I ran:** `pnpm typecheck` and `pnpm lint` passed. `pnpm test --run src/features/bug-reports` passed 3 times in a row (10 files, 148 tests each run). I did not rerun the full suite or `build`; the implementer's log records 3 full-suite runs of 140 files and 1334 tests, all green, and a build OK.

### Findings

🔴 Blockers: none.
🟡 Should-fix: none.

💭 Notes (no action needed for this ticket):

1. **The leak fix is correct.** `src/features/bug-reports/components/use-attachment-viewer.ts`:
   - `:26`: a `Set` ref tracks every URL the hook creates.
   - `:52-53`: the URL goes into the set the moment it is created, before `setSlot`.
   - `:74`: when the URL changes, the old one is revoked only if `live.current.delete(url)` succeeds.
   - `:78-85`: on unmount, the hook aborts the request, revokes every URL still in the set, then clears it.

   So every URL is revoked exactly once, including one created after `onSuccess` but before React shows it. That is the case where the full-suite test "revokes the previous URL when another attachment is opened" (`bug-report-attachments.test.tsx:143-153`) made 2 URLs and revoked 1. The `:51` abort check still stops any URL being made after Cancel or unmount. The unmount cleanup copies the set into a local (`const urls = live.current`); this is safe because the ref always holds the same `Set`. React StrictMode's extra mount/unmount in dev is harmless: the set is empty at mount and `ctrl.current` is null.

2. **A URL can be held until the sheet closes (low impact).** Say one image finishes loading and the user clicks Hide, or opens another image, before React shows the first. That first URL never reaches the screen, so the cleanup at `:74` never runs for it. It stays in the set and is only revoked on unmount (`:82`). The memory is bounded and freed when the sheet closes: at most one image of 5 MiB or less per lost race. No change needed.

3. **The new unmount test (`bug-report-attachments.test.tsx:165-189`, `it.each(['cancel','unmount'])`) does not test the leak fix.** It holds the response until after unmount, so the existing abort check at `:51` passes it with or without the `Set`; it would not fail against the attempt-1 code. It does what review Issue 2 asked (unmount while the request is in flight). The window it misses, where a URL exists but is not yet on screen when the component unmounts, is covered only by chance through `:143-153`. A test that is sure to hit that window would need to unmount inside the `onSuccess` → commit gap, for example by spying on `URL.createObjectURL` to call `screen.unmount()` right after creating the URL. Worth adding later; not required for this ticket.

4. **The other changes in the commit raise no security concern.** In `bug-report-attachments.tsx`:
   - The new `sr-only` `role=status` region (`:39-45`) shows only fixed strings.
   - The Retry focus handler (`:105-114`) only moves focus within the same DOM; it does not read or write anything from API data.
   - The `blob:` URL still appears only in `<img src>`.

### Follow-ups (out of scope)
- PAN test hardening: add a test that is sure to unmount between `createObjectURL` and the commit (note 3).
- Attempt-1 follow-ups carry over unchanged: a pixel-dimension cap and a streaming read cap; org-admin-api re-encoding and EXIF stripping; breaking the `client.ts` ↔ `attachments.ts` import cycle.

Files reviewed: `/home/user/admin-pan/src/features/bug-reports/components/use-attachment-viewer.ts`, `/home/user/admin-pan/src/features/bug-reports/components/bug-report-attachments.tsx`, `/home/user/admin-pan/src/features/bug-reports/components/bug-report-attachments.test.tsx`, `/home/user/admin-pan/work/tickets/PAN-047/review.md`, `/home/user/admin-pan/work/tickets/PAN-047/impl-log.md`

Verdict: PASS. The blob URL tracking and revocation is correct and leak-free; there are no 🔴 or 🟡 findings, only the three 💭 notes.
