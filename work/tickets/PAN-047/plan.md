Status: READY

# Plan — PAN-047: Bug reports: view attached images

## Spec summary
`docs/spec-v1.md` §5.8:
> - **Detail:** description, page URL, app version, user agent, linked release, handler, resolution note, images. Text from apps and users is untrusted: plain text only, links only after a scheme check (R6).
> - **Images:** loaded on click, fetched with the Bearer header and shown through `blob:` in an `<img>` only; a missing file shows "attachment unavailable". The CSP must allow `img-src blob:`.
> - **Privacy:** the reporter's email is PII; never in URLs, logs or error reports (R5).
> - **Not in v1:** delete, video, notifications, dashboard tile.

> API: … `GET …/attachments/{attachment_id}/content` (`admin:bug-reports:read` …) — **org-admin-api ADM-029, ADM-030, ADM-038** (merged).

§8 Q13: "**answered 2026-11-30:** on click. (Question: Bug report images (§5.8): load automatically or on click?)"

Contract (generated `src/api/schema.d.ts:1112`, `:2063`, `:2466`; org-admin-api `app/modules/bug_reports/router.py:207-251`, per consult-api-platform-engineer): 200 body is the image bytes with `Content-Type` one of `ImageType = "image/png" | "image/jpeg" | "image/webp" | "image/gif"`, `Content-Length = size_bytes`, `nosniff`, `Content-Disposition: attachment`, `Cache-Control: no-store`; max 5 MiB. `BugReportAttachmentRead = {id, content_type: ImageType, size_bytes, created_at}`; `BugReportRead.attachments?` is optional. Errors: 404 `not_found` / `attachment_unavailable`; 503 `attachment_storage_unavailable` (`details.retryable` true + `Retry-After: 30`, or false); 401/403 from the permission dependency.

## Acceptance criteria → verification
| # | Criterion | How the reviewer verifies it |
|---|---|---|
| 1 | Each attachment shows its type and size; nothing is downloaded until the user asks for that image (Q13). | `bug-report-attachments.test.tsx › lists type and size for each attachment and sends no content request before a click`; existing `bug-report-detail-sheet.test.tsx › attachments missing or empty → "None"; two → "2 images", no image request` stays green. |
| 2 | Fetched with the Bearer header through `src/api/`, shown through a `blob:` URL in an `<img>` only; URL revoked when the image or sheet closes; no token in a URL (R5). | `attachments.test.ts › sends one GET through bearerFetch with Authorization, image Accept, and no query string`; `bug-report-attachments.test.tsx › click shows an <img> whose src starts with blob:` and the four `revokes …` tests; `no-http-outside-api.test.ts` stays green; grep: no `<a`/`href`/`download`/`window.open` uses the blob URL. |
| 3 | Only PNG, JPEG, WebP and GIF are shown; any other type is refused. | `attachments.test.ts › refuses …` cases (metadata type, response type, mismatch, magic bytes, SVG body, HTML labelled image/png, size); `client.test.ts › a non-JSON 200 on any other path is still invalid_response`; component test `unsupported metadata type shows no View button`. |
| 4 | 404 (incl. `attachment_unavailable`) → "Attachment unavailable"; 503 `attachment_storage_unavailable` offers a retry; 403 handled. | `bug-report-attachments.test.tsx › 404 …`, `› 503 … Retry sends a second request and shows the image`, `› 403 shows the inline forbidden panel`; `errors.test.ts › attachmentError …`. |
| 5 | nginx CSP `img-src` gains `blob:` and nothing else changes; `scripts/smoke-image.sh` asserts it. | `git diff nginx/security-headers.conf` is exactly `img-src 'self' data:;` → `img-src 'self' data: blob:;`; smoke script compares the full CSP header to the expected string and checks `blob:` occurs once; CI job `image` runs it green. |
| 6 | Text alternative; controls labelled and keyboard reachable (R10). | `bug-report-attachments.test.tsx › keyboard: Tab to the toggle, Enter opens, Space hides; names and alt text`; a11y review. |
| 7 | Tests: load on click, states above, blob URL revoked. | All tests in `## Tests to write` exist and pass; `pnpm typecheck && pnpm lint && pnpm format:check && pnpm test && pnpm build` green (R8). |

