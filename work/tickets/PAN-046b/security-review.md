# PAN-046b — Security review

## Attempt 1

## Security review: PAN-046b, attempt 1

**Verdict: PASS.** I found no blockers. Every recommendation in my consult on fail-closed `If-Match`, freezing the base ETag, note validation, keeping PII out and fixed error copy is implemented and tested. All checks passed when I ran them: `pnpm typecheck`, `pnpm lint`, `pnpm format:check` and `pnpm test` (138 files, 1278 tests). I did not run `pnpm build`. I edited nothing.

### Findings

**🔴 Blockers:** none.

**🟡 Non-blocking**

1. **Draft can show bidi characters.** `src/features/bug-reports/components/bug-report-note.tsx:91` and `use-note-edit-session.ts:36` fill the textarea with the raw `report.resolution_note`, so the editor can contain bidi and zero-width characters. Every read-only view strips them (`plain()` at `bug-report-note.tsx:32`, `:101`, `:165`). This is low risk: the field has to be editable, and the server accepts these characters. The text can look misleading only while someone is editing it. Fix, optional: add a hint in a later ticket, or strip these characters when the draft is first filled. Not required here (R7).

2. **Status dialog has no test for a refetch while it is open.** `bug-report-actions.tsx:501-510` freezes `etag` in `StatusSnapshot` when the dialog opens, and `bug-report-status-dialog.tsx:400` sends `snapshot.etag`, so the code is correct. But only the note editor has a test for a background change (`bug-report-note.test.tsx:117`). Fix: add one test to `bug-report-status-dialog.test.tsx`: open the dialog, refetch the detail with ETag `"2"`, confirm, then assert that `If-Match` is the original `"1"` and that the mocked 412 shows Reload.

### Verified (no action needed)

- **Fail-closed `If-Match`:**
  - `src/api/etag.ts:7` accepts only a single strong tag of 1–64 printable ASCII characters, with no `"`, `,` or space inside.
  - `ifMatchHeader` (`etag.ts:27-37`) throws `precondition_missing` before any request and always returns a one-element array.
  - The feature code never writes the header literal itself (`queries.ts:137`).
  - Tests cover `null`, `''`, `' '`, `'*'`, `""`, `W/"1"`, a list, non-ASCII and over-length values (`etag.test.ts`). The "sends nothing" test (`queries.test.tsx:150-159`) and the exact-header plus exact-body test (`queries.test.tsx:132-148`) also pass.
  - The UI disables Mark done / Reopen / Edit note / Clear note when `etag` is null, with a linked reason (`bug-report-actions.tsx:525-545`, `bug-report-note.tsx:201-205`).
- **Base ETag frozen at commit time:**
  - The note uses `session.baseEtag` (`bug-report-note.tsx:83`).
  - Clear note captures the ETag when clicked (`:227`).
  - The status dialog uses the snapshot (`bug-report-status-dialog.tsx:400`).
  - When a background ETag change arrives, Save is blocked and a banner is shown, instead of a silent rebase (`use-note-edit-session.ts:27`, `bug-report-note.tsx:137-151`).
  - A 412 keeps the draft. Reload refetches and shows the latest saved note next to the draft. Nothing retries automatically (`retry: false`, `queries.ts:131`).
  - On a 200, only the response's ETag is stored (null if it is missing or weak), followed by an invalidation (`queries.ts:144-150`, tested at `queries.test.tsx:177`). `setQueryData` is skipped once a sign-out has cleared the cache.
- **Note validation** (`data/note-schema.ts`):
  - The value is trimmed, then length is checked as 1–5000 code points.
  - The control-character set matches the server's (`\x00-\x08\x0b\x0c\x0e-\x1f\x7f-\x9f`).
  - Lone surrogates are rejected with a `u`-flag regex.
  - A blank draft shows a field error and is not treated as a clear; Clear note is a separate confirmed action that sends `null`.
  - Tests cover tab/newline/return, `\x00`, `\x1b`, `\x7f`, `\x85`, `\uD800`, 5000 and 5001 emoji, and HTML.
- **No PII:**
  - Dialog titles and announcements use only `shortId`, `toPlainLabel(app_key)` and the formatted date (`bug-report-status-dialog.tsx:391,426-439`, `bug-report-note.tsx:55,293-298`).
  - The draft lives only in React state: not in the URL, storage or zustand.
  - Marker tests (`bug-report-detail-sheet.test.tsx:338-357`, `bug-report-status-dialog.test.tsx:25-26`) check the live regions and `document.title`.
