## Attempt 1

Accessibility-auditor (code-level review; no axe or browser run). Verdict: no blockers; 2 should-fix, 2 notes.

### 🔴 Blockers
None.

### 🟡 Should-fix
1. 2.4.4 / G201 — `admin-panel-link.tsx:18-20, 27-39, 41-46`: the "opens in a new tab" warning is `sr-only`; sighted users only get an `aria-hidden` icon. Passes AA (accessible name correct). Fix: visible hint (title/tooltip, or "(new tab)" text in the sheet variant).
2. 2.4.7 / 2.4.11 — `admin-panel-link.tsx:27-32`: sheet variant is a raw `<a>` without an explicit `focus-visible` style; confirm the global base layer gives `a` a visible ring, else add `focus-visible:ring-2 focus-visible:ring-ring rounded-sm`.

### 💭 Notes
3. 2.5.8 — row variant `h-8` (32px), passes; sheet variant inline, exempt.
4. 2.5.3 — row links share the visible text "Open admin panel"; names are unique via sr-only "for <key>". Acceptable.

### 🟢 OK
- Link name "Open admin panel for <key> (opens in a new tab)", `rel='noopener noreferrer'`, unsafe URL renders text (R6).
- Form field: FormLabel/FormControl/FormDescription/FormMessage wiring; `aria-invalid` / `aria-describedby` asserted in tests; `noValidate` set; `inputMode='url'`.
- Errors: plain-language 422 messages on the field, first server error focused; 409 on the origins fieldset (`role='alert'`); 403 `role='alert'` panel.
- Detail sheet row in existing `dl/dt/dd`; empty states are text; "(app is disabled)" is text.

### Follow-ups
- Shared external-link pattern with a visible new-tab indicator in `components/` if a second use appears.
- axe-core on `/apps` with sheet and dialog open once e2e exists (PAN-023).
