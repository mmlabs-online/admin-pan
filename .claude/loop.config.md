# Loop config — admin-pan

Project-specific settings for the spaceM project-kit commands (`/run`, `/ticket`, `/bug`, `/solo`, `/status`)
and the `planner` / `implementer` / `reviewer` agents. Written by `/apply-kit`, then owned by this project:
a kit upgrade never overwrites this file. Keep it short; rules themselves live in `CLAUDE.md`.

## Identity
- Ticket prefix: `PAN` (tickets `PAN-001`…; bugs `BUG-001`…).
- Ticket IDs: `PAN-NNN` for every ticket that is not a bug.
  <!-- Optional scope-item IDs: when a scope source numbers its items, tickets for those items reuse the item ID,
       e.g. "`F-xxx` from `docs/feature-list.md` (`F-xxx.n` for a split); `PAN-NNN` for everything else". -->
- Owner: Ming. Reports to Ming in Vietnamese. Ming merges every PR; agents never approve, merge or enable auto-merge.

## Selection
<!-- board: first runnable row in work/backlog.md order (row order is run order).
     priority: P0 > P1 > P2 > P3, then board order. -->
- Pick order: `priority` (as the pre-kit loop: priority, then board order; dependencies also follow the
  "Order of work" line in `work/backlog.md`).

## Scope sources
<!-- Files the planner quotes. Order = precedence. -->
- `docs/spec-v1.md` — product scope; wins over CLAUDE.md and tickets on scope (flag conflicts).
- `docs/adr/` — accepted decisions.
- API contract (read, never guess field names, status codes or permissions): org-admin-api `docs/spec-v1.md`,
  `docs/identity-architecture.md` (§4 endpoints, §6 client libraries), its OpenAPI (`src/api/openapi.json` snapshot,
  or routers/schemas in `mmlabs-online/org-admin-api` `app/modules/*/`).
- `work/decisions.md`

## Prepare
<!-- Run by /run step 0 so checks can run (install, local DB…). "None" if nothing. -->
- `sha256sum -c vendor/SHA256SUMS && pnpm install --frozen-lockfile`
- Cloud sandbox: set `PLAYWRIGHT_CHROMIUM_PATH=/opt/pw-browsers/chromium` for `pnpm test` / `pnpm e2e`; elsewhere
  `pnpm test:browser:install` once.

## Checks
<!-- Every one must pass before a PASS. Omit a row that does not exist. -->
| Check | Command |
|---|---|
| format | `pnpm format:check` |
| lint / typecheck | `pnpm typecheck && pnpm lint` |
| API types in sync | `pnpm api:types && git diff --exit-code src/api/schema.d.ts` |
| test | `pnpm test` |
| build | `pnpm build` |
| e2e | `pnpm e2e` — only when the plan lists e2e tests or the diff touches routing / auth flows |

Bug test level: Vitest browser mode (real Chromium: CSS, focus, browser APIs); `scripts/smoke-image.sh` for nginx
headers / CSP / caching; Playwright e2e (`pnpm e2e`) for multi-page flows (ADR 0003). When none can see the bug, a
one-off Playwright check recorded in impl-log.

## Plan approval gate
<!-- high-paths: only tickets touching a High path (TuDoCuaTui default).
     high-paths+P1: also every P1 ticket (spaceM CLAUDE.md §8). -->
- Policy: `high-paths`

## High paths
<!-- Mirror of `high:` in .github/risk-tiers.yml. Money, secrets, prod deploy config, mail sending, DB migrations. -->
- `.github/risk-tiers.yml`
- `.github/workflows/release*`, `.github/workflows/deploy*`
- `Dockerfile`, `nginx/**` (production image, CSP and security headers — R6)
- `src/api/auth-client.ts`, `src/api/public-auth.ts`, `src/stores/auth-store*` (token handling — R3)
- `vendor/**` (vendored `@mmlabs/auth-client` tarball and its checksums)