## Files to create / modify
| File | Change | Required because |
|---|---|---|
| `src/api/attachments.ts` (new) | `ALLOWED_IMAGE_TYPES`, `MAX_ATTACHMENT_BYTES = 5 * 1024 * 1024`, `isAttachmentContentPath(url)`, `normalizeContentType(h)`, `sniffImageType(bytes)`, `fetchBugReportAttachment(api, reportId, attachment, signal)`, `isAttachmentRefused(e)` | AC2/AC3; R2: the only place that does HTTP; one narrow binary path |
| `src/api/attachments.test.ts` (new) | Unit + integration tests for the helper and sniffer | AC2/AC3, R8 |
| `src/api/client.ts` | `onResponse`: before the clone/text check, `return undefined` when `response.status === 200 && isAttachmentContentPath(request.url) && ALLOWED_IMAGE_TYPES.has(normalizeContentType(...))`. Nothing else changes. | Today every image 200 throws `invalid_response` (all three consults) |
| `src/api/client.test.ts` | Bypass tests (see Tests) | Shared-client change must be pinned down |
| `src/api/index.ts` | Export `fetchBugReportAttachment`, `isAttachmentRefused`, `ALLOWED_IMAGE_TYPES`, `MAX_ATTACHMENT_BYTES` | Features import from `@/api` |
| `src/lib/format.ts` | Add `formatBytes(n)` (`en-US`, B / KB / MB, 1 decimal ≥ 1 KB, base 1024) | AC1 size display; no helper exists |
| `src/lib/format.test.ts` | Cases 0, 1023, 1024, 1536, 5 MiB | R8 formatter test |
| `src/features/bug-reports/data/errors.ts` | Add `attachmentError(error)` → fixed copy union (see Approach step 4) | AC4; fixed copy only (R5) |
| `src/features/bug-reports/data/errors.test.ts` | Cases for `attachmentError` | R8 |
| `src/features/bug-reports/components/use-attachment-viewer.ts` (new) | Single-slot viewer hook: `useMutation` + `AbortController` + object-URL create/revoke | AC2 lifecycle |
| `src/features/bug-reports/components/bug-report-attachments.tsx` (new) | "Images" section: list with type, size, toggle button, panel (loading / image / error / forbidden) | AC1, AC2, AC4, AC6 |
| `src/features/bug-reports/components/bug-report-attachments.test.tsx` (new) | Screen tests (browser mode) | AC7 |
| `src/features/bug-reports/components/bug-report-detail-sheet.tsx` | Render `<BugReportAttachments key={report.id} …/>` in `DetailBody` between Description and `BugReportNote`, only when `(report.attachments ?? []).length > 0`. Keep the existing `Attachments` count field. | Wire the section into the sheet |
| `src/features/bug-reports/components/bug-report-detail-sheet.test.tsx` | Only if an existing assertion collides with the new section (e.g. duplicate text); otherwise untouched | Keep existing tests green |
| `src/features/bug-reports/components/test-fixtures.tsx` | Add `ATT_PNG` etc. attachment fixtures, `imageResponse(bytes, type)`, tiny valid PNG/JPEG/GIF/WebP byte constants (1×1, from base64), and a `contentApi(report, handler)` fake that serves GET report + GET `…/content` | Tests need a content route |
| `nginx/security-headers.conf` | `img-src 'self' data:;` → `img-src 'self' data: blob:;` only | AC5 |
| `docs/deploy.md` | Line 57 CSP table: same one-token change | Doc must match the header |
| `scripts/smoke-image.sh` | Full-CSP equality check + `blob:` count check (see Approach step 7) | AC5 "asserts it" |

