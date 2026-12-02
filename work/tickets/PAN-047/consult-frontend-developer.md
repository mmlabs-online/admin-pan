## Findings

1. **Blocker: the API client cannot return a binary 200.** `/home/user/admin-pan/src/api/client.ts` `onResponse` clones every ok response, reads `text()`, and throws `ApiError{kind:'invalid_response'}` unless the body is empty or valid JSON with a JSON content-type. A PNG body would hit that branch. The client also sets a default `Accept: application/json`. `unwrap` only handles `data`. The typed GET for `/api/v1/bug-reports/{report_id}/attachments/{attachment_id}/content` (already in `schema.d.ts` and `openapi.json`; 200 is `image/png|jpeg|webp|gif`, binary) therefore needs client work. Candidates are a per-call `parseAs:'blob'` plus `Accept: image/*`, and a middleware bypass for the 200 case. The bypass must only skip the JSON check when the content-type is one of the 4 image types, and must not read `text()` of a large body. Error responses (401/403/404/422/503) are JSON envelopes and already go through `errorFromResponse`, `notifyUnauthorized` and `retryAfter`.
2. Current sheet state: the "Attachments" row in `bug-report-detail-sheet.tsx` (about line 303) only shows a count via `attachmentsText`. `BugReportAttachmentRead` has `id`, `content_type` (enum `ImageType`), `size_bytes` and `created_at`, and has no filename. `DetailBody` is rendered only when the detail is loaded. The sheet is mounted per `reportId` (the parent unmounts it on close; the sheet is `<Sheet open>` and `onClose` is delegated).
3. The existing test for the sheet's attachments row (`bug-report-detail-sheet.test.tsx` ~line 401) says "no image request". Keep that assertion. `fakeApi` in `@/test-utils/api` records `seen` requests, and `makeReport`/`writableApi` in `test-fixtures.tsx` serve GET/PATCH only. They need a content route added.
4. CSP today: `nginx/security-headers.conf` and `docs/deploy.md:57` both have `img-src 'self' data:`. The change is `img-src 'self' data: blob:`. `scripts/smoke-image.sh` must assert that `blob:` is in `img-src`. It should also assert that `script-src`, `connect-src` and `default-src` are unchanged and that `blob:` appears in no other directive. `blob:` is in `img-src` only; the PAN-022 note said not to add it because there were no blob images then, and PAN-046 deferred it to this ticket.
5. Error mapping: `bug-reports/data/errors.ts` has no attachment mapper, so one is needed. Use `isForbidden` and `forbiddenCopy` for 403. For 404, any 404 (`attachment_unavailable` or an unknown report) shows "Attachment unavailable". For 503, `code==='attachment_storage_unavailable'` offers Retry. Show fixed copy only (R5; never `error.message`). Other errors show a generic message with Retry.

## Recommendations

**Component structure (AC1, AC2, AC4, AC5)**
- Add `bug-report-attachments.tsx`, replacing the count-only Field with a `<section>` (h3 "Attachments") that is passed `reportId`, `attachments` and `api`. Keep the count as the heading or description if you like. Each item renders as a list item with type label ("PNG image"), a formatted size (check `@/lib/format` for a bytes helper; if none, add one with unit tests), and a button "View image" with `aria-label` like "View PNG image, 120 KB (attachment 1 of 2)".
- Types outside the 4 allowed: do not render a button; show "Unsupported type" text. Do not request the file. Guard at two points: before the request, and after the response by checking `blob.type` / `Content-Type` against the allow-list. Never trust the list's `content_type` alone, since the server may be wrong. Refuse with fixed copy "This file type can't be shown." A type from data must also never reach `<a href>` or a download link.
- Do not set `blob.type` from the data. Create the object URL from the received Blob only after the type check. Show only through `<img src={blobUrl} alt=... />`: no `<a href={blob}>`, `<iframe>`, `<object>`, `window.open`, or drag-to-open.
- Alt text: the image has no filename or description. Use `alt='Attached image 1 of 2 (PNG, 120 KB) for bug report 0b9c6a2e'` or similar. Do not use the report's description, which is unsanitised user text. Set `width`/`height` constraints with `max-w-full`, and add `referrerPolicy='no-referrer'`, `decoding='async'`, `draggable={false}`.

