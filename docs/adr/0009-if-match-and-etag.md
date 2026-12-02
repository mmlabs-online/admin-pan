# ADR 0009: If-Match and ETag on versioned writes

Status: Accepted, 2026-12-02 (PAN-046b)

## Context

org-admin-api versions some resources by `updated_at`: reads return an `ETag`
(`"<digits>"`), writes accept `If-Match`. Server facts (`app/core/etag.py`,
`staff_service.py`):

- A blank `If-Match` means unconditional; `*` means match any; a weak or
  malformed tag gives 412 `precondition_failed`.
- 404 is checked before 412. A no-op write returns 200 with the current row.
- The 200 response of a write carries the new `ETag`.

A header that is dropped, empty or `*` silently turns a guarded write into a
last-writer-wins write, so the client must never send one by accident.

## Decision

1. Only `src/api/etag.ts` parses ETags and builds `If-Match`
   (`parseStrongEtag`, `unwrapWithEtag`, `ifMatchHeader`). Feature code never
   writes the header literal.
2. Only one strong, opaque tag is usable (printable ASCII, 1-64 characters).
   Anything else (absent, empty, `*`, weak `W/`, lists, non-ASCII) becomes
   `null`; the write controls are then disabled ("Can't save safely") and no
   request is sent. The header is never omitted on a versioned write.
3. The base ETag is captured when the user commits to an action (dialog open,
   edit start). The live cache value is not read at submit and the client never
   silently rebases.
4. 412 means: keep the user's input, offer Reload (a new GET). The 412's own
   ETag is never read; nothing auto-merges or retries.
5. A 200 stores the response's ETag only. Without one the cache stores `null`
   (writes fail closed) and the detail is refetched.
6. `setQueryData` runs only while the query key still exists, so a sign-out
   that cleared the cache mid-flight is not undone.
7. Versioned mutations use `retry: false` and are never optimistic (R9).

## Consequences

- PAN-044 and the roles and entitlements writes reuse the helpers.
- Cloudflare can weaken strong ETags on compressed responses. The UI then fails
  closed. Fix on the infrastructure side ("Respect Strong ETags", or
  `Cache-Control: no-transform` on versioned resources). Check once against the
  deployed API in a real browser before release.
- org-admin-api follow-up (low): treat a present-but-blank `If-Match` as 412 or
  428 rather than unconditional.
