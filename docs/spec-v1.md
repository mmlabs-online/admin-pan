# admin-pan — Product spec v1

Status: **Draft** — written while bootstrapping the repo (2026-11-11); screens of §5.1–§5.7 exist on mock data (PAN-001…008). Everything below is a proposal for the owner to confirm, cut or change, especially §8 Open questions.
Source of truth for scope: if `CLAUDE.md`, a ticket and this spec disagree on scope, **this spec wins** — flag the conflict.
Business rules, data and authorization are owned by **org-admin-api** (`mmlabs-online/org-admin-api`, `docs/spec-v1.md` and `docs/identity-architecture.md`). This spec only describes the screens over them.

## §1 Problem

org-admin-api gives mmlabs one admin API (orgs, mmlabs Identity users, apps/RBAC, audit, entitlements), but staff have no UI for it: today every admin action needs a raw API call.

## §2 Goals

- One web UI where internal staff do every cross-product admin task that org-admin-api exposes.
- Staff sign in with their mmlabs Identity account; what they see and can do follows their `admin:*` permissions.
- Safe by default: destructive actions are confirmed, and every change is visible in the audit log.

## §3 Non-goals (v1)

- Any backend or database of its own (the API is the only backend, rule R1).
- End-user (customer) features of the mmlabs products, and a hosted login for other apps.
- Features org-admin-api does not offer (they start as an org-admin-api ticket).
- Billing / payments.

## §4 Actors

Same as org-admin-api spec §4: super admin, support staff, ops / product owner, auditor.

## §5 Features

Each feature lists the org-admin-api endpoints it uses and the API ticket that provides them (state as of 2026-11-11).

### §5.1 Sign-in and app shell
Login page using `@mmlabs/auth-client` (app key `admin`); account picker / switch and logout; the `aud=admin` token is kept in memory and refreshed by the library. Shell with navigation filtered by permission, signed-in user, and a clear page for 403 and for "email not verified" / "not a member".
API: `POST /api/v1/auth/login`, `/auth/token`, accounts, logout — **org-admin-api USR-03, USR-03b** (backlog). Admin endpoints require `aud=admin` — **ADM-002** (backlog).

Public pages at fixed paths `/forgot-password`, `/reset-password` and `/verify-email` (owner, 2026-11-15). `/forgot-password` is a text-only notice, with no form and no API call: the API refuses `POST /auth/password/forgot` for app `admin` (org-admin-api ADM-002d), so staff reset their password from any mmlabs app they use, or contact an administrator (owner, 2026-11-17, PAN-012c). `/reset-password` (token from the email link) is kept for links that may already point to it. `/verify-email` (token from the email link) also receives the links the API sends for `admin` resends (org-admin-api USR-12). API: `POST /auth/password/reset`, `/auth/verify-email` (org-admin-api USR-04, USR-04b, done). Resending the verification email needs a signed-in session and belongs with sign-in (the "Send the link again" button comes in PAN-010b).

### §5.2 Users (mmlabs Identity)
List with email search and status filter (paginated), detail, enable/disable with confirmation.
API: `GET /api/v1/users`, `GET/PATCH /api/v1/users/{id}` (`admin:users:read`, `admin:users:write`) — **org-admin-api USR-01b** (done; mounted only when `ADMIN_USERS_API_ENABLED=true` until ADM-002).

#### §5.2.1 Access per user in the list (proposed, owner request 2026-11-25)
Owner request (2026-11-25): *"ở list hiện thị cho thấy user đang có quyền access gì"* — the Users list shows what access each user has today.

- **Problem.** Today staff must open each user's detail sheet (Role assignments tab, PAN-015c) to see their roles. Answering "who on this page can use app X / is an admin" takes one click per user.
- **Proposal.** A read-only **Access** column: per user, the apps where they hold at least one **active** role assignment, each with its role keys and scope (app-wide, or "N orgs"). Long lists are truncated to a few chips plus "+N more" that opens the detail sheet. Expired / inactive assignments are not shown. Users without any role show "No roles".
- **Rules.** The column needs `admin:users:read` (the same permission as `GET /users/{id}/role-assignments`). Values come from the API as-is; the UI does not compute effective permissions.
- **No N+1.** One page of the list must stay **one request** (or a fixed small number), never one request per row (up to 100 per page, §6). `UserRead` today has no access data (fields: `id, email, status, email_verified_at, display_name, created_at, updated_at`), so this needs an API change — **gap**, see API needs below. Until then the column is not built; it must not be faked by looping `GET /users/{id}/role-assignments` per row.
- **Filter (Q11 — yes, 2026-11-25).** "Has a role in app X" / "has role R" filters on the list. `GET /users` filters today only by `email` and `status` — **gap**.
- **Decided (Q8, 2026-11-25):** "access" = active role assignments only (app + role + scope); expired assignments are hidden in the list (the detail sheet still shows them).

