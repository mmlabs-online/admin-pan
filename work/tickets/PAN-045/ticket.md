# PAN-045: Export the audit log as CSV

| Field | Value |
|---|---|
| State | PLANNING |
| Priority | P2 |
| Areas | api, ui, security |
| Claimed by | claude@2026-12-06T06:08Z |
| Attempts | 0 |
| Created | 2026-11-30 |
| PR | — |

## Goal
Let staff download the filtered audit log as CSV through the API export (the client-side export was removed in PAN-016).

## Spec reference
`docs/spec-v1.md` §5.5. Export is not named there; owner put it in scope on 2026-11-30. Separate from Reports (§5.7, PAN-021).

## Depends on
PAN-016 (DONE); PAN-041; org-admin-api ADM-022 (MERGED): `GET /api/v1/audit-logs/export` (`admin:audit:read`, same filters, no `limit`/`offset`, headers `X-Export-Truncated` and `X-Export-Row-Count`).

## Acceptance criteria
- [ ] An Export CSV action on `/audit-log` sends the current filters with the Bearer header through `src/api/`; no token in a URL (R5).
- [ ] The file is saved under the API's `Content-Disposition` name or a fixed safe fallback.
- [ ] When `X-Export-Truncated` is true, staff are told how many rows were exported and that they must narrow the date range.
- [ ] The action is gated by `admin:audit:read` and says each export is recorded in the audit log.
- [ ] Tests: filters sent, download, truncated notice, 403, 422, network error, double click blocked.

## Notes / answers from owner
- 2026-11-30 (owner): added to the backlog (feature review of 2026-11-30; proposed priority accepted).
