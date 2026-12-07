## Attempt 1 — 2026-12-07
Verdict: PASS

Reviewed `git diff origin/main...HEAD` (origin/main a7cc3d3, HEAD 5461602) in a scratch copy; prepare
(`sha256sum -c vendor/SHA256SUMS && pnpm install --frozen-lockfile`) exit 0.

### Checks (run by reviewer)
- `pnpm format:check` — exit 0.
- `pnpm typecheck && pnpm lint` — exit 0.
- `pnpm api:types && git diff --exit-code src/api/schema.d.ts` — exit 0 (no diff).
- `pnpm test` (PLAYWRIGHT_CHROMIUM_PATH=/opt/pw-browsers/chromium) — Test Files 148 passed (148), Tests 1426 passed (1426); matches impl-log.
- `pnpm build` — exit 0, `built in 1.21s`.
- `pnpm e2e` — not required (no routing / auth change).
- Extra: regenerated the snapshot from org-admin-api `main` @ f3ecf15 (`python -m app.cli openapi`, scratch venv,
  output outside the checkout, checkout left clean): byte-identical to `src/api/openapi.json` (`cmp` equal). So the
  snapshot is a faithful regeneration with no hand edits.

### Acceptance criteria
- [x] Dialog offers `mail:send` for a normal app and `admin`; `credentials:introspect` only for `mail-service`; server
  not weakened — evidence: `src/features/apps/data/data.ts:96-104` mirrors org-admin-api `service.py:142-154`
  (`_ADMIN_SCOPES = {releases, mail:send}` l.42; `credentials:introspect` only for `MAIL_SERVICE_APP_KEY = "mail-service"`,
  models.py:30; `limits:write` still refused); `data.test.ts:29` matrix; dialog tests `app-credential-issue-dialog.test.tsx:353`
  (calechip 6), `:373` (mail-service 7), `:433` (admin releases + mail:send). Options only narrow what is offered; the
  server still decides (R1/R4).
- [x] Reveal shows the runtime advice after issuing either new scope — evidence: `isRuntimeScope` set
  (`data.ts:106-114`, equals the API's `RUNTIME_SCOPES`, models.py:34-43); `app-credential-issue-dialog.test.tsx:406`
  `it.each(['mail:send','credentials:introspect'])` asserts pre-issue note and the "only in the backend's deploy
  environment, never in CI variables or browser code" reveal text; `data.test.ts:54`.
- [x] 409 `scope_not_allowed_for_app` shows a clear message; existing refusal messages unchanged — evidence:
  `errors.ts:399-405`; `errors.test.ts:432-439`; dialog 409 table `app-credential-issue-dialog.test.tsx:290`. The
  `admin_app` text change follows the server's changed meaning (ADR-0031 §1); other reasons untouched.
- [x] Credentials tab lists the new scopes and an unknown value renders without breaking — evidence:
  `app-credentials-tab.test.tsx:234` (`mail:send`, `credentials:introspect`, `future:scope` visible, Revoke button
  present). Tab renders the string verbatim; no lookup that could throw.
- [x] `schema.d.ts` matches the refreshed `openapi.json`; option matrix tested with MSW — evidence: api-types check
  above; `data.test.ts:73` enum equals openapi.json; dialog/tab tests use `fakeApi` (MSW), no real server.

Ming verification after merge (not verified here; carry into the PR): against the real API, register `mail-service`
(org-admin-api M-16), open its Credentials tab, issue `credentials:introspect` and `mail:send`.

### Scope
All changed files are in the plan's file list except `src/features/audit-log/data/{data,schema}.ts`, justified under
impl-log "Out-of-plan files" and covered by the plan's own instruction (Approach step 1: "fix only what the diff forces
and record it"). Judgement on that change:
- **Correct and forced.** The regenerated `AuditAction` enum (identical to org-admin-api `app/modules/audit/actions.py`
  l.65, 86-89) carries 5 new values; `schema.ts:118` `Same<>` and the `Record<AuditAction, Tone>` in `data.ts` fail
  typecheck without them. Only those two lists name audit actions (`grep usage.refunded src`), so nothing else is
  needed. `auditActionSchema` is used only for the URL search param with `.catch(undefined)` (`search.ts:23`).
- **Tones fit the existing conventions.** `bug_report_attachments.purged` / `bug_reports.purged` = `warning`, like every
  other retention purge (`email_retention.purged`, `usage_events.purged`, `audit_log.purged`);
  `attachment_sweep.started/finished` = `info`, like other routine system events; `app_credential.introspected` =
  `neutral`, like the read-type actions `usage.read` / `usage.consumed`. Server writes that row only for denied calls
  (ADR-0031 §5), and the denial is already carried by the outcome column's tone, so `neutral` is right.
No High path touched.

### Issues
None.

### Rules (CLAUDE.md)
No violations found. R1/R4 (server still decides; UI mirrors `issue()` exactly), R2 (types from generated schema,
`Same<>` guard), R5/ADR 0007 (leak regression extended to both new scopes, `:204`), R7 (out-of-plan change forced and
recorded), R8 (all checks green), R6 (no HTML sinks; scope rendered as text).

### Blockers from review agents
None (a11y-review.md attempt 1: PASS, no 🔴; its 🟡 WCAG 4.1.3 live region fixed after review: the runtime note `role=status` paragraph is now always mounted).

### Nits (do not block)
- 💭 Plan accuracy: the plan said the snapshot drift was "all USR-45-related"; it also includes unrelated org-admin-api
  changes (4 bug-report audit actions, the ETag response header and "Present but blank: 412" in the `If-Match`
  descriptions). Harmless (generated, verified identical to `main`), but impl-log only mentions the audit-action part;
  the PR body should say the refresh also picks up these doc/enum changes.
- 💭 `app-credential-issue-dialog.test.tsx:204`: the leak-regression `it.each` now runs all four scopes against the
  `mail-service` fixture, so `manifest` / `org-members:read` on a normal app (calechip) are no longer exercised there.
  Behaviour is app-independent, so coverage loss is nominal; keeping the old two on calechip would be cleaner.
- 💭 `app-credentials-tab.test.tsx:234`: the title says "Revoke still work[s]" but the test only checks the button is
  visible; either click it or reword the title.

### Follow-ups (out of scope)
- Audit-log: friendly labels for actions (impl-log follow-up; none exist for any action today).