No ADR: the binary path is one narrowly scoped helper, not a reusable pattern. If a second binary endpoint appears later, that ticket should propose an ADR.

## Tests to write
| Test (file › name) | Covers |
|---|---|
| `src/api/client.test.ts › an image/png 200 on the attachment content path is not read as text and not rejected` (spy `Response.prototype.text`/`clone` not called on that response; result data is an ArrayBuffer via `parseAs:'arrayBuffer'`) | AC2/AC3, bypass |
| `src/api/client.test.ts › a non-JSON 200 on any other path is still invalid_response` (e.g. `image/png` body on `/api/v1/bug-reports/{id}`) | Bypass stays narrow |
| `src/api/client.test.ts › text/html and image/svg+xml 200 on the content path are still invalid_response` | AC3 |
| `src/api/client.test.ts › a 404/503 envelope on the content path still maps to ApiError with code, details and retryAfter` | AC4 |
| `src/api/attachments.test.ts › sniffImageType recognises PNG, JPEG, GIF87a/89a, WebP and returns null for SVG, HTML, RIFF-non-WEBP, short input` | AC3 |
| `src/api/attachments.test.ts › sends one GET through bearerFetch with Authorization: Bearer, Accept: image/png, image/jpeg, image/webp, image/gif, and no query string` (bearerSetup pattern from client.test.ts) | AC2, R5 |
| `src/api/attachments.test.ts › returns a Blob whose type is the constant for the validated type (each of the four)` | AC3 |
| `src/api/attachments.test.ts › refuses without a request: non-UUID ids, metadata type outside the allow-list, size_bytes > 5 MiB` | AC3 |
| `src/api/attachments.test.ts › refuses: response type differs from metadata; magic bytes differ; SVG body labelled image/png; HTML body labelled image/png; byteLength ≠ size_bytes` | AC3 |
| `src/api/attachments.test.ts › passes the AbortSignal (aborted → ApiError kind aborted)` | AC2 lifecycle |
| `src/features/bug-reports/data/errors.test.ts › attachmentError maps 403, 404 not_found, 404 attachment_unavailable, 503 retryable true/false, refused, network, timeout, aborted, never shows server message` | AC4, R5 |
| `src/lib/format.test.ts › formatBytes …` | AC1 |
| `bug-report-attachments.test.tsx › lists type and size for each attachment and sends no content request before a click` | AC1, Q13 |
| `bug-report-attachments.test.tsx › click: one content GET to the right path; shows an <img> whose src starts with blob: and has the alt text` | AC2, AC6 |
| `bug-report-attachments.test.tsx › each of PNG, JPEG, WebP, GIF renders` (it.each) | AC3 |
| `bug-report-attachments.test.tsx › unsupported metadata type shows "Can't be shown" and no View button, no request` | AC3 |
| `bug-report-attachments.test.tsx › refused response shows the refusal text, no <img>, createObjectURL not called` | AC3 |
| `bug-report-attachments.test.tsx › revokes on Hide` / `› revokes on unmount (sheet close)` / `› revokes the previous URL when another attachment is opened` / `› revokes when the open attachment disappears from the list (rerender)`; each created URL revoked exactly once (compare `createObjectURL` results with `revokeObjectURL` calls, using `vi.spyOn` wrapping the real functions) | AC2, AC7 |
| `bug-report-attachments.test.tsx › a response that arrives after unmount or Cancel creates no URL` (held promise resolved after unmount) | AC2 leak guard |
| `bug-report-attachments.test.tsx › 404 attachment_unavailable and 404 not_found show "Attachment unavailable" with no Retry` | AC4 |
| `bug-report-attachments.test.tsx › 503 attachment_storage_unavailable offers Retry; Retry sends a second request and shows the image` and `› 503 retryable:false still offers Retry with the administrator hint` | AC4 |
| `bug-report-attachments.test.tsx › 403 shows the inline forbidden panel` | AC4, R4 |
| `bug-report-attachments.test.tsx › network error shows "Couldn't load this image." with Retry` | AC4 |
| `bug-report-attachments.test.tsx › keyboard: Tab reaches the toggle, Enter opens, toggle name changes to Hide, Space hides; focus stays on the toggle; error is role=alert, loading is role=status` | AC6, R10 |
| `bug-report-detail-sheet.test.tsx` existing `… no image request` test | AC1 regression (unchanged) |
| `scripts/smoke-image.sh` new checks (run by CI job `image`) | AC5 |