#### §5.2.2 Bulk role assignment from the list (proposed, owner request 2026-11-25)
Owner request (2026-11-25): *"ở list user. tôi muốn có bulk action để assign role cho 1 loạt account"* — select many accounts on the Users list and assign one role to all of them at once.

- **Problem.** Onboarding a team (e.g. giving 20 support staff the same role) today means 20 × (open user → Role assignments → Assign). Slow and error-prone.
- **Proposal.**
  1. Row checkboxes on the Users list (plus "select all on this page"); selection is limited to the **current page** (≤ `limit`, max 100) in v1 — no "select all N matching the filter". Selection clears on page/filter change.
  2. A bulk action bar ("N selected · Assign role…") shown only with `admin:roles:assign` (R4); the API's 403 is still handled.
  3. Dialog reuses the single-user assign form (PAN-015c): app → role → scope (app-wide or one org, by the app's org mode) → optional expiry.
  4. **Confirmation (R9)** names the target: role key, app, scope (org name), expiry, the number of accounts and their emails (list scrollable). Not optimistic.
  5. **Result per account**: assigned / already had this role (skipped) / failed with the API's reason (e.g. `self_assignment_forbidden`, user not found, disabled-user policy if any). The summary stays open until dismissed; failed accounts stay selected so staff can retry or deselect. Afterwards the affected queries (list, each user's assignments, role holders) are invalidated.
- **Rules owned by the API.** Validation (role exists in app, org allowed by org mode, expiry rules, `admin:super-admin` expiry ban, self-assignment, last-super-admin) and the audit entry per assignment are the API's. The UI only presents results.
- **Partial failure — decided (Q9 = A, 2026-11-25):** use a bulk endpoint; no client loop. Per-user results; already holding the active role counts as **unchanged**, not an error.
  - **(A, chosen) Bulk endpoint in org-admin-api** — one request, server validates once, returns a result per user, writes one audit entry per assignment; the API decides atomic vs per-user. Needs a new org-admin-api ticket.
  - ~~(B) Client loop~~ (rejected) over the existing `POST /users/{user_id}/role-assignments`, **sequential** (the API serializes assignments on an app lock and can return 409 `conflict` "changed concurrently"), max one page (100) per run, with the per-account result report above. Works today, but a closed tab mid-run leaves a partial result with no server-side record of the batch, and 100 calls take noticeably long.
- **Not in this iteration:** bulk revoke, bulk change of role, bulk assign across pages / to "all matching the filter", CSV import of emails. Bulk revoke is a later, separate ticket (Q12).
- **Targets (Q10, 2026-11-25):** disabled users are allowed, with a warning in the confirmation (the API decides); `admin` app roles (incl. `admin:super-admin`) are **not** bulk-assignable — one by one only; max 100 accounts per run.

API needs for §5.2.1–§5.2.2 (contract snapshot `src/api/openapi.json`, 2026-11-25):

