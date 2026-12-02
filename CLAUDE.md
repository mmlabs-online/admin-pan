# admin-pan

Admin web UI for the whole **mmlabs** ecosystem. Internal staff use it to manage organizations, users, apps, roles, entitlements and to read the audit log. It has **no backend of its own**: every read and write goes through **org-admin-api** (`mmlabs-online/org-admin-api`, `https://api.mmlabs.online/api/v1`), and staff sign in with their mmlabs Identity account.

- Product spec: [docs/spec-v1.md](docs/spec-v1.md) — source of truth for scope. If this file, a ticket and the spec disagree on scope, the spec wins; flag the conflict.
- API contract: org-admin-api's `docs/spec-v1.md`, `docs/identity-architecture.md` (§4 endpoint list, §6 client libraries) and its OpenAPI at `/openapi.json`. **The API owns business rules and authorization; this repo only presents them.**
- Decisions: [docs/adr/](docs/adr/).
- Workflow (tickets, agents, commands): see **Workflow** below — the spaceM project-kit loop, settings in `.claude/loop.config.md`.

---

## Stack

Based on the **[satnaing/shadcn-admin](https://github.com/satnaing/shadcn-admin)** template (MIT; owner's decision 2026-11-11, PAN-001).

| Layer | Choice |
|---|---|
| UI | React 19 + TypeScript, single-page app built with **Vite** (static files; no server code) |
| Routing / data | TanStack Router (file-based, `src/routes/`, generated `src/routeTree.gen.ts`), TanStack Query (server state), TanStack Table (data tables) |
| Components | shadcn/ui (Radix primitives) + Tailwind CSS v4, lucide icons, recharts, sonner toasts |
| Forms / state | react-hook-form + zod; zustand for small client state (`src/stores/`) |
| Auth | mock today; `@mmlabs/auth-client` + its React wrapper from PAN-010 (org-admin-api USR-03b), app key `admin` |
| API | not wired yet; from PAN-009 one client in `src/api/` with types generated from org-admin-api `/openapi.json` |
| Package manager | pnpm (Node version in `.node-version`) |
| Tests | Vitest **browser mode** (Playwright Chromium) + `vitest-browser-react`; Playwright e2e later (PAN-023) |
| Runtime | static files served by an nginx Docker image, on the Mac runner via `mmlabs-online/deployment`, behind Cloudflare Tunnel (PAN-022) |
| CI/CD | GitHub Actions: `ci.yml` (typecheck, lint, format, test, build); `release.yml` later (PAN-022), same flow as org-admin-api |

```bash
pnpm install
pnpm dev            # http://localhost:5173
pnpm typecheck      # tsc -b
pnpm lint           # eslint
pnpm format         # prettier --write (format:check in CI)
pnpm test           # vitest browser mode; in a cloud sandbox set PLAYWRIGHT_CHROMIUM_PATH=/opt/pw-browsers/chromium
pnpm build          # tsc -b && vite build → dist/
```

Do not change the stack without the owner's explicit decision.

### Layout
```
src/
  main.tsx              # query client, router, theme/font/direction providers
  routes/               # TanStack file routes: (auth)/, (errors)/, _authenticated/<feature>/ — thin: search schema + component
  features/<feature>/   # one folder per screen: index.tsx (page), components/, data/ (schema + mock data), tests next to code
  components/ui/        # shadcn/ui primitives (generated; edit only to fix bugs)
  components/           # shared app components: layout/ (sidebar, header), data-table/, confirm-dialog, …
  stores/               # zustand stores (auth-store: in memory only, R3)
  hooks/, lib/, context/
  api/                  # from PAN-009: the ONLY place that talks HTTP
```
Features today: `dashboard`, `users`, `organizations`, `apps`, `roles`, `reports`, `audit-log`, `settings`, `auth`, `errors`.

### Mock-data phase (until each "on the real API" ticket)
Screens run on mock data in `src/features/<feature>/data/`, using the **API's exact field names** (snake_case) so the swap is mechanical. Mutations change in-memory state only. Each mock file says which org-admin-api endpoint/ticket replaces it. Never call the network from mock code.

---

## Architecture rules (reviewer enforces these)

| ID | Rule |
|---|---|
| R1 | **The API is the only backend.** All data comes from org-admin-api `/api/v1`. No database, no BFF, no server code that stores data. If a screen needs something the API does not offer, record a follow-up for org-admin-api — never fake it in the UI. |
| R2 | **One API client.** Only `src/api/` makes HTTP calls (`fetch` or axios). It attaches `Authorization: Bearer <token>`, sends `X-MM-App: admin` where the API needs it, parses the error envelope `{"error": {"code", "message", "details"}}` and `Page<T>` (`limit` ≤ 100, `offset`). Features use TanStack Query hooks built on it. Request/response types come from the generated OpenAPI schema, never hand-written copies. |
| R3 | **Auth through `@mmlabs/auth-client` only.** Sign-in, sign-up, sessions and tokens only through the library; credentials for those are posted straight to the API by it (no own login endpoint). Exception (owner, 2026-11-15, PAN-012): the token-credential public flows — forgot-password, reset-password, verify-email — may call the API through `src/api/` with `credentials: 'omit'` and no `Authorization` header. The `aud=admin` access token lives **in memory only** — never in `localStorage`, `sessionStorage`, IndexedDB or a cookie the UI sets; the only persisted value is the library's `mm_account_id`. Every route except `/login` (and auth flows like verify-email / reset-password) is behind the auth guard. |
| R4 | **Authorization is the API's job; the UI mirrors it.** Each route and action declares the `admin:<resource>:<action>` permission the API endpoint declares. Without it the UI hides or disables the control, but never relies on that: a `403` from the API is always handled and shown. |
| R5 | **No secrets in the bundle.** Everything in the client is public. Build-time config only via `VITE_*` vars (API base URL, app key, Turnstile site key), listed in `.env.example` without values. Never put tokens, passwords or full emails in logs, analytics, error reports or URLs. |
| R6 | **No XSS sinks.** Never render API data as HTML (`dangerouslySetInnerHTML`, `innerHTML`, `href` from data without scheme check). Security headers (CSP, `frame-ancestors 'none'`, `Referrer-Policy`) are set in the nginx config. |
| R7 | **Stay inside the ticket's plan.** Anything else found goes to the follow-ups list, not into the diff. |
| R8 | **No PASS without green checks.** `pnpm typecheck`, `pnpm lint`, `pnpm format:check`, `pnpm test`, `pnpm build` must pass. Logic (API client, guards, permission checks, form schemas, formatters) has unit tests; every screen has tests for its main states — on mock data: list, filters, forms, confirm/cancel; on the real API also loading, empty, error and 403 (API mocked at the network layer). |
| R9 | **Safe mutations.** Destructive or access-changing actions (delete, suspend, disable user, revoke role/session) need an explicit confirmation naming the target, show the API error on failure, and are never optimistic. After success, invalidate the affected queries. |
| R10 | **Accessible by default: WCAG 2.2 AA.** Keyboard reachable, visible focus, labelled inputs with linked errors, semantic tables with headers, status messages announced, contrast ≥ 4.5:1. |
| R11 | **Non-goals are hard limits** (spec §3): no end-user (customer) features, no hosted login for other apps, no billing, no direct edits to other products' data. |

---

## Cross-repo dependencies

Most screens need an org-admin-api endpoint first. A ticket lists them as `Depends on: org-admin-api <ID>` (e.g. `org-admin-api USR-03b`). `/run` checks their state in `mmlabs-online/org-admin-api` `work/backlog.md` (GitHub MCP `get_file_contents`, or a shallow clone) and only treats them as met when `DONE` and merged to its `main`. Never change org-admin-api from this repo; propose a ticket there instead.

From PAN-009, local development points `VITE_API_BASE_URL` at a local org-admin-api (`make dev` on `:8000`, see its README); until then screens use mock data. The API only answers CORS for origins registered on app `admin` (`apps.origins`), so the local dev origin must be registered there.

---

## Workflow

<!-- spaceM project-kit 1.1.2 — inserted by /apply-kit. Settings: `.claude/loop.config.md`. Kit files: `.claude/kit.lock`. -->

One orchestrated loop per ticket. **The main session is the orchestrator** (subagents cannot dispatch other subagents), driven by `/run`.

```
/idea "..."     →  spec section + proposed tickets (optional, for new scope)
/ticket "..."   →  BACKLOG
/bug "..."      →  BACKLOG (BUG-xxx; then: record PR, record another, or fix the batch now)
/run [ID]       →  CONSULT → PLAN ─(gate: High path → Ming approves)→ IMPLEMENT → REVIEW ─PASS→ DONE → PR → Ming merges → MERGED
                                                                         ^            │
                                                                         └── REWORK ──┘  max 2 reworks → ESCALATED (stop, ask Ming)
/solo "..."     →  small direct change outside the loop (logged in work/solo-log.md)
/status         →  board summary
/run-batch …    →  several tickets: plan all → one approval round → build + PR each (--auto-merge: merge Low / approved Medium, then continue)
```

- Each ticket runs on branch `ticket/<ID>` (or the session's mandated branch). The board `work/backlog.md` changes only on `main`; tickets run in the pick order of `loop.config.md` (default: row order).
- A ticket is claimed with `Claimed by: claude@<timestamp>` and every run appends to `## Handoff` in its `ticket.md`.
- **Ming approves and merges every PR.** The only exception is `/run-batch --auto-merge`: Low PRs when `Auto-merge Low` is on, Medium PRs Ming approved in the batch round; High never.
- Project settings (ticket prefix, scope sources, checks, consult table, review triggers, High paths, guardrails): `.claude/loop.config.md`.
- Ticket states: `BACKLOG` → `PLANNING` → `IN_PROGRESS` → `REVIEW` → `DONE` → `MERGED`, plus `REWORK`, `BLOCKED`, `ESCALATED`.

Files: `work/backlog.md` (board), `work/ming-todo.md` (Ming-only steps), `work/decisions.md`, `work/solo-log.md`,
`work/templates/`, `work/batches/` (`/run-batch` state), `work/tickets/<ID>/` (`ticket.md`, `consult-*.md`, `plan.md`, `impl-log.md`, `review.md`, review-agent files, `escalation.md`).

Kit-managed files (`.claude/commands/`, `.claude/agents/`, `work/templates/`, `.github/scripts/risk_tier.py`,
`.github/workflows/risk-tier.yml`) come from spaceM `skills-library/project-kit`; change them there, not here, so every project gets the fix.

Bugs (`BUG-XXX`, [ADR 0003](docs/adr/0003-bug-tickets.md)) run through the same loop and ship with a regression test that fails before the fix.
Cross-repo dependencies (`org-admin-api <ID>`): see **Cross-repo dependencies** above. Specialists in use: `software-architect`, `frontend-developer`, `ux-architect`, `security-architect`, `identity-access-engineer` (consult), `accessibility-auditor` (review), `product-manager` (`/idea`) — the area tables are in `.claude/loop.config.md`.

---

## Conventions

- Language: code, comments, docs, commit messages in English. Reports to the owner in Vietnamese. UI label language: spec §8 Q3.
- Ticket IDs: **`PAN-XXX`** (3 digits); bugs **`BUG-XXX`** (3 digits, `/bug`, ADR 0003).
- Formatting: prettier (single quotes, no semicolons, sorted imports — `.prettierrc`); run `pnpm format` before committing.
- Commits: `PAN-XXX: <imperative summary>` / `BUG-XXX: <imperative summary>` (or `solo: <summary>`).
- Secrets: none belong in this repo. Local config in `.env.local` (git-ignored); `.env.example` lists `VITE_*` keys without values.
- Third-party: agent definitions from msitarzewski/agency-agents (MIT) and the app template satnaing/shadcn-admin (MIT) — see `THIRD_PARTY_NOTICES.md`.
