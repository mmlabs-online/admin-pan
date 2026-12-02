## PAN-047 appsec consult: bug report images (read-only)

Bottom line: the backend is ready for this, but the API client is not. As written, `src/api/client.ts` throws `invalid_response` on every image download, so the plan has to include a narrow change to the client.

I read:
- `/home/user/admin-pan/work/tickets/PAN-047/ticket.md`
- spec §5.8 and Q13
- `/home/user/admin-pan/nginx/security-headers.conf` and `/home/user/admin-pan/nginx/default.conf`
- `/home/user/admin-pan/scripts/smoke-image.sh`
- `/home/user/admin-pan/src/api/client.ts`, `/home/user/admin-pan/src/api/index.ts`, `/home/user/admin-pan/src/api/errors.ts`
- `/home/user/admin-pan/src/api/openapi.json` (the content endpoint and `ImageType`)
- `/home/user/admin-pan/src/features/bug-reports/api/queries.ts`
- `/home/user/admin-pan/src/lib/query-client.ts`

### Findings

1. **The client rejects every image response.** In `client.ts`, `onResponse` (lines ~67-90) treats any non-empty 2xx body that is not `application/json` as an error. It also adds `Accept: application/json` to every request. As it stands, every image download fails.

2. **The API contract is in good shape.**
   - `GET /api/v1/bug-reports/{report_id}/attachments/{attachment_id}/content` needs `admin:bug-reports:read`.
   - A 200 returns `image/png|jpeg|webp|gif`. Errors come back in the JSON envelope: 401, 403, 404 (`attachment_unavailable`), 422 and 503 (`attachment_storage_unavailable`).
   - The server sends `nosniff`, CSP `sandbox` and `Content-Disposition: attachment`.
   - On upload, the API checks the type by content and caps files at 5 MB and 5 per report.
   - The list metadata (`BugReportAttachmentRead`) has `content_type` (the `ImageType` enum) and `size_bytes`, with no filename and no Drive id.
   - The path holds only two UUIDs, so no token or PII ends up in the URL.