## Approach
1. **Narrow client bypass (R2).** In `src/api/attachments.ts` define
   `CONTENT_PATH = /^\/api\/v1\/bug-reports\/<uuid>\/attachments\/<uuid>\/content$/i` and `isAttachmentContentPath(url) = CONTENT_PATH.test(new URL(url).pathname)`; `normalizeContentType(h) = (h ?? '').split(';')[0].trim().toLowerCase()`; `ALLOWED_IMAGE_TYPES: ReadonlySet<ImageType>` (the four). In `client.ts` `onResponse`, inside `if (response.ok)` and **before** `response.clone().text()`, add the three-condition early `return undefined` (status 200 + path + allowed type). Every other 2xx keeps today's JSON check. Errors keep `errorFromResponse`/`notifyUnauthorized`. No change to `timedFetch`, timeout, credentials, redirect, cache.
2. **Helper `fetchBugReportAttachment(api, reportId, attachment, signal)`** in `src/api/attachments.ts`:
   - Before any request: both ids match the UUID regex, `attachment.content_type ∈ ALLOWED_IMAGE_TYPES`, `0 < size_bytes ≤ MAX_ATTACHMENT_BYTES`; else throw the refusal error.
   - `api.GET('/api/v1/bug-reports/{report_id}/attachments/{attachment_id}/content', { params: { path }, parseAs: 'arrayBuffer', headers: { Accept: 'image/png, image/jpeg, image/webp, image/gif' }, signal })`, then `unwrap`. Runtime-check `data instanceof ArrayBuffer`.
   - After: `normalizeContentType(response.headers.get('content-type')) === attachment.content_type`; `byteLength === size_bytes` (API streams exactly `size_bytes` or aborts — consult-api) and `≤ MAX`; `sniffImageType(new Uint8Array(data)) === attachment.content_type`. Any failure → refusal.
   - Return `new Blob([data], { type: attachment.content_type })` — a constant from the validated enum value, never `response.blob()`.
   - Refusal error: `new ApiError({ kind: 'invalid_response', status: 0, code: 'attachment_refused', message: 'The attachment is not an allowed image' })`; `isAttachmentRefused(e)` checks the code. No URL, ids or bytes in the error.
   - `sniffImageType`: PNG `89 50 4E 47 0D 0A 1A 0A`; JPEG `FF D8 FF`; GIF `GIF87a`/`GIF89a`; WebP `RIFF????WEBP` (bytes 0–3, 8–11). Returns `ImageType | null`.