**Blob lifecycle: use local state plus a mutation or a manual fetch, not `useQuery` cache (AC2)**
- Reason: a TanStack Query cache holding a Blob has `gcTime` and key semantics that don't map to URL revocation. `gcTime` removal does not fire an effect, so the URL could leak or be revoked while the `<img>` still shows. Bug-report data is deliberately held only 5 s (`BUG_REPORTS_GC_TIME_MS`) and cleared on auth change. The image also should not be refetched on window focus/reconnect, and `staleTime` is not wanted.
- Recommended: a `useAttachmentImage(reportId, attachment, api)` hook. Use `useMutation` (`retry:false`, `meta:{handlesOwnErrors:true}`, no key sharing) to fetch the Blob. The state is a discriminated union `idle | loading | ready{url} | error{kind}`. Alternatively, a disabled `useQuery` with `gcTime:0`, `staleTime:Infinity`, `refetchOn*:false`, `retry:false` triggered by `refetch()` could work, but the component still has to create and revoke the URL itself.
- Creating the URL: only on success, in the mutation's `onSuccess` or in an effect, not during render. Keep the URL in state. A `useEffect(() => () => URL.revokeObjectURL(url), [url])` keyed on the URL revokes on change and on unmount. Don't create the URL in the effect body in a way that StrictMode double-invocation would revoke the one in use (create it in the success handler and hold it in state; the cleanup effect depends on `url` only).
- Revocation triggers to cover:
  1. Unmount of the sheet (the `Sheet`'s `SheetContent` unmounts its children on close with Radix; confirm in the test with `onClose`/rerender).
  2. `reportId` change: key the attachments component with `key={reportId}` so state resets. Also reset when `attachment.id` changes (key by `${reportId}:${attachment.id}` on each item).
  3. A "Hide image" control: revokes and returns to `idle` (the ticket says "when the image or sheet closes"). Provide it, so the AC wording "image closes" is met. Move focus back to the "View image" button after hiding.
  4. Report refetch that removes the attachment from the list: the item unmounts, which revokes.
  5. Sign-out / `clearOnAuthChange`: the gate unmounts the app, which revokes. A 401 during fetch is handled by the client.
- Abort: pass an `AbortSignal` (an `AbortController` stored in a ref, aborted on unmount/hide/report change) so a slow response does not create a URL after unmount. If a response arrives after abort or unmount, never create a URL (check an `active` flag). Without this, a URL created late would never be revoked (leak).
- Limit: apply a size cap before fetching, using `size_bytes` (for example refuse above a limit such as 10 MB; propose the API's own upload cap) and also check `blob.size`. Open question below.
- Double click: disable the button while loading; the second click must not send a second request. A re-click after Hide fetches again (nothing is cached; acceptable and simple).

**State handling (AC4, AC7)**
- Loading: button `aria-busy` / disabled, and a `role='status'` text "Loading image…" in the item; announce through the existing `announce` live region or the item's own status element so the screen reader hears it once.
- 404: `role='alert'`, "Attachment unavailable". No retry (the file is gone). Do not invalidate the report, since the report may still exist. A 404 for the report itself also lands here; the sheet's own report query handles the gone-report state separately.
- 503 `attachment_storage_unavailable`: "Image storage is unavailable right now." plus a Retry button. Retry is a fresh user-initiated fetch. Optionally honour `retryAfter` by showing it, but do not auto-retry.
- 403: `ForbiddenPanel variant='inline'` (copy from `forbiddenCopy(error)`). Note the sheet itself needs `admin:bug-reports:read`, so 403 here is rare (permission revoked mid-session) but R4 requires it to be handled and tested.
- Other (network, timeout 15 s per the client, invalid_response, 422 `unprocessable`): generic "Couldn't load this image." with Retry.
- Focus: after an error appears, keep focus on the same item's button (not stolen). After success, keep focus on "Hide image".

**Tests (Vitest browser mode, AC7)**
Extend `fakeApi`/fixtures with a content route returning `new Response(bytes, {headers:{'content-type':'image/png'}})` (a real 1x1 PNG so the `<img>` decodes and `naturalWidth>0`). Spy on `URL.createObjectURL`/`revokeObjectURL` (wrap the real ones with `vi.spyOn`, which keeps the real blob URL working).
1. No request to `/content` before the click (`seen` has only the report GET), with a 2-attachment report showing both type and size.
2. Click: exactly one GET to the correct path, `Authorization` Bearer present (via the fake bearer fetch, as in `client.test.ts`), the URL contains no token or query string, the `<img>` `src` starts with `blob:`, and alt text is present.
3. Revoked: on Hide, on unmount (`screen.unmount()`), on `reportId` change (rerender), and each created URL is revoked exactly once (`createObjectURL.mock.results` vs `revokeObjectURL` calls); also a late response after unmount creates no URL.
4. Type refusal: list `content_type` outside allow-list (cast fixture) shows no button; and an allowed list type whose response is `text/html` or `image/svg+xml` is refused with no URL created.
5. 404 `attachment_unavailable` shows "Attachment unavailable" with no Retry; 503 `attachment_storage_unavailable` shows a Retry that sends a second request and succeeds; 403 shows the forbidden panel; network error shows generic copy.
6. Client-level unit test in `client.test.ts`: binary 200 with an image content-type is returned as a Blob and not rejected as `invalid_response`; a 200 with a non-image, non-JSON body still is rejected; `Accept` is `image/*` for this call only.
7. A11y: button reachable by keyboard (Tab, Enter, Space) and named; `role=alert` announcements.
8. `scripts/smoke-image.sh`: assert the `img-src` line contains `blob:`, and assert the rest of the CSP is byte-identical to the expected string (the cheapest way is to compare the whole header against an expected constant).

**API layer (R2)**: put the fetch in `src/api/` or in `features/bug-reports/api/queries.ts` through the typed client only (no raw `fetch` — `no-http-outside-api.test.ts` enforces this). Do not add a URL builder that could be used outside the bearer path.

## Risks
- The client invalid-response check is the main schedule risk (touches the shared client used by every screen); a mistaken bypass could weaken the "invalid response" protection. Scope it by content-type allow-list and status 200 plus the specific path only if you can, and keep existing tests green.
- Leaked blob URLs if the fetch resolves after unmount/hide, or if the URL is created in render under StrictMode. Cover with the abort plus the `active` check, and test it.
- Large files: no `Content-Length` guard means a big blob in memory; mitigate with the `size_bytes`/`blob.size` cap.
- SVG/HTML served with an allowed list type: the post-fetch Blob type check is the defence. `<img>` with a `blob:` SVG does not run scripts, but the type check keeps AC3 true.
- CSP: `blob:` in `img-src` is the only change. Make sure `nginx/security-headers.conf`, `docs/deploy.md:57` and the smoke script change together, and that no `connect-src blob:` is added (the fetch goes to the API origin, not a blob).
- EXIF / image content is user-supplied and may contain sensitive data (PII). Don't log, persist or put the image in a query cache that outlives the sheet; the local-state design above also means no cached copy remains after close.
- Memory: many large images opened in one sheet; consider showing one at a time or hiding automatically when another opens (open question).

## Open questions
1. Max image size: does org-admin-api document an upload cap (so the UI can refuse above it)? If not, what limit should the UI use?
2. May several images be open at once, or only one (auto-hide the others)?
3. Is a "Hide image" control acceptable UX, or should the image stay until the sheet closes? The AC says "when the image or sheet closes", so I assume a Hide control exists.
4. Client approach: may the shared client (`src/api/client.ts`) be changed in this ticket (needed, since binary 200 is currently rejected), or should a separate small helper in `src/api/` do the binary GET with the same bearer transport and error mapping?
5. 404 without the `attachment_unavailable` code (unknown report): show the same "Attachment unavailable" (my recommendation) or the sheet's "report no longer exists"?
6. Should alt text mention the attachment's position only, or can the planner allow a user-editable caption later (there is no filename in the API)?

Files: /home/user/admin-pan/src/features/bug-reports/components/bug-report-detail-sheet.tsx, /home/user/admin-pan/src/api/client.ts, /home/user/admin-pan/src/features/bug-reports/api/queries.ts, /home/user/admin-pan/src/features/bug-reports/data/errors.ts, /home/user/admin-pan/src/features/bug-reports/components/test-fixtures.tsx, /home/user/admin-pan/nginx/security-headers.conf, /home/user/admin-pan/docs/deploy.md.