## Consult
<!-- Area → specialist agent (read-only, at PLAN). -->
| Area | Agent |
|---|---|
| architecture | `software-architect` |
| ui | `frontend-developer` |
| ux | `ux-architect` |
| security | `security-architect` |
| auth | `identity-access-engineer` |

## Review triggers
<!-- Run in parallel with `reviewer`. A 🔴 finding turns PASS into REWORK. -->
| Agent | Output file | Areas | Changed paths |
|---|---|---|---|
| `accessibility-auditor` | `a11y-review.md` | ui, ux, a11y | `src/features/**/*.tsx`, `src/components/**/*.tsx` |

## Cost controls
<!-- Defaults shown; set `off` for projects that want the full loop on every ticket. -->
- Fast lane: `on` — Size XS/S tickets with Gate `none` skip consult; planner runs on sonnet.
- Small-diff review: `on` — diff < 100 changed lines and no High path → reviewer on sonnet.
- Max consultants: `2` per ticket (`0` = no limit).

## Model overrides
<!-- agent: model (opus | sonnet | haiku). Beats the agent file and Cost controls. Empty = kit defaults. -->
- —

## Batch
<!-- Used by /run-batch. -->
- Batch size: `5`
- Auto-merge Low: `off` — mirror of `auto_merge` in spaceM `bootstrap/projects.yaml`; only Ming changes it.
  `on` lets `/run-batch --auto-merge` squash-merge Low-tier PRs. Medium needs Ming's per-ticket "merge approved" in the
  batch approval round; High is never merged by an agent.
- Merge method: `squash`

## /solo limits
<!-- Besides ~50 lines / 3 files / High paths, /solo must stop for: -->
- Secrets, auth, data layer contracts.
- A new screen or route, permission logic (R4), anything in `src/api/` (R2), new dependencies, `VITE_*` config.

## Domain focus
<!-- Edge cases the planner and reviewer must cover. -->
- No backend here (R1): a missing API endpoint or field is an org-admin-api follow-up (`org-admin-api: …`), never a
  UI workaround or mock in production code. Never change org-admin-api from this repo.
- Cross-repo dependencies are written `org-admin-api <ID>` and checked in `mmlabs-online/org-admin-api`
  `work/backlog.md` on `main`.
- Every screen: loading, empty, error, 403 and happy states; API mocked at the network layer (MSW), never a real
  server and never `api.mmlabs.online` from tests. Query by role/label.
- Each route/action declares the `admin:<resource>:<action>` permission its API endpoint declares; a 403 is always
  handled (R4). Destructive or access-changing actions: confirmation naming the target, not optimistic, invalidate
  queries after success (R9).
- Types only from the generated `src/api/schema.d.ts`; error envelope `{"error": {...}}`, `Page<T>` (`limit` ≤ 100,
  `offset`), ETag / `If-Match` (ADR 0009).
- Tokens in memory only (R3); no tokens, passwords or full emails in logs, URLs or tickets (R5); no HTML sinks (R6).
- WCAG 2.2 AA (R10); UI language and locale per ADR 0008.
- Bug severity (`/bug`): S1 = security (token persisted or leaked, PII in URLs/logs, XSS sink, a control that acts
  without its `admin:*` permission), a destructive or access-changing action hits the wrong target or skips its
  confirmation (R9), or a core flow is impossible (sign in, list or act on users / organizations / roles);
  S2 = broken with a workaround, misleading UI (wrong state, swallowed API error or 403), or a WCAG failure that
  blocks a keyboard / screen-reader task; S3 = cosmetic. `Found in`: release tag, production
  `admin-portal.mmlabs.online`, local dev or mock data.

## Guardrails
<!-- Commands and actions agents must never run in this project. -->
- Never read `.env*` values; never touch hosting or production dashboards.
- Never push a `release/*` branch or a `v*` tag (that releases and deploys); never edit `mmlabs-online/deployment`.
- Never edit `mmlabs-online/org-admin-api` from this loop; API gaps become follow-ups.
- Never edit `src/components/ui/` (generated shadcn primitives) except to fix a bug the ticket names.
- Never edit `plan.md`, `impl-log.md`, `review.md` to change an outcome.