3. **Viewer hook `useAttachmentViewer(reportId, api)`** — one image open at a time (decision below). State `slot: null | { id, status: 'loading' } | { id, status: 'ready', url } | { id, status: 'error', error }`.
   - `useMutation({ mutationFn: ({ attachment, signal }) => fetchBugReportAttachment(api, reportId, attachment, signal), retry: false, gcTime: 0, meta: { handlesOwnErrors: true } })` — a mutation, not a query, so the bytes never sit in the query cache, are never refetched on focus/reconnect and are never auto-retried (consult-frontend, consult-appsec R-4); `gcTime: 0` drops the Blob from the mutation cache at once.
   - `view(a)`: abort the previous controller; new `AbortController`; `setSlot({id, status:'loading'})`; `mutate({attachment:a, signal}, { onSuccess: blob => { if (signal.aborted) return; setSlot({ id, status:'ready', url: URL.createObjectURL(blob) }) }, onError: e => { if (signal.aborted) return; setSlot({ id, status:'error', error: e }) } })`. Per-call callbacks do not fire after unmount or after a newer `mutate`, and the `aborted` check covers Cancel/Hide — so a late response never creates a URL.
   - `hide()`: abort; `setSlot(null)`.
   - `useEffect(() => { const url = slot?.url; return () => { if (url) URL.revokeObjectURL(url) } }, [slot?.url])` — revokes on Hide, on switch, on retry, on unmount (sheet close; `BugReportDetailSheet` is unmounted by its parent and Radix unmounts `SheetContent` children). `useEffect(() => () => ctrlRef.current?.abort(), [])` aborts on unmount. URL is created only in the success callback, never in render (StrictMode-safe).
4. **Error copy `attachmentError(e)`** in `data/errors.ts` (fixed copy, never `error.message`/`details` text — R5):
   - `isForbidden` → `{ kind: 'forbidden', copy: forbiddenCopy(e) }` → `<ForbiddenPanel variant='inline' copy onRetry={view} />`.
   - any 404 → `{ kind: 'unavailable', text: 'Attachment unavailable', retry: false }`.
   - `isAttachmentRefused` → `{ kind: 'refused', text: "This file can't be shown. Only PNG, JPEG, WebP and GIF images are shown.", retry: false }`.
   - 503 `attachment_storage_unavailable` → `retry: true`; text `'Image storage is unavailable right now. Try again in a moment.'`, or when `details.retryable === false`: `'Image storage is unavailable. Retrying may not help; if it keeps failing, tell an administrator.'`.
   - `kind === 'aborted'` → `{ kind: 'aborted' }` (render nothing; only reached if not already filtered by the `aborted` check).
   - else (network, timeout, 401 after gate notification, 5xx, invalid_response) → `{ kind: 'other', text: "Couldn't load this image.", retry: true }`.
5. **Component `BugReportAttachments({ reportId, attachments, api })`**: `<section aria-labelledby>` with `<h3>Images</h3>` (heading text "Images" avoids clashing with the existing `Attachments` field label) and a `<ul>`. Per item `n` of `total`:
   - Text: `${label} · ${formatBytes(size_bytes)}` where `label` is `PNG | JPEG | WebP | GIF`, or "Unsupported type" for anything else (raw value never rendered).
   - Allowed type: one toggle `<Button aria-expanded aria-controls={panelId}>`. Accessible name: idle → `View image ${n} of ${total} (${label}, ${size})`; loading → `Cancel loading image ${n}`; ready/error → `Hide image ${n}`. Same element throughout so focus never moves (R10). Click: idle → `view(a)`; otherwise `hide()`.
   - Disallowed type: no button, muted "Can't be shown (unsupported type)".
   - Panel (only for the open slot, `id={panelId}`): loading → `<p role='status'>Loading image…</p>`; ready → `<img src={url} alt={`Attachment ${n} of ${total}, ${label} image, ${size}`} referrerPolicy='no-referrer' decoding='async' draggable={false} className='max-h-[60vh] max-w-full rounded border object-contain' />` — not wrapped in a link, no download/open-in-tab control; error → `<div role='alert'>` with the fixed text and, if `retry`, a `Retry` button calling `view(a)`; forbidden → `ForbiddenPanel`.
   - Effect: if the open slot's id is no longer in `attachments` (report refetched after a PATCH), `hide()`.
   - Alt and names use only our own data (index, type, size) — never the description or reporter data (R6/R5).
