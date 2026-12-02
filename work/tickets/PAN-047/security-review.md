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
