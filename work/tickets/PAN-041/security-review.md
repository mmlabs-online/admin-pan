# PAN-041 security review (appsec-engineer)

## Attempt 1

**Findings:** none. Nothing blocks this ticket and nothing needs fixing.

What was checked:
- **Secrets in the bundle (R5).** Scanned `src/api/openapi.json`: no `servers` entry, no URLs, no internal hosts or IPs, no emails, no token-like strings (JWT, `ghp_`, `AKIA`, `sk_live`, `mmk_`) and no example secret values. The `info` block is just the title and version.
- **What ships to the browser.** No production code imports `openapi.json`; the mentions in `role-schema.ts`, `app-schema.ts` and `registry.ts` are comments only. Only test files load it, through `?raw` in `openapi-snapshot.test.ts`, `data.test.ts` and `registry.test.ts`. The full API document does not end up in `dist/`.
- **Permission registry (R4).** `src/lib/permissions/registry.ts` only adds the `admin:bug-reports:*` and `admin:usage:*` keys. The new test checks they exist as `x-permission` in the snapshot. No route, guard or UI permission check changed.
- **Audit-log enums.** The new action and target values for search params in `src/features/audit-log/data/schema.ts` are fixed zod enums: no PII, no XSS risk. Labels are rendered as text.
- **Unchanged areas.** The diff does not touch auth, the HTTP client, nginx/Docker, CI or dependencies (`package.json` and the lockfile are unchanged), so no `pnpm audit` delta.
- **Checks.** `pnpm typecheck` and `pnpm lint` pass. Tests, format and build were not run by appsec.

**Follow-ups (outside this ticket):**
- 💭 The snapshot now includes deployer credentials, app credential issue/revoke and the `token.super_admin_org_issued` action. When a ticket builds UI for these, any one-time secret in a response must be shown once, kept only in component state, never put in a persisted query cache, a URL, a log or a toast, and cleared when the dialog closes (R3/R5). That ticket should get an appsec consult.
- 💭 Audit export (`/api/v1/audit-logs/export`): when it gets UI, the downloaded file name and any export URL must not carry filter values containing PII such as emails (R5). The download should use a blob from `src/api/`, not a navigable URL with a bearer token in the query string.
- 💭 Bug-report attachments and notes are user-written content. The future screen must render them as text only, and attachment links must be scheme-checked (`https:` only) (R6).
