**ux-architect consult, PAN-046 (Bug reports).** I read the ticket, spec §5.8 and `sidebar-data.ts`. I did not read the existing audit-log or users features, or PAN-041. Check that the patterns below match them.

## Findings
- The sidebar has groups General / Identity & access / Governance / Other. Items carry `permission: RP[...]` from `src/lib/permissions/registry`. A new route needs a registry entry for `admin:bug-reports:read`, and its nav item needs the same.
- Spec §5.8 says no role holds `admin:bug-reports:*` today, so only `admin:*` holders will see the screen. A user without access must never see the nav item or the route (R4). A direct URL must show the 403 page.
- Images are PAN-047, so the detail view needs a clear slot for them.

## Recommendations
**Navigation**
1. Add a "Bug reports" item (lucide `Bug` icon) to the **Governance** group, next to Audit log. It is a staff triage queue, not identity data, and a new top-level group for one item is not worth it. Route: `/bug-reports` for the list and `/bug-reports/$reportId` for the detail. Register both with `admin:bug-reports:read`.
2. Do not add a badge or count for open reports. Notifications and a dashboard tile are out of v1.

**List and detail layout** (AC 2, 3)
3. Use the shared `data-table` component, server-paginated (`limit` and `offset`, `limit` ≤ 100), sorted newest first with no client sort control. Columns: App, Description (preview, one line, truncated, plain text), Reporter, Status badge, App version, Release, Created.
4. For the reporter, show the display name or an id. Never put an email in a URL, link or `title` attribute (R5).
5. Row click opens the detail as a **separate route**, `/bug-reports/$reportId`, not a side sheet. A URL-addressable detail suits sharing between staff, keeps focus management simple, and gives a clean 404 state. The first column's description is a real `<Link>` so keyboard users can reach it. The detail page has a "Back to bug reports" link that keeps the list's search params.
6. Detail layout, two columns on desktop and stacked on mobile:
   - Main column: description (`whitespace-pre-wrap`, plain text), then the resolution note editor, then an Attachments placeholder section for PAN-047 (render it only if the API returns attachments; otherwise leave it out).
   - Side column: a `<dl>` of status, app, reporter, created, handler, app version, release (with the match label), page URL and user agent. Show every field the API read returns.
7. Header: title is "Bug report" plus a short id. Status badge sits beside it. Primary action on the right: "Mark done" when the status is open, "Reopen" when it is done. Hide or disable both without `admin:bug-reports:write`. A read-only user sees a short note "You have read-only access".

**Filters** (AC 2)
8. Put the filters in a toolbar above the table, all stored in URL search params (zod search schema in the route): `app` (select, fed by the apps list), `status` (all / open / done), `from` and `to` (date range), `release_id`, plus `offset` or `page`.
9. Changing any filter resets the page to 1. Show a "Clear filters" button when any filter is active. The empty state must say "No bug reports match these filters" with that button, and differ from "No bug reports yet".
10. `release_id` is a select, not a free text box. Narrow its options by the chosen app, and disable it until an app is chosen, because releases are per app. If the releases list is unavailable (the PAN-0xx release log is spec §5.9, possibly not ready), fall back to accepting `release_id` from the URL only. Show it as a removable chip such as "Release: <version>", with the raw id as the fallback text.
11. Validate dates on the client: `from` must not be after `to`. Use date-only values.

**Release match labelling** (AC 4)
12. Shown in both the list column and the detail page:
    - `reported`: the release version as plain text, with a link to the release if the release screen exists. No extra label.
    - `inferred`: the version followed by a small outlined badge "Guess". Tooltip or help text: "Inferred from the app version and report time, not sent by the app". The label must not depend on the tooltip alone. Put the same text in visible text on the detail page, and use `aria-label` or visually hidden text in the list. Do not rely on colour alone (R10).
    - `none`: muted "No release". Detail adds "The app did not report a release and none could be inferred."
    - Linked release deleted (`release: null` while an id or match exists): "Release removed" in muted text, with the stored version string if the API gives one. This must not look the same as `none`.
13. Do not mix up app version and release. App version is what the app reported. Release is the linked record. Keep two labelled rows.

