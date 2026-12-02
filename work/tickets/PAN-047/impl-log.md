
## Attempt 1 — 2026-12-02

### Files touched
| File | Required because |
|---|---|
| `src/api/attachments.ts` (new) | Binary helper, allow-list, sniffer, refusal error (plan step 1-2) |
| `src/api/attachments.test.ts` (new) | Helper and sniffer tests |
| `src/api/client.ts` | Narrow content-path bypass in `onResponse` |
| `src/api/client.test.ts` | Bypass tests |
| `src/api/index.ts` | Exports |
| `src/lib/format.ts`, `format.test.ts` | `formatBytes` |
| `src/features/bug-reports/data/errors.ts`, `errors.test.ts` | `attachmentError` |
| `src/features/bug-reports/components/use-attachment-viewer.ts` (new) | Single-slot viewer hook |
| `src/features/bug-reports/components/bug-report-attachments.tsx` (new) + `.test.tsx` (new) | Images section and tests |
| `src/features/bug-reports/components/bug-report-detail-sheet.tsx` | Render the section |
| `src/features/bug-reports/components/test-fixtures.tsx` | Attachment fixtures, `contentApi` |
| `nginx/security-headers.conf`, `docs/deploy.md` | `img-src ... blob:` |
| `scripts/smoke-image.sh` | Exact CSP equality and single `blob:` checks |

### Tests added / changed
- All tests in the plan's list were added (attachments.test.ts, client.test.ts bypass block, errors.test.ts `attachmentError`, format.test.ts `formatBytes`, bug-report-attachments.test.tsx). The `revokes …` tests compare `createObjectURL` results with `revokeObjectURL` calls. Added one extra `loading is role=status` test.
- `bug-report-detail-sheet.test.tsx` untouched; its "2 images, no image request" test stays green.

### Checks (actual output summary)
- pnpm typecheck: clean (`tsc -b`, no errors)
- pnpm lint: clean (`eslint .`, no output)
- pnpm format:check: "All matched files use Prettier code style!"
- pnpm test (PLAYWRIGHT_CHROMIUM_PATH=/opt/pw-browsers/chromium): Test Files 140 passed; Tests 1333 passed. (One earlier full run had 1 failure in a file I could not identify from the truncated output; it passed on both reruns, including the full suite. Possible flake, unconfirmed.)
- pnpm build: built OK
- scripts/smoke-image.sh: NOT run. Docker CLI is installed but the daemon is not running here (`failed to connect to the docker API at unix:///var/run/docker.sock`). Only `bash -n` syntax check passed. CI job `image` will run it.
- pnpm e2e: not planned.

### Out-of-plan files
None.

### Follow-ups (noticed, not done)
- Pixel-dimension caps and streaming read past 5 MiB (plan follow-up 1).
- org-admin-api: enforce max pixel dimensions at upload, re-encode and strip EXIF.

### Scope self-check
- Could the diff be smaller? No.
- Diff size: about +270 / -4 lines tracked, plus ~5 new files.

## Attempt 2 (REWORK)

Fixed: review Issue 1 (blob URL leak on unmount before commit), Issue 2 (unmount leak-guard test), a11y 1 (focus lost on Retry), a11y 2 (always-mounted status region), a11y 4 (added `flex-wrap`, trivial). a11y 3 (toggle name/aria-expanded) not changed: it was accepted in the plan and tests pin the names.

Changes (all in `src/features/bug-reports/components/`):
- `use-attachment-viewer.ts`: a `Set` ref tracks every created URL; the `[url]` cleanup and the unmount effect revoke through it, so each URL is revoked once and none leaks.
- `bug-report-attachments.tsx`: always-mounted `sr-only` `role=status` region ("Loading image…" / "Image loaded"); the visible loading text is `aria-hidden`; Retry moves focus to the row toggle before the view reloads; row has `flex-wrap`.
- `bug-report-attachments.test.tsx`: the "after unmount or Cancel" test is now `it.each(['cancel','unmount'])`; Retry test asserts focus lands on the toggle. The existing revoke test is unchanged.

Checks (PLAYWRIGHT_CHROMIUM_PATH=/opt/pw-browsers/chromium):
- typecheck, lint, format:check: clean
- pnpm test run 1: Test Files 140 passed (140), Tests 1334 passed (1334)
- pnpm test run 2: Test Files 140 passed (140), Tests 1334 passed (1334)
- pnpm test run 3: Test Files 140 passed (140), Tests 1334 passed (1334)
- pnpm build: built OK

Out-of-plan files: none. Follow-ups: none new.