- **Error display:**
  - `data/errors.ts` maps 412, 404, 422, unknown outcome, `precondition_missing` and the fallback to fixed copy; 403 goes to `forbiddenCopy` inline.
  - The server `message`, `details` and `input` are never rendered (`errors.test.ts`, `bug-report-note.test.tsx:134-155`).
  - `meta.handlesOwnErrors` suppresses the global toast (`src/lib/query-client.ts:59`).
  - All text is rendered as React text children, with no HTML sinks (R6).
- **ADR 0009** (`docs/adr/0009-if-match-and-etag.md`) records the server's blank/`*` behaviour, the client rules and the risk that Cloudflare weakens ETags.

### Follow-ups (out of scope)

- **org-admin-api:** a present-but-blank `If-Match` should return 412 or 428, not make the write unconditional. ADR 0009 already notes this.
- **Infra (PAN-022):** before release, check in a real browser that the deployed API, behind Cloudflare, still returns a strong ETag on compressed responses. If it does not, every write control fails closed.

## Attempt 2

## Security review: PAN-046b, attempt 2

**Verdict: PASS.** The rework adds no new security risk and no blockers.

**What I reviewed:** commit 2965155 ("rework (attempt 2)"), the latest commit that changes code. HEAD (078e03e) is the review commit and only touches `work/` files, so `git diff HEAD~1 -- src/` is empty. I diffed `2965155~1..2965155 -- src/` instead. It changes three files:
- `src/features/bug-reports/components/bug-report-note.tsx`
- `bug-report-note.test.tsx`
- `bug-report-detail-sheet.test.tsx`

**Checks I ran:**
- `pnpm test src/features/bug-reports`: 9 files and 115 tests, all passing.
- `pnpm typecheck` and `pnpm lint`: both clean.
- I did not run the full suite, `format:check` or `build`. I edited nothing.

### Findings

**🔴 Blockers:** none.

**🟡 Non-blocking**

1. **Status-dialog refetch test is still missing (carried over from attempt 1, finding 2).** The rework does not add the test where the detail refetches with ETag `"2"` while the dialog is open, then the test asserts `If-Match: "1"` and that the 412 shows Reload. The code is still correct: `bug-report-status-dialog.tsx:400` sends `snapshot.etag`. The new sheet test does call `api.bump()` before confirm (`bug-report-detail-sheet.test.tsx:373`), but it only checks for PII markers. It does not check the `If-Match` value. Fix, optional: add `expect(api.patches()[0].headers.get('If-Match')).toBe('"1"')` in the `'412'` case of that `it.each`, or make it a separate test. This can wait for a follow-up.

### Verified in this diff

- **`bug-report-note.tsx:139-146`, new `role='alert'` on the field error:**
  - It renders `s.fieldError`, which is a fixed zod message, or `failure.text`, which is fixed copy from `data/errors.ts`. Both are React text children, so there is no HTML sink (R6).
  - The server's `message`/`details` text is still never shown. `bug-report-note.test.tsx:159-162` asserts that `'server text'` is absent and that the alert shows "The API rejected this note."
  - The draft is not echoed into the alert.
- **`bug-report-note.tsx:80-91`, focus handling:**
  - The per-call `onError` only moves focus. It does not retry, and it does not change the ETag.
  - `etag: s.baseEtag` is unchanged, so the frozen base ETag still holds.
  - `meta.handlesOwnErrors` still suppresses the global toast.
- **New PII-marker test (`bug-report-detail-sheet.test.tsx:360-391`):** Mark done now has PII coverage for the success, 412, 403 and 404 outcomes. It checks live regions, alertdialog headings, sonner toasts and `document.title`. This strengthens the R5 guarantee.
- **Nothing new in the risky areas:** no new HTTP calls outside `src/api/`, no storage, no URL state, no dependencies and no config changes.

### Follow-ups (out of scope, unchanged)

- **org-admin-api:** a present-but-blank `If-Match` should return 412 or 428.
- **PAN-022:** check that responses served through Cloudflare still carry a strong ETag.
- **Optional:** strip bidi and zero-width characters from the initial note draft (attempt 1, finding 1).

Files: /home/user/admin-pan/src/features/bug-reports/components/bug-report-note.tsx, /home/user/admin-pan/src/features/bug-reports/components/bug-report-detail-sheet.test.tsx, /home/user/admin-pan/src/features/bug-reports/components/bug-report-note.test.tsx, /home/user/admin-pan/work/tickets/PAN-046b/security-review.md
