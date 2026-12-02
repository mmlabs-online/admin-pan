## Findings

**Endpoint contract** (org-admin-api `app/modules/bug_reports/router.py:207-251`, `staff_service.py:86-122`)
- `GET /api/v1/bug-reports/{report_id}/attachments/{attachment_id}/content`. Permission is `admin:bug-reports:read`. It is already in `src/api/schema.d.ts:1112`. It is not audited.
- 200 headers: `Content-Type` is the stored type, one of `image/png|jpeg|webp|gif`. The stored type comes from the magic bytes and the API never re-encodes. `Content-Length` is the stored `size_bytes`. `Content-Disposition: attachment; filename="<id>.<ext>"`. `Cache-Control: no-store`. `X-Content-Type-Options: nosniff`. `Content-Security-Policy: default-src 'none'; sandbox`. `Cross-Origin-Resource-Policy: same-origin`.
- Max size is 5 MiB (`MAX_ATTACHMENT_BYTES`). The API checks the size at upload.
- `attachments[]` in `BugReportRead` is `{id (uuid), content_type: ImageType, size_bytes: number, created_at}`. It is optional (`attachments?:`) in the generated types. There is no filename and no Drive id.
- The API fetches the first chunk before it sends 200, so a storage failure comes back as an error envelope. It does not come back as a half-sent 200. If the body is not exactly `size_bytes` long, the stream aborts. The client sees a network or fetch failure, not a short 200.
- Error mapping:

| Case | Status and code | Notes |
|---|---|---|
| Unknown report or attachment | 404 `not_found` | |
| File deleted (`file_deleted_at`) | 404 `attachment_unavailable` | |
| Drive reports not_found, not_configured, invalid_input or too_large | 404 `attachment_unavailable` | These are all treated as "gone". |
| Drive unavailable or rate_limited | 503 `attachment_storage_unavailable` | `details.retryable=true` and `Retry-After: 30` |
| Other Drive failure (auth_failed, quota_exceeded, rejected) | 503 `attachment_storage_unavailable` | `details.retryable=false`, no `Retry-After` |

- 403 and 401 come from the usual permission dependency.

**Current client** (`src/api/client.ts`) blocks binary bodies as it stands:
1. `onResponse` runs for every OK response. It reads `response.clone().text()`, then throws `ApiError{kind:'invalid_response'}` if the body is not JSON. An image body would always throw. The clone also reads the whole 5 MiB body as text.
2. The client default is `headers: {Accept: 'application/json'}`. The endpoint ignores Accept, but the request should not claim JSON for an image.
3. The GET timeout is 15 s. That is probably fine for 5 MiB, but it covers the whole body read.
4. `cache: 'no-store'`, `credentials: 'omit'` and `redirect: 'error'` are forced. They suit this call. The Bearer token is added by `bearerFetch`.
5. `errorFromResponse` already parses error envelopes for non-OK responses and keeps `retryAfter`. So 404 and 503 map to `ApiError` with `status`, `code` and `details` without changes.

**CSP** (`nginx/security-headers.conf:1`, `docs/deploy.md:57`): `img-src 'self' data:`. `scripts/smoke-image.sh:82` already reads the CSP header value. The change is `img-src 'self' data: blob:`. `connect-src` already allows the API origin, so no other directive changes. The API response CSP (`default-src 'none'; sandbox`) does not affect a `blob:` image, because the blob is created in our origin.

## Recommendations

1. **Binary body through `src/api/`** (AC 2). Keep openapi-fetch, since the ticket says "with the existing client". Add a small helper in `src/api/`, for example `fetchAttachmentBlob(client, reportId, attachmentId, {signal})`. It calls `client.GET(path, {params:{path:{report_id, attachment_id}}, parseAs:'blob', headers:{Accept:'image/png, image/jpeg, image/webp, image/gif'}, signal})`. Then `unwrap`. `parseAs:'blob'` makes openapi-fetch call `response.blob()` after the middleware. The header override for `Accept` should merge per-call with the default. Check this in a test.
2. **Middleware change** (required). In `onResponse`, skip the JSON-text check when the response is OK and `content-type` is one of the four image types. Do this check on the header only, with no clone and no `.text()`. Anything else on a 2xx still goes through the existing rule. Keep the check narrow, so JSON endpoints keep rejecting non-JSON bodies. Add `client.test.ts` cases: an image 200 passes, a `text/html` 200 still throws `invalid_response`, and the image does not get read as text.
3. **Verify the type again in the helper** (AC 3). Check `blob.type` and the `Content-Type` header against the four-type allowlist. Also check it against the `content_type` from `attachments[]`. If either one differs, refuse and show "Attachment unavailable" or a distinct "unsupported type". Never put an unlisted type in an `<img>`. Treat `image/svg+xml` and everything else as refused. The `nosniff` header and the API check are defence in depth, not a replacement. Optionally refuse when `blob.size` differs from `size_bytes`.
4. **State handling** (AC 4). Per attachment, use a `useMutation`-like or on-demand `useQuery` with `enabled:false` plus `refetch`. The first option is simpler: it keeps the blob out of the query cache and avoids `gcTime` retaining 5 MiB blobs. Map errors this way:
   - `status 404`, any code: "Attachment unavailable", with no retry button.
   - `status 503` with code `attachment_storage_unavailable`: show a retry button. If `details.retryable === false`, say storage is unavailable and do not suggest an immediate retry. If `retryAfter` is set, you can disable the button for that many seconds (30).
   - `403`: use the existing `forbiddenCopy` / `handleServerError` path.
   - `network`, `timeout` and `aborted` kinds: a generic retry. A mid-stream abort shows up here.
