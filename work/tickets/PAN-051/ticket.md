# PAN-051: Apps: open an app's own admin panel and set its admin_url

| Field | Value |
|---|---|
| State | BACKLOG |
| Priority | P2 |
| Size | S |
| Areas | api, ui, security, a11y |
| Gate | none |
| Depends on | org-admin-api `admin_url` ticket (to be created from `work/org-admin-api-requests-2026-12-14.md`; write its ID here once known) |
| Needs Ming | — |
| Attempts | 0 |
| Created | 2026-12-14 |
| Claimed by | — |
| PR | — |

## Goal
Staff open each app's own admin UI straight from the Apps page, and set or clear that URL in the app form, so they
no longer have to know or type each app's admin address.

## Scope reference
- `docs/spec-v1.md` §5.4.1 "Open an app's own admin panel"; owner answers §8 Q17–Q21 (2026-12-14).
- Existing feature: Apps table, detail sheet and app form (`src/features/apps/`), `src/lib/safe-external-href.ts`.
- Rules: R1 (no invented URL), R4 (permissions), R6 (scheme check before `href`), R8, R10.

## Scope
- Refresh `src/api/openapi.json` from org-admin-api `main` and regenerate `src/api/schema.d.ts` (field `admin_url`).
- Row action "Open admin panel" and a link of the same name in the app detail sheet. The link opens in a new tab
  with `rel="noopener noreferrer"` and an external-link icon, and the sheet shows the host next to it.
- Optional "Admin panel URL" input in the app form, on create and edit. An empty value sends `null`, which clears
  the URL.

## Out of scope
- Any org-admin-api change (validation per Q17, storage and audit are the API's).
- Checking whether the URL is reachable (Q20), iframe embedding, SSO hand-off, per-app admins (Q16).
- Building the URL from `origins` or any other field (R1).

## Acceptance criteria
- [ ] An app whose `admin_url` passes `safeExternalHref` (https; `http` only for `localhost` / `127.0.0.1`) shows
      "Open admin panel" in its row actions and in the detail sheet, with the host shown in the sheet. The link
      opens a new tab with `rel="noopener noreferrer"` and has an accessible name that includes the app key.
- [ ] An app with `admin_url: null` has no row action, and its detail sheet says "No admin panel". A value that
      fails the check (for example `javascript:…` or a relative URL) is never rendered as a link; it shows as plain
      text.
- [ ] A disabled app still shows the link, with an "app is disabled" note next to it (Q18).
- [ ] The link is shown to anyone who can see the Apps page (`admin:apps:read`). Only callers with
      `admin:apps:create` / `admin:apps:update` see the URL input (Q19, R4).
- [ ] The app form sets `admin_url` on create and edit, and clearing the input sends `null`. A 422 from the API
      shows on the field (linked error, R10), and a 403 is handled (ADR 0004). Apps queries are invalidated after a
      successful save.
- [ ] The types come from the regenerated OpenAPI schema; no hand-written `admin_url` type (R2).

## Technical notes
- Files: `src/api/openapi.json`, `src/api/schema.d.ts`, `src/features/apps/data/app-schema.ts`,
  `components/apps-row-actions.tsx`, `components/app-detail-sheet.tsx`, `components/app-form-dialog.tsx`, the
  matching tests, and `test-data.ts` / mock data.
- `safeExternalHref` today allows any `http` host. The localhost-only rule for `http` (Q17) needs a small,
  unit-tested extension or a wrapper; the planner decides which.
- Risks / open questions: the API's behaviour when a host is removed from `origins` (left open in the request to
  org-admin-api) can leave a stored URL whose host is no longer an origin. The UI still just applies its own check.

## Test plan
- Unit: the scheme/host check (https any host; http only localhost / 127.0.0.1; `javascript:`, `data:`, relative
  and protocol-relative rejected); the form schema for `admin_url` (empty → `null`).
- Component (Vitest browser): row action shown / hidden / unsafe value; detail sheet link, host and "No admin
  panel"; disabled note; form set, clear, 422 on the field, 403; URL input hidden without the update permission.
- Manual: with a local org-admin-api, set a URL on an app and open it from the row and from the sheet.

## Notes / answers from Ming
- 2026-12-14: Q17 = (b); Q18–Q21 as proposed (spec §8).

## Handoff