| Need | Endpoint | State |
|---|---|---|
| List users | `GET /api/v1/users` (`email`, `status`, `limit`≤100, `offset`) | exists (USR-01b) |
| Access per user in the list | `GET /api/v1/users` items gain an access summary, e.g. opt-in `include=access` → `access: [{app, roles: [{role_id, role_key, org_id\|null, expires_at\|null}]}]` (active only); **or** one batch read `GET /api/v1/role-assignments?user_id=…&user_id=…` (≤100 ids, active only) | **missing** — propose org-admin-api ticket |
| Filter users by access | `GET /api/v1/users?app=<key>&role_id=<uuid>` | **missing** — propose org-admin-api ticket (Q11 = yes) |
| One user's assignments | `GET /api/v1/users/{user_id}/role-assignments` (`app`, paginated; `admin:users:read`) | exists (PAN-015c) |
| Assign one | `POST /api/v1/users/{user_id}/role-assignments` `{role_id, org_id?, expires_at?}` (`admin:roles:assign`; 409 `conflict` on active duplicate; 404/409 undocumented in OpenAPI) | exists (PAN-015c) |
| Assign many | e.g. `POST /api/v1/apps/{key}/role-definitions/{role_id}/assignments:bulk` or `POST /api/v1/role-assignments/bulk` `{role_id, org_id?, expires_at?, user_ids[≤100]}` → `{results: [{user_id, status: created\|unchanged\|failed, assignment_id?, error?: {code, reason}}]}` (`admin:roles:assign`, one audit entry per assignment) | **missing** — propose org-admin-api ticket (Q9 = A) |
| Roles of an app, holders of a role | `GET /apps/{key}/role-definitions`, `GET /apps/{key}/role-definitions/{role_id}/assignments` | exists |

### §5.3 Organizations
List (paginated), create, detail, edit, suspend/reactivate, delete with confirmation.
API: `/api/v1/organizations` CRUD — **org-admin-api ADM-001** (done). Note: the table moves to the Identity module and gains `created_by` in **USR-06**; members per org arrive there too.

### §5.4 Apps, roles and access
Apps registry (join policy, org mode, origins, default role), roles and their permissions, role assignments per user (app scope or one org), revoke sessions.
API: **org-admin-api USR-02** (backlog), sessions revoke (identity-architecture §4).

#### §5.4.1 Open an app's own admin panel (owner request 2026-12-14; Q17–Q21 answered 2026-12-14)
Owner request (2026-12-14): on the Apps page staff can open each app's own admin UI (e.g. `https://stoktok.mmlabs.online/admin`) in a new tab with an **"Open admin panel"** action.

