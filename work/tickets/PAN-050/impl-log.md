## Attempt 1 — 2026-12-07

### Files touched
| File | Required because |
|---|---|
| `src/api/openapi.json` | Refreshed from org-admin-api `main` @ f3ecf15 (`python -m app.cli openapi`, temp venv, checkout untouched); full regeneration, no hand edits |
| `src/api/schema.d.ts` | Regenerated with `pnpm api:types` |
| `src/features/apps/data/app-schema.ts` | Two new scopes in `APP_CREDENTIAL_SCOPES`; `MAIL_SERVICE_APP_KEY` |
| `src/features/apps/data/data.ts` | Option matrix, runtime set, hints |
| `src/features/apps/data/errors.ts` | `scope_not_allowed_for_app` text; new `admin_app` text |
| `src/features/apps/components/app-credential-issue-dialog.tsx` | Per-scope pre-issue runtime note (`runtimeNote` switch) |
| `src/features/apps/data/data.test.ts`, `errors.test.ts` | Matrix, runtime/hints, error copy |
| `src/features/apps/components/app-credential-issue-dialog.test.tsx` | Matrix (calechip 6, admin 2, mail-service 7), notes + reveal advice, 409 rows, leak regression |
| `src/features/apps/components/app-credentials-tab.test.tsx` | New/unknown scope list test |
| `src/features/audit-log/data/data.ts`, `schema.ts` | Forced by the snapshot refresh, see Out-of-plan files |

### Tests added / changed
- data.test.ts › credentialScopeOptions matrix; runtime/hints test extended
- errors.test.ts › credentialIssueError: scope_not_allowed_for_app + new admin_app text
- app-credential-issue-dialog.test.tsx › calechip offers 6; mail-service offers 7; admin offers releases + mail:send; it.each pre-issue note + reveal advice; 409 table rows; leak regression extended (mail:send, credentials:introspect)
- app-credentials-tab.test.tsx › lists mail:send, credentials:introspect and an unknown scope value

### Checks (actual output summary)
- typecheck + lint: exit 0
- format:check: all files use Prettier code style
- API types in sync: `pnpm api:types` reproduces `schema.d.ts` unchanged after commit (verified post-commit)
- test: 148 files passed, 1426 tests passed
- build: built OK
- e2e: not run (no routing/auth change)

### Out-of-plan files
- `src/features/audit-log/data/data.ts`, `schema.ts` — the full snapshot refresh also brought 5 new `AuditAction` values (`app_credential.introspected`, `attachment_sweep.started`, `attachment_sweep.finished`, `bug_report_attachments.purged`, `bug_reports.purged`); typecheck failed on the `Record<AuditAction,Tone>` and `Same<>` guards. Added the 5 values (tones neutral/info/info/warning/warning) and nothing else. The plan's dry-run expected only `app_credential.introspected`. Tone choices are a judgment call.

### Follow-ups (noticed, not done)
- Audit-log UI has no friendly labels for the new actions beyond the raw value (none existed for others either).

### Scope self-check
- Could the diff be smaller? No.
- Diff size: ~+201 / -22 hand-written lines; generated +428 / -20.