3. **The transport is already safe.**
   - `timedFetch` forces `credentials: 'omit'`, `redirect: 'error'`, `cache: 'no-store'` (the browser's HTTP cache never keeps the PII image) and `referrerPolicy: 'no-referrer'`.
   - `bearerFetch` adds the token through `getAuthClient().fetchWithToken`, and the origin check is in place.
   - `Content-Type` and `Content-Length` are CORS-safelisted response headers, so the API needs no change to its exposed headers.

4. **The current CSP** is `img-src 'self' data:`. `default-src 'none'` means `media-src`, `worker-src` and `child-src` are already locked down. `smoke-image.sh` does not check `img-src` at all today.

5. **Global query defaults are a poor fit for images.**
   - `refetchOnWindowFocus` is on in production, which would download the 5 MB PII image again on every tab focus.
   - Errors of 500 and above are retried 3 times; the ticket wants a retry button for 503 instead.
   - The default `gcTime` (5 min) would keep the image bytes in the cache after the sheet closes.

6. **Residual risk the UI cannot remove.** Untrusted end-user bytes go into the browser's image decoders, on high-privilege staff sessions; libwebp CVE-2023-4863 is an example of such a decoder bug. Loading on click (Q13) and the type allow-list reduce this but do not remove it.

### Recommendations

**R-1: Binary support in `src/api/` (the only place that does HTTP, R2).** Add one function in `src/api/`, e.g. `fetchAttachmentImage(reportId, attachmentId, signal)`, built on the same `timedFetch`, `bearerFetch` and middleware. Do not loosen the JSON check globally. Two ways to do it:
- (a) Use `api.GET(..., { parseAs: 'arrayBuffer', headers: { Accept: 'image/png, image/jpeg, image/webp, image/gif' } })`. In the middleware, let a non-JSON 2xx through **only** when the request path matches `^/api/v1/bug-reports/[uuid]/attachments/[uuid]/content$` **and** the response type is on the allow-list. Every other path keeps today's `invalid_response` behaviour.
- (b) A small dedicated function in `src/api/` that reuses `timedFetch` and `errorFromResponse` and calls `notifyUnauthorized` on 401.

Either way:
- Validate both IDs against the UUID regex before building the request.
- Errors still map to `ApiError`, so 401 goes to the gate and 403 is handled.
- The existing `no-http-outside-api` test stays green; features call the function through a query or mutation hook.

**R-2: Type allow-list. All three checks must agree, otherwise refuse ("Unsupported image type"). Never render on a mismatch.**
1. The metadata `content_type` is in `{png, jpeg, webp, gif}`. If not, show type and size but no load button.
2. The response `Content-Type`, lowercased and with parameters stripped, is the same type as the metadata.
3. The magic bytes of the first 12 bytes match that type:
   - PNG: `89 50 4E 47 0D 0A 1A 0A`
   - JPEG: `FF D8 FF`
   - GIF: `47 49 46 38 37|39 61` (`GIF87a`/`GIF89a`)
   - WebP: `52 49 46 46 ?? ?? ?? ?? 57 45 42 50` (`RIFF....WEBP`)

Then build the blob yourself from the bytes, with `type` taken from a hard-coded constant for the validated type: `new Blob([bytes], { type: ALLOWED[t] })`. Never use `response.blob()`, which inherits the server's type. A blob URL takes the app's origin, so this keeps `image/svg+xml` and `text/html` blobs out of the app origin even if someone later puts the URL in an `href`.

SVG has to be refused explicitly. It is not in the enum and fails the magic-byte check; add a test with an SVG body served as `image/png`, and one with an `<svg` body.

**R-3: Size and decompression bombs.**
- Refuse before reading the body if `size_bytes` or `Content-Length` is over 5 MiB (`MAX_IMAGE_BYTES = 5 * 1024 * 1024`, the API cap).
- After reading, refuse if `byteLength` is over the cap or differs from `size_bytes`. Better still, read with `parseAs: 'stream'` and abort once the cap is passed.
- Pixel bombs: a 5 MB PNG can declare 50000×50000 pixels and crash the tab when decoded. Parse the declared size from the header and refuse if either side is over 16384 or the total is over about 50 megapixels:
  - PNG: IHDR at bytes 16-23
  - GIF: logical screen at bytes 6-9
  - WebP: VP8 / VP8L / VP8X chunk
  - JPEG: scan for an SOF0-SOF15 marker (not C4/C8/CC)

  If JPEG SOF parsing seems too much, at least do PNG, GIF and WebP and record JPEG as a follow-up.
- Load only one image at a time per click. Use `decoding="async"` and a CSS box with `max-width` / `max-height`.
- Animated GIF frame bombs are a residual risk; note it.

**R-4: Blob URL lifecycle.**
- Keep the bytes and URL out of the TanStack Query cache, or if a query is used, set `gcTime: 0`, `staleTime: Infinity`, `retry: false`, `refetchOnWindowFocus: false` and `refetchOnReconnect: false`.
- Create the URL with `URL.createObjectURL` inside the component that shows it, in an effect or after the fetch. Revoke it in cleanup when the image is hidden or collapsed, when the sheet closes, when the report id changes, when it is replaced by a retry, and on unmount.
- Guard against races: use an `AbortController` tied to the component. If the fetch finishes after unmount or abort, do not create a URL. Never let two URLs exist for one slot; revoke the old one before setting the new one.
- Do not add a "copy link" or "open in new tab" `<a href={blobUrl}>`, and keep `blob:` out of every `href`, `src` and `download` other than `<img src>`. Downloading is out of scope; it can be a follow-up, with a fixed filename and the validated type.
- On sign-out, `clearOnAuthChange` clears the query cache, but image state held in a component only goes away when the sheet unmounts. Check that the sheet unmounts or closes on an auth change, or subscribe and revoke.
- Tests: spy on `URL.createObjectURL` and `URL.revokeObjectURL`. Assert one create per load and one revoke per URL on close, on unmount, on report change and on retry. Assert no create when the response arrives after unmount.

**R-5: Errors and retry.**
- 404 (any code, including `attachment_unavailable`) shows "Attachment unavailable" with no retry.
- 503 `attachment_storage_unavailable` shows a "Retry" button the user presses; no automatic retries.
- 403 uses the existing `ForbiddenPanel` / `queryView` pattern (ADR 0004).
- 401 goes to the gate.
- Network, timeout and validation refusals show a generic message.
- Never show the raw response body or put the image URL in any message, log or toast (R5).

**R-6: CSP change (nginx).** In `/home/user/admin-pan/nginx/security-headers.conf`, change only `img-src 'self' data:;` to `img-src 'self' data: blob:;`. Nothing else in the header changes.

In `/home/user/admin-pan/scripts/smoke-image.sh`, add:
- `check "CSP img-src exact" grep -qF -- "img-src 'self' data: blob:;" <<<"$csp"`
- a check that `blob:` appears exactly once in the CSP, so it cannot leak into `script-src`, `connect-src`, `frame-src`, `worker-src` or `default-src`
- for the "nothing else changes" criterion, ideally a byte-for-byte comparison of the whole CSP against the expected string with `@API_ORIGIN@` substituted. If that is too strict, at least add a check for `manifest-src 'self'` and keep the existing checks.

Also confirm nothing else (Dockerfile, `docs/deploy.md`) repeats the CSP string. `docs/deploy.md` mentions it and should be updated to match.

**R-7: PII handling.**
- The images likely contain screenshots with PII. Keep them in memory only: no IndexedDB, no Cache API, no service worker, no persister.
- Alt text: use fixed text such as "Attachment 2 of 3, PNG image, 1.2 MB". Never use reporter data or the description.
- Optional: `draggable={false}` on the `<img>`.

**R-8: Tests (R8).**
- Nothing is requested before the click (assert the fetch mock was not called).
- On click: the Bearer header is attached, there is no `?token` or `access_token` in the request URL, and `Accept` is the image types.
- Each type (PNG, JPEG, WebP, GIF) renders with a `blob:` src.
- Refusals:
  - response type differs from the metadata
  - magic bytes differ from the declared type
  - an SVG body
  - a `text/html` body labelled `image/png`
  - too large by `Content-Length`
  - too large by length read
  - too large by dimensions
- 404, 503 with retry, and 403.
- Revocation (see R-4).
- Unit tests for the magic-byte and dimension parsers.
- A middleware test that a non-JSON 2xx on any **other** path still throws `invalid_response`.

### Risks
- Loosening the client's JSON check too broadly would let any endpoint return non-JSON quietly. Keep it tied to this exact path and the allow-list (R-1).
- A decoder 0-day in an allowed format is residual and needs the API's help. Server-side re-encoding or stripping metadata on upload would be an org-admin-api follow-up. EXIF metadata (GPS, device) in JPEGs is also PII that staff will hold in memory.
- Skipping the dimension cap only costs a crashed tab for one staff member (availability, not code execution), but any end user can trigger it.
- Without `refetchOnWindowFocus: false`, `gcTime: 0` and `retry: false`, the image is downloaded again and kept longer than intended (R5 PII retention). It also breaks the "retry is user-driven" criterion.
- `admin:bug-reports:read` lets the holder see images from every app (spec §5.8 gap, Q16). This ticket does not widen access, but the reviewer should check that nothing grants or works around it.

### Open questions
1. Should JPEG dimension parsing (SOF scan) be in scope, or is a PNG/GIF/WebP header check plus a JPEG follow-up acceptable?
2. Is the API's `size_bytes` guaranteed to equal the body length (no transcoding or proxy changes)? If not, check against the 5 MiB cap only.
3. Should a refusal for metadata or content mismatch be reported anywhere (for example, telling the user to quote `X-Request-ID`)? I suggest showing the request id only, as plain text.
4. Download and "open full size" are not in the acceptance criteria. Can we confirm they are excluded from v1, so no `blob:` URL ever reaches an `href`?
5. Follow-up for org-admin-api (do not change it from this repo): re-encode and strip EXIF on upload, and enforce maximum pixel dimensions on the server.