**Done, reopen, note flows** (AC 5, 6)
14. Mark done and Reopen use the shared `confirm-dialog`. The title names the report, for example "Mark bug report #A1B2 as done?". The body gives the app and the description preview. Mark done also shows the note field so the staff member can write a resolution note in the same step. Reopen explains that the status returns to open and who was set as handler. Buttons are "Cancel" and "Mark done" or "Reopen". Mark done is not a destructive style. The dialog's confirm button shows a pending state and is disabled while the request runs (no optimistic update, R9).
15. Note editing is inline on the detail page: a labelled textarea, "Save note" and "Discard" buttons, a character counter if the API has a limit, and the label "Staff only, never shown to the reporter". Clearing the note is allowed: saving an empty value sends `null` or `""`, whichever the API takes. Saving does not need a confirmation dialog, because it is reversible and non-destructive, but "Clear note" should be an explicit action, not just an empty save. Disable Save when the text is unchanged.
16. On 412: keep the typed note in the textarea. Show an inline `role="alert"` banner "This report was changed by someone else. Reload to see the latest, then save your note again." with a "Reload" button. Reload refetches the detail and replaces the *server* values. It must not silently overwrite the draft. Show the newer server note beside the draft so the user can copy from it. Do the same in the done and reopen dialog: keep it open, show the conflict, offer reload.
17. 404: a "Report not found" empty state with a back link. 403 from the API: reuse the shared forbidden state. In a mutation, show the API error message in the dialog or banner, and the controls stay in place.
18. After success: invalidate list and detail queries (AC 7), close the dialog, and announce via a `role="status"` live region and a sonner toast, for example "Bug report #A1B2 marked done". Move focus back to the action button, which changes label after the change. Do not let the toast be the only announcement.

**Safety of rendered data** (AC 3)
19. Render all text through React text nodes. Preserve line breaks with CSS. `page_url`: a link only if `new URL(x).protocol` is `http:` or `https:`. Otherwise show it as plain text with no link. Use `rel="noopener noreferrer" target="_blank"`. Show the URL as text with a "may be unsafe, from the app" hint, and do not hide the host. The user agent is plain, monospace, wrapped text. Truncate very long strings in the list only.

**Accessibility** (R10)
20. The table has a caption or `aria-label`, and headers with scope. Status badges contain text, not only colour. The filters are labelled and the list's result count is in an `aria-live="polite"` region ("12 reports"). Dialogs trap focus and return it to the trigger. Loading uses skeleton rows with `aria-busy`.

## Risks
- No role holds `admin:bug-reports:*`, so QA and demo need an `admin:*` account. Tests must cover the read-only user (read permission without write), because that state is hard to reach manually.
- If the API orders by `created_at` and offset paging shifts as new reports arrive, rows can repeat across pages. Accept this, as the list is not live.
- Per-app access (Q16) is not available. Do not add a UI-side app scoping as a substitute (R1, R4). Mention this in the screen's empty or 403 text only if the owner wants it.
- Showing the reporter's identity may leak PII into error reports or `title` tooltips. Keep the display to a name or id.
- Linking to release screens that do not exist yet would produce dead links. Check §5.9 and the PAN backlog for the state of the release log.

## Open questions
1. Does the API return the reporter as a name, an id, or an email? This decides what the Reporter column can show (R5).
2. Is the note limited in length, and does the API clear it on `null`, on `""`, or both?
3. Does mark done need a note, or is it optional? I assumed optional.
4. Who does the API record as "handler": the user who last marked it done, or who first touched it? Does reopen clear the handler?
5. Is the date range filtered on `created_at` in UTC, and are the bounds inclusive? Use date-only values, and tell the user the timezone.
6. Does the list's `release` carry a version string when the release is deleted, or is it `null` entirely? The "Release removed" label needs a way to tell this apart from `none`.
7. Should the nav item go in Governance (my suggestion) or in a new "Support" group in case more triage screens follow?
8. Is the apps list reachable with only `admin:bug-reports:read`? If the app filter needs `admin:apps:read`, the filter needs a fallback built from the apps found in the results, or from the permission the user has.