5. **Object URL lifecycle** (AC 2, R5). Create the URL with `URL.createObjectURL(blob)` and keep it in component state. Revoke it in the effect cleanup, when the image is closed, and when the sheet closes or unmounts. Also revoke when the user switches reports (key by `attachment.id`). If a fetch resolves after unmount, abort it with `signal` and never create the URL. A test should spy on `URL.revokeObjectURL`.
6. **Display.** Show the type and the size (formatted from `size_bytes`) from `BugReportRead.attachments`, with no network call at render. Use `attachments ?? []` because the field is optional in the types. A "Load image" button per attachment, with an accessible name that includes the type and the size. The `<img>` needs an `alt` text built from our own data (for example "Attachment 1 of 3, PNG image"), not from the content. Add the attributes `referrerPolicy="no-referrer"` and `decoding="async"`. The image is not in a link, and no download link is offered.
7. **Cache.** The API sends `no-store` and the client forces `cache:'no-store'`. Do not add client-side caching of bytes beyond the component's lifetime.
8. **CSP.** Change only `img-src` to `'self' data: blob:` in `nginx/security-headers.conf`, and update the table in `docs/deploy.md:57`. In `scripts/smoke-image.sh` assert the `img-src` token with `blob:`. It is better to assert the full CSP string, or to assert the other directives are unchanged, to cover "nothing else changes". Check that the smoke check at line 82 does not already compare to a fixed string that would need the same edit.
9. **Doc fix.** `docs/spec-v1.md:106` says "a missing file shows 'attachment unavailable'". Keep that wording, which matches the ticket.

## Risks

- The middleware change (rec 2) is the main risk. If it is too wide, bad JSON endpoints stop being detected. Keep it limited to the four image types and cover it with tests.
- Cloning a response and reading it as text for a 5 MiB image costs memory and time. It would also break the blob parse, so the early return must come before the clone.
- `parseAs:'blob'` in openapi-fetch gives `data` typed as `Blob` only if the generated types describe the 200 content correctly. The generated schema lists four image content types with `format: binary`. The type may come out as `string` or `unknown`, so the helper needs a cast to `Blob` with a runtime `instanceof Blob` check.
- A 503 with `retryable:false` will never recover by retrying (auth_failed, quota_exceeded, rejected). A plain retry button there would invite loops. Retries should be manual only, not automatic.
- 404 hides several causes (file deleted, never configured, too large, invalid). The UI cannot tell them apart, and should not guess.
- The 15 s GET timeout covers the whole body read. A slow link could abort a 5 MiB image. Consider a longer `timeoutMs` for this call or accept the retry path.
- `blob:` in `img-src` also allows any blob image the app creates. It is acceptable here, because only image blobs from the helper's allowlist are shown. The CSV downloads use `blob:` links, which are not affected.
- Stale `attachments[]` after a reload of the report: a deleted file shows as available until clicked. This is expected, and the 404 path covers it.

## Open questions

1. Should the UI refuse an image when the response `Content-Type` differs from `attachments[].content_type`, or trust the response header only? I recommend refusing.
2. Is a per-call `timeoutMs` override wanted, or is the 15 s GET timeout acceptable for 5 MiB?
3. Should several attachments be allowed open at once? Holding several blob URLs costs memory (max 5 MiB each). It is probably fine.
4. Does the appsec review want the smoke test to compare the whole CSP string?
5. For a 503 with `retryable:false`, should the UI show the retry button at all? I suggest hiding it and showing a message that points to an admin.

Relevant files: `/home/user/admin-pan/src/api/client.ts`, `/home/user/admin-pan/src/api/errors.ts`, `/home/user/admin-pan/src/api/schema.d.ts`, `/home/user/admin-pan/nginx/security-headers.conf`, `/home/user/admin-pan/scripts/smoke-image.sh`, `/home/user/admin-pan/docs/deploy.md`, `/home/user/mmlabs-online/org-admin-api/app/modules/bug_reports/router.py`, `/home/user/mmlabs-online/org-admin-api/app/modules/bug_reports/staff_service.py`.
