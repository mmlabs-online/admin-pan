## Attempt 1 — 2026-12-07

**Verdict: PASS (no 🔴).** Static review of the diff against WCAG 2.2 AA; 1 🟡, 2 💭.

### Method and scope
- Read `git diff origin/main...HEAD` for `app-credential-issue-dialog.tsx` (`runtimeNote`, scope select, hint,
  409 alert), `data.ts` (option matrix, hints), `errors.ts` (409 copy), and `select-dropdown.tsx` / form wiring.
- Not run: axe / Playwright / screen reader. The repo's `@axe-core/playwright` is used only in e2e specs, and no
  e2e route changed; no new route, no new component, no new interactive element. A scan would need the app plus MSW
  and adds little for a copy/option change. States not tested: all (static only).
- Criteria evaluated: 1.3.1, 3.3.1, 3.3.2, 4.1.2, 4.1.3, 2.1.1, 2.4.3, 1.4.1.

### Findings
- 🟡 **Runtime note is a live region mounted together with its text** — WCAG 4.1.3 Status Messages (AA).
  `app-credential-issue-dialog.tsx:307-311`: `{chosen && isRuntimeScope(chosen) && <p role='status' aria-live='polite'>…}`.
  The `<p>` is inserted already containing text, so several screen reader / browser pairs do not announce it, and
  the only copy of the new risk wording ("send mail as <app>", "any mail:send credential") lives here. Before this
  ticket the same pattern existed for 2 scopes; PAN-050 makes it carry the most security-relevant text (mail:send).
  The hint in `FormDescription` is tied to the select through `aria-describedby` (FormControl), but it holds only the
  `RUNTIME_ADVICE` text, not the new risk sentence. Fix: render the `<p role='status'>` always (empty when not a
  runtime scope), as the neighbouring "Issuing…" region at line 321 already does; or fold `runtimeNote` into the
  `credentialScopeHints` text so it is read through `aria-describedby`. Not blocking: the text is visible, in DOM
  order directly after the field, and changing scope within runtime scopes does swap text in a mounted region.
  Pre-existing pattern, so not raised as 🔴.
- 💭 **Redundant announcements** — `credentialScopeHints[mail:send]` and `runtimeNote(mail:send)` both state the
  scope's purpose; a screen reader user may hear two similar sentences (describedby on focus, status on change).
  Consider keeping one place for each: hint = what it is; note = the risk only.
- 💭 **Scope option labels are raw ids** (`mail:send`, `credentials:introspect`), as for existing scopes. Acceptable
  for staff users and consistent; the hint under the field explains each. No 3.3.2 failure.

### Checked and fine
- 409 messages (`errors.ts`, `admin_app`, `scope_not_allowed_for_app`) render in `<p role='alert'>`: announced on
  insertion (4.1.3), text-only, plain words, no colour-only cue (1.4.1). `text-destructive` token unchanged.
- Select keeps its label ("Scope" via FormLabel), `aria-required`, error via FormMessage, and `setFocus('scope')`
  on invalid submit. 7 options in the Radix select keep arrow/typeahead keyboard operation (2.1.1, 4.1.2); no
  change to dialog focus handling (focus trap, Escape lock while pending, focus return, focus on Copy in reveal).
- Reveal step: `isRuntimeScope(issued.scope)` now covers both new scopes, so the deploy-environment `Alert` shows;
  no new markup.
- No new colours, icons, images, or custom widgets, so contrast and non-text content are unchanged.

### Follow-ups
- Optional (debt-worthy only if Ming wants): make all status regions in this dialog always-mounted (the runtime note,
  and the one at line 191) so announcements are reliable.