- **Scope (owner, 2026-12-14).** The action is a **link to the app's own, separate admin UI**. It is **not** a per-app page inside admin-pan and **not** the per-app admins question (Q16, still open and independent of this).
- **Problem.** Staff who manage an app in admin-pan and then need its product-side admin have to know or look up that app's admin URL. Nothing in the registry records it, so the knowledge lives in people's heads and bookmarks.
- **Proposal.**
  1. A new optional field **`admin_url`** on the app, owned and stored by org-admin-api (on `AppCreate`, `AppUpdate`, `AppRead`). `null` = the app has no admin UI (or none recorded).
  2. **Row action** "Open admin panel" in the Apps table and a link of the same name in the **app detail sheet**, opening the URL in a new tab (`target="_blank"`, `rel="noopener noreferrer"`), with an external-link icon and the destination host shown next to it (detail sheet) so staff see where they are going. Apps without a usable `admin_url` show no action in the row menu and "No admin panel" in the detail sheet.
  3. **Editing:** an optional "Admin panel URL" input in the existing app form (create and edit), shown with `admin:apps:update` (R4; create follows the create form's existing permission). Empty input clears the field (`null`). The API's validation errors are shown on the field; the API's 403 is handled.
- **Rules.**
  - **No invented URLs (R1).** admin-pan never builds or guesses the URL (e.g. from `origins` + `/admin`). No `admin_url` from the API → no link.
  - **Scheme check before render (R6).** Even though the API validates it, the value is treated as untrusted: it is rendered as `href` only after `safeExternalHref` (`src/lib/safe-external-href.ts`) accepts it — https only, plus `http://localhost` / `127.0.0.1` for dev (Q17). A value that fails the check shows as plain text with no link. Never `javascript:`, `data:`, relative or protocol-relative URLs.
  - **The link grants nothing.** Opening it does not pass the admin-pan token or any session; the target app does its own sign-in and authorization. No token, email or other data is appended to the URL (R5).
  - **Owned by the API:** validation of `admin_url` (scheme, host rules per Q17, max length), storage, and the audit entry (before/after) on change.
- **Not in this iteration:** reachability / health checks of the URL (Q20), embedding the app's admin in admin-pan (iframe), single sign-on hand-off to the app's admin, per-app admins (Q16).

API needs for §5.4.1 (contract snapshot `src/api/openapi.json`, 2026-12-14):

| Need | Endpoint | State |
|---|---|---|
| Read the admin URL | `GET /api/v1/apps`, `GET /api/v1/apps/{key}` — `AppRead` gains `admin_url: string \| null` (`admin:apps:read`) | **missing** — `AppRead` has `id, key, name, origins, join_policy, org_mode, default_role_id, org_owner_role_id, status, member_count, created_at, updated_at` only; propose org-admin-api ticket |
| Set / clear on create | `POST /api/v1/apps` — `AppCreate` gains optional `admin_url` | **missing** — same org-admin-api ticket |
| Set / clear on edit | `PATCH /api/v1/apps/{key}` — `AppUpdate` gains optional `admin_url` (`null` clears) (`admin:apps:update`); invalid value → 422 error envelope with a field-level `details` entry | **missing** — same org-admin-api ticket |
| Audit of the change | audit entry with before/after `admin_url` on app update | **missing** — same org-admin-api ticket (follows the API's existing app-update audit) |

### §5.5 Audit log
Read-only, filterable list (actor, action, target, time) with before/after detail; links from users/orgs to their history.
API: **org-admin-api ADM-004** (backlog).

### §5.7 Dashboard and reports
Dashboard: KPIs (users, active orgs, registered apps, sign-ins in the last 24 h) with factual breakdowns from the API (e.g. "N active · M disabled"), new accounts per month (last 12 months), members per app, and items needing attention (unverified emails, suspended organizations, failed sign-ins in the last 24 h). The dashboard (`/`) requires `admin:stats:read`; without it staff see the 403 page (owner, 2026-11-18). Not in v1 (owner, 2026-11-18, PAN-020): change vs a previous period, a daily sign-in series, recent admin activity — follow-ups for org-admin-api / a later ticket. Reports: define, run and export operational reports (see Q7).
API: `GET /api/v1/stats/dashboard` (`admin:stats:read`) — **org-admin-api ADM-015** (done). Reports: **gap** (ADM-017 proposed).

### §5.6 Org product entitlements
Enable/disable a product for an org, set plan/limits.
API: **org-admin-api ADM-006** (backlog).

### §5.8 Bug reports (owner, 2026-11-30)
Staff triage the bug reports end users send from mmlabs apps (org-admin-api spec §5.12).
- **List:** newest first, paginated; filters app, status (`open` / `done`), date range; shows app, description preview, reporter, status, app version and linked release.
- **Detail:** description, page URL, app version, user agent, linked release, handler, resolution note, images. Text from apps and users is untrusted: plain text only, links only after a scheme check (R6). `release_match = inferred` is labelled as a guess.
- **Actions:** mark done, reopen, edit the staff-only resolution note; `If-Match` is sent and 412 handled.
- **Images:** loaded on click, fetched with the Bearer header and shown through `blob:` in an `<img>` only; a missing file shows "attachment unavailable". The CSP must allow `img-src blob:`.
- **Access (owner, 2026-11-30):** super admin and the admins of each app. Super admin works today (`admin:*`). **Gap:** the API has no app-scoped read: whoever holds `admin:bug-reports:read` sees every app's reports, so it must not be granted to one app's admins as a substitute. Per-app access waits on org-admin-api (Q16).
- **Privacy:** the reporter's email is PII; never in URLs, logs or error reports (R5).
- **Not in v1:** delete, video, notifications, dashboard tile (out of v1 in org-admin-api too).

API: `GET /api/v1/bug-reports`, `GET/PATCH /api/v1/bug-reports/{id}`, `GET …/attachments/{attachment_id}/content` (`admin:bug-reports:read` / `:write`; seeded but granted to no role, so only `admin:*` holders see the screen until a role gets them) — **org-admin-api ADM-029, ADM-030, ADM-038** (merged).

### §5.9 Release log (owner, 2026-11-30)
Staff see what is live and what was released, per app and environment (org-admin-api spec §5.13).
- **Live view:** the live release per app and environment.
- **List:** paginated; filters app, environment, status, date range; sort by created or deployed time.
- **Detail:** version, commit, images, changes (PR, title, ticket, risk), deploy run, migrations (null = unknown), counts of linked bug reports. PR titles and URLs come from CI and are untrusted: plain text, links only after a scheme check (R6).
- **Delete:** a wrong record, with confirmation (R9); the copy says a retried CI write may recreate it.
- **Access:** every staff release endpoint requires `admin:*`, so nav and screen are super-admin only.

API: `GET /api/v1/releases`, `/releases/live`, `/releases/{id}`, `DELETE /releases/{id}` — **org-admin-api ADM-033, ADM-034, ADM-036** (merged).

## §6 Non-functional

- WCAG 2.2 AA (rule R10). Works on current Chrome, Edge, Firefox, Safari desktop; usable on a tablet.
- No secrets in the bundle; access token in memory only (R3, R5). Security headers via nginx (R6).
- Lists use server-side pagination (`limit` ≤ 100) and stay responsive with thousands of rows.

### §6.1 Deployment
- First release (owner, 2026-11-16): ship the mock-data UI publicly at `admin-portal.mmlabs.online` before real sign-in (PAN-010); it holds no real data.
- Hostname on `*.mmlabs.online` — required, because the identity cookie flow only works same-site with `api.mmlabs.online` (org-admin-api identity-architecture §7). Hostname: `admin-portal.mmlabs.online` (owner, 2026-11-16). Its origin must be registered on app `admin` (`apps.origins`).
- Static files in an nginx image; release/deploy like org-admin-api: branch `release/X.Y.Z` from main → image on Docker Hub → PR on `mmlabs-online/deployment` → owner merges → Mac runner, Cloudflare Tunnel.

## §7 Success metrics

- Every admin task org-admin-api supports can be done in the UI, without raw API calls.

## §8 Open questions (owner)

- [x] Q1. Stack — **answered 2026-11-11:** build on the satnaing/shadcn-admin template (React + Vite + TanStack + shadcn/ui).
- [x] Q2. Hostname — **answered 2026-11-16:** `admin-portal.mmlabs.online`.
- [x] Q3. **answered 2026-11-26:** English. (Question: UI language: Vietnamese, English, or both?)
- [x] Q4. **answered 2026-11-26:** design in code from a brief (shadcn-admin template, like stoktok); no Figma. (Question: Design reference: a Figma file, or design in code from a brief (like stoktok)?)
- [x] Q5. **answered 2026-11-26:** as proposed — users → organizations → apps/roles → audit → entitlements. (Question: Order of screens after sign-in.)
- [x] Q6. **answered 2026-11-26:** yes, a mandatory second-factor step for staff in v1. Needs org-admin-api support first (OQ3; no ticket there yet), then an admin-pan ticket. (Question: 2FA for staff (org-admin-api OQ3) — does the UI need a second-factor step in v1?)
- [x] Q7. **answered 2026-11-26:** keep the PAN-007 scope (define, run, download). Conflicts with org-admin-api ADM-017, which is BLOCKED as "out of v1" there — needs ADM-017 unblocked before PAN-021. (Question: "Reports management": the mock (PAN-007) lets staff define, run and download operational reports (sign-ups, active users, app memberships, org overview, audit activity). Is that the intended scope? It needs a reports API in org-admin-api.
- [x] Q8. **answered 2026-11-25:** role assignments only; expired assignments hidden in the list. (Question: Users list "access" (§5.2.1): does it mean role assignments only (app + role + scope), or also app memberships the user has without a role (joined apps)? And should expired assignments be hidden (proposal: hide; the detail sheet shows them)?)
- [x] Q9. **answered 2026-11-25:** (A) bulk endpoint in org-admin-api; per-user results, already-assigned = unchanged. (Question: Bulk assign (§5.2.2): (A) wait for a bulk endpoint in org-admin-api (recommended: one request, server-side per-user results and audit), or (B) ship now with a sequential per-user loop and a per-account result report, then switch to (A) later? If (A): all-or-nothing, or per-user results (proposal: per-user results, already-assigned counts as unchanged, not as an error)?)
- [x] Q10. **answered 2026-11-25:** disabled users allowed with a warning; no `admin` app roles in bulk; 100 per run. (Question: Bulk assign targets: may it include **disabled** users (proposal: allowed, warned in the confirmation — the API decides), and may it assign **`admin:super-admin`** or other `admin` app roles in bulk (proposal: not in bulk; one by one only)? Is 100 accounts per run enough?)
- [x] Q11. **answered 2026-11-25:** yes. (Question: Do you also want to filter the Users list by app / role ("everyone with role R in app X")? It needs new filter params on `GET /users`.)
- [x] Q12. **answered 2026-11-25:** later, separate ticket. (Question: Bulk revoke / remove a role from many accounts: wanted soon, or later (proposal: later, separate ticket)?)
- [x] Q13. **answered 2026-11-30:** on click. (Question: Bug report images (§5.8): load automatically or on click?)
- [x] Q14. **answered 2026-11-19** (org-admin-api spec §5.13, cross-repo follow-ups): the Releases page includes delete of a wrong record. (Question: Release log (§5.9): offer delete in v1?)
- [x] Q15. **answered 2026-11-30:** yes. (Question: Link from a release's bug-report counts to the filtered bug report list?)
- [ ] Q16. Per-app admins and bug reports (§5.8): which role is "the admin of an app" (a designated role per app), and do they work in admin-pan (they then need `admin` app membership) or inside their own app? (Proposal: a designated role, in admin-pan, with the API filtering to their apps.)
- [x] Q17. **answered 2026-12-14:** (b) — https, host must be one of the app's `origins`; `http://localhost` / `127.0.0.1` only outside production; max 2048. (Question: App admin panel link (§5.4.1): which URLs may `admin_url` hold? Options: (a) https only, any host; (b) https only, host must be the host of one of the app's own `origins`; (c) https only, host on `*.mmlabs.online`; plus: allow `http://localhost` / `127.0.0.1` for local dev? (Proposal: (b) — `origins` is already the trusted host list of the app, and stoktok's admin lives on its own origin; the API rejects anything else; `http://localhost` / `127.0.0.1` accepted only where the API's environment allows it (not in production), and admin-pan links it only for those two hosts. Max length 2048.))
- [x] Q18. **answered 2026-12-14:** as proposed (link shown, with an "app is disabled" note). (Question: App admin panel link: when the app is **disabled**, is the link still shown? (Proposal: yes, still shown, with an "app is disabled" note next to it — staff may need the app's admin to investigate; whether it works is the target app's business.))
- [x] Q19. **answered 2026-12-14:** as proposed (`admin:apps:read` sees it; edit needs `admin:apps:update`). (Question: App admin panel link: who sees it? (Proposal: everyone who can see the Apps page (`admin:apps:read`); the link carries no access, the target app enforces its own sign-in. Editing needs `admin:apps:update`.))
- [x] Q20. **answered 2026-12-14:** as proposed (no reachability check). (Question: App admin panel link: should anyone check that the URL is reachable? (Proposal: no — not in admin-pan (a cross-origin probe would need CORS / a CSP `connect-src` widening and is outside R1), and not required in the API at write time; a broken link is fixed by editing the field.))
- [x] Q21. **answered 2026-12-14:** as proposed (row action and detail sheet; settable on create and edit). (Question: App admin panel link: where does the action appear — row action, detail sheet, or both — and may `admin_url` be set already when creating an app, or only by edit? (Proposal: both places; settable on create and edit.))

## §9 Tickets

All tickets are in [`work/backlog.md`](../work/backlog.md). Phase 1 (screens on mock data) is done; the rest waits on org-admin-api endpoints, except PAN-009.

API gaps (2026-11-30): app-scoped bug report access (§5.8, Q16) and staff second factor (§8 Q6; request in `work/org-admin-api-requests-2026-11-30.md`); reports (PAN-021, deferred by the owner, conflicts with org-admin-api ADM-017). The §5.2.1 and §5.2.2 gaps are closed: USR-34, USR-35 and USR-36 are merged (contracts in the tickets).

API gap (2026-12-14): `admin_url` on apps for the "Open admin panel" link (§5.4.1, Q17–Q21) — org-admin-api ticket to propose.

Tickets for §5.2.1 and §5.2.2: PAN-038 (Access column), PAN-039 (bulk assign), PAN-040 (filters). They replace the `/idea` proposals numbered PAN-032…034, whose IDs were reused.

Tickets for §5.8 and §5.9: PAN-046 (bug reports), PAN-047 (bug report images), PAN-048 (release log).
