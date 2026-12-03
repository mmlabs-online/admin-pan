## Attempt 1 — 2026-12-03

### Files touched
| File | Required because |
|---|---|
| src/lib/permissions/registry.ts | `releases.delete` action (AC1, R4) |
| src/features/releases/api/queries.ts | `useDeleteReleaseMutation`, 404 -> `already_deleted`, no detail invalidation (AC2-4) |
| src/features/releases/data/errors.ts (+ .test.ts) | fixed-copy error mapper (AC4, D1) |
| src/features/releases/components/release-delete-dialog.tsx (+ .test.tsx) | confirmation dialog (AC2-5) |
| src/features/releases/components/release-detail-sheet.tsx (+ .test.tsx) | Delete button under `Can`, snapshot state, dialog, `onDeleted`; focus returns to the button on Cancel |
| src/features/releases/index.tsx | close sheet, focus heading, remove detail query after unmount (AC3, D2) |
| src/features/releases/components/releases-table.test.tsx | page-level delete flow, "sheet only" test; Harness got `qc` and `WithPermissions` |

### Tests added / changed
- errors.test.ts: 4 branch tests
- release-delete-dialog.test.tsx: confirmation text, Cancel + focus, double click/no If-Match, not optimistic, success invalidations + toast, 404, 403, 500 with markup, 422, snapshot label
- release-detail-sheet.test.tsx: Delete button gated on admin:*, absent while loading/failed
- releases-table.test.tsx: no Delete outside sheet; full delete flow (close, refetch, no flash, detail removed, heading focus)

### Checks (actual output summary)
- typecheck: pass
- lint: pass
- format:check: All matched files use Prettier code style
- api:types diff: clean
- test: 148 files, 1400 tests passed
- build: pass

### Out-of-plan files
None.

### Follow-ups (noticed, not done)
- Plan follow-ups 1 and 2 (live-release warning; API doc on retried CI write) stand.
- Cancel focus: Radix did not restore focus to the Delete button (focus fell to body inside the sheet), so the sheet focuses it in a `setTimeout`.
- `show()` is duplicated in the dialog test, because importing it from the sheet test file would re-register that file's tests.

### Scope self-check
- Could the diff be smaller? No.