6. **Sheet wiring**: in `DetailBody`, `{(report.attachments ?? []).length > 0 && <BugReportAttachments key={report.id} reportId={report.id} attachments={report.attachments ?? []} api={api} />}` after the Description section. The `Attachments` count field stays.
7. **CSP (AC5)**: one-token edit in `nginx/security-headers.conf` and `docs/deploy.md:57`. In `scripts/smoke-image.sh` after `csp=…` add:
   - `expected_csp="default-src 'none'; script-src 'self' https://challenges.cloudflare.com; style-src 'self' 'unsafe-inline'; font-src 'self'; img-src 'self' data: blob:; connect-src 'self' $API; frame-src https://challenges.cloudflare.com; manifest-src 'self'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'; object-src 'none'"` and `check "CSP is exactly the expected policy" test "$csp" = "$expected_csp"`;
   - `check "CSP has blob: once (img-src only)" test "$(grep -oF 'blob:' <<<"$csp" | wc -l)" -eq 1`;
   - keep the existing per-directive checks (they give better failure messages).
8. Run `pnpm format`, then all R8 checks.

Rules: R1 (only the API endpoint; no workaround), R2 (all HTTP in `src/api/`, types from schema, error envelope reused), R3/R5 (Bearer via `bearerFetch`; path holds only two UUIDs; no token/URL/body in messages; bytes held in component state only, `no-store`), R4 (permission is the sheet's `admin:bug-reports:read`; 403 handled inline), R6 (blob URL only in `<img src>`; Blob type from constant; no API text as HTML), R7 (extras recorded below), R8 (tests above), R9 (read-only, n/a), R10 (step 5), R11 (no download, no end-user features).

## Specialist input used
- **api-platform-engineer**: adopted rec 1 (helper in `src/api/`, `parseAs` + image `Accept`; using `arrayBuffer` instead of `blob` so we rebuild the Blob), rec 2 (header-only bypass before clone), rec 3 (refuse on header/metadata mismatch — answers its open Q1), rec 4 error mapping, rec 5 lifecycle, rec 6 display attributes, rec 7 no byte caching, rec 8 CSP + full-string smoke check (answers Q4). Q2 timeout: keep 15 s (see Assumptions). Q3: one image at a time. Q5: Retry stays for `retryable:false` (AC4 says 503 offers a retry) with different copy; manual only.
- **frontend-developer**: adopted separate component + hook, mutation not query cache, create URL in success callback, revoke-on-url-change effect, abort + aborted check, Hide control (answers Q3), key by report id, fixed copy, `ForbiddenPanel` for 403, test list. Changed: one toggle button instead of separate View/Hide buttons (focus never lost); 404 without `attachment_unavailable` also → "Attachment unavailable" (Q5, both consults agree). Q1 size cap: 5 MiB (API cap). Q2: one at a time. Q6: alt is index/type/size only; captions do not exist in the API.
- **appsec-engineer**: adopted R-1 (path- and type-scoped bypass + UUID validation), R-2 fully (three-way type agreement incl. **magic bytes**, **Blob rebuilt with constant type**, explicit SVG/HTML tests), R-3 partly (**5 MiB cap** via `size_bytes` before the request and `byteLength` after; exact-length check; one image at a time; `decoding='async'`; CSS max box), R-4, R-5, R-6 (exact CSP equality + single `blob:`), R-7, R-8 except dimension tests. **Deferred to follow-ups**: pixel-dimension caps (PNG/GIF/WebP header parsing and JPEG SOF scan) and the streaming read that aborts past the cap (`parseAs:'stream'`) — reasons: not in the ticket's ACs (R7), the dimension parsers are a separate ~150 lines plus tests that would push the PR well past one review cycle, the impact is availability of one staff tab (not code execution or data exposure), and the right fix is server-side (org-admin-api rejecting oversize dimensions / re-encoding on upload) which protects every consumer. The `Content-Length` pre-read check is covered by `size_bytes` (API sets `Content-Length = size_bytes`) plus the post-read length check. Q3 (show request id on refusal): no — fixed copy only, consistent with the rest of the sheet. Q4: download / open full size are excluded (not in AC, not in §5.8).

## Assumptions
- 15 s GET timeout is kept for the image call (5 MiB needs ~2.8 Mbit/s); a timeout shows "Couldn't load this image." with Retry. If staff hit it in practice, follow-up to add a per-path timeout in `timedFetch`.
- `byteLength === size_bytes` holds: per consult-api the API streams exactly `size_bytes` or aborts the stream; transport compression is decoded before `arrayBuffer()`.
- One image open at a time: opening another revokes the first. Limits memory and decoder exposure; not specified by ticket or spec.
- Retry for 503 is always offered (AC4), never automatic; `Retry-After` is not used to disable the button.
- A 401 during the fetch goes to the gate via the existing `notifyUnauthorized`; the item shows the generic error until the gate acts.
- `meta: { handlesOwnErrors: true }` keeps the global mutation error handler from toasting; its 403-refetch behaviour (`query-client.ts:59`, `query-client.test.ts:128`) is acceptable here.
- Follow-ups (not in this diff):
  1. PAN (new): client-side pixel-dimension cap for attachments (PNG IHDR, GIF screen, WebP VP8/VP8L/VP8X, JPEG SOF0–15) and streaming read with abort past 5 MiB.
  2. org-admin-api (propose there): enforce maximum pixel dimensions at upload, re-encode images and strip EXIF/GPS metadata (PII).
  3. Residual risks recorded: decoder 0-days in allowed formats; animated GIF frame bombs; EXIF PII held in memory while shown.
  4. Optional later: download with a fixed filename and validated type (out of v1).

## Blocking questions
None

## Split proposal
None. One PR: ~400 lines of product code (client bypass, helper, hook, component, error map, formatter, CSP) plus tests. The dimension-cap work is moved to follow-up 1 to keep it in one review cycle.

## Screens
| Route | Permission | States (loading / empty / error / 403 / happy) | User actions → mutation | Invalidates |
|---|---|---|---|---|
| `/bug-reports` (detail sheet, `?report=<id>` as in PAN-046) — new "Images" section | `admin:bug-reports:read` (same as the content endpoint) | Empty: section not rendered, existing field says "None". Per item idle: type + size + "View image …". Loading: `role=status` "Loading image…", toggle reads "Cancel loading …". Happy: `<img src=blob:…>` with alt, toggle "Hide image …". Error 404: "Attachment unavailable" (no Retry). Error 503 `attachment_storage_unavailable`: storage copy + Retry. Refused: refusal copy (no Retry). Other: "Couldn't load this image." + Retry. 403: inline `ForbiddenPanel`. Unsupported metadata type: "Can't be shown (unsupported type)", no button. | View → `useMutation` GET content (read-only, not destructive; R9 n/a). Cancel/Hide → abort + revoke. Retry → same GET. Opening another → revoke previous. | None (read-only; nothing cached) |

## API calls used
| Method | Path | Params / body | Response type (generated schema) | Error codes handled | org-admin-api ticket |
|---|---|---|---|---|---|
| GET | `/api/v1/bug-reports/{report_id}/attachments/{attachment_id}/content` | path `report_id`, `attachment_id` (UUIDs, validated); header `Accept: image/png, image/jpeg, image/webp, image/gif`; `parseAs: 'arrayBuffer'` | 200 binary, `Content-Type: ImageType` (`components['schemas']['ImageType']`) → `ArrayBuffer` → validated `Blob` | 401 (gate), 403 (`ForbiddenPanel`), 404 `not_found` / `attachment_unavailable` ("Attachment unavailable"), 503 `attachment_storage_unavailable` (`details.retryable`, `Retry-After`; Retry), network / timeout / aborted, client-side `attachment_refused` | ADM-030 (merged) |
| GET | `/api/v1/bug-reports/{report_id}` | unchanged (PAN-046) | `BugReportRead.attachments?: BugReportAttachmentRead[]` | unchanged | ADM-029 (merged) |
