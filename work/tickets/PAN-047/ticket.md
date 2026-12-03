# PAN-047: Bug reports: view attached images

| Field | Value |
|---|---|
| State | MERGED |
| Priority | P2 |
| Areas | api, ui, security, a11y |
| Attempts | 2 |
| Created | 2026-11-30 |
| PR | https://github.com/mmlabs-online/admin-pan/pull/48 |

## Goal
Let staff view the images attached to a bug report, loaded only when asked for.

## Spec reference
`docs/spec-v1.md` §5.8; §8 Q13.

## Depends on
PAN-046; org-admin-api ADM-030 (MERGED): `GET /api/v1/bug-reports/{id}/attachments/{attachment_id}/content` (`admin:bug-reports:read`).

## Acceptance criteria
- [ ] Each attachment shows its type and size; nothing is downloaded until the user asks for that image (Q13).
- [ ] The image is fetched with the Bearer header through `src/api/` and shown through a `blob:` URL in an `<img>` only; the URL is revoked when the image or sheet closes; no token in a URL (R5).
- [ ] Only PNG, JPEG, WebP and GIF are shown; any other type is refused.
- [ ] 404 (including `attachment_unavailable`) shows "Attachment unavailable"; 503 `attachment_storage_unavailable` offers a retry; 403 is handled.
- [ ] nginx CSP `img-src` gains `blob:` and nothing else changes; `scripts/smoke-image.sh` asserts it.
- [ ] Images have a text alternative, and controls are labelled and keyboard reachable (R10).
- [ ] Tests: load on click, states above, blob URL revoked.

## Notes / answers from owner
- 2026-11-30 (owner): create this ticket, P2, after PAN-041.
- Touches the nginx security headers: needs the appsec review.
