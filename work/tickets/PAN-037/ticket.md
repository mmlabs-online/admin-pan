# PAN-037: Name sort is case- and accent-insensitive; add "Members" sort to the Apps list

| Field | Value |
|---|---|
| State | MERGED |
| Priority | P3 |
| Areas | api, ui |
| Attempts | 1 |
| Created | 2026-11-29 |
| PR | https://github.com/mmlabs-online/admin-pan/pull/51 |
| Gate | none |
| Claimed by | |

## Goal
org-admin-api now sorts organizations and apps by name case- and accent-insensitively (Vietnamese-friendly), and apps can be sorted by `member_count`. Make the UI rely on that order and offer the new sort.

## Spec reference
`docs/spec-v1.md` §5.3, §5.4 (list filters and sort, PAN-029).

## Depends on
PAN-029 (DONE); org-admin-api ADM-026 (MERGED, main 1b0f03e: `name`/`-name` = `lower(name COLLATE "und-x-icu")`, then `id`; apps `member_count`/`-member_count`).

## Acceptance criteria
- [ ] Organizations and Apps lists send `sort=name` / `-name` unchanged and never re-sort names on the client; a test with mixed-case and accented names asserts the UI keeps the API order.
- [ ] The Apps list offers sort by Members (`member_count` / `-member_count`) in its sort control and URL search schema (today `appsSearchSchema` drops `member_count`); OpenAPI fragment for the apps `sort` parameter refreshed (R2).
- [ ] Existing sort values and defaults unchanged.
- [ ] Tests for the new sort option (request param sent, URL round-trip).

## Notes / answers from owner
- 2026-11-29 (owner): sort by name is now case- and accent-insensitive.
- org-admin-api's merge gate M-10 (ICU collation `und-x-icu` on prod) must hold, or every name sort answers 500 — an API deploy matter, not a UI one.

## Handoff

### 2026-12-03 — claude — DONE
- Agent calls: 5, ~201k subagent tokens (frontend-developer×1 28k, planner×1 69k, implementer×1 39k, reviewer×1 41k, accessibility-auditor×1 25k; agent default models).
- Done: consult → plan (READY, no gate; Members column restored as in-scope, A2) → implement attempt 1 (21cc4d5) → review PASS (full suite 1405/1405) + a11y no blockers → PR https://github.com/mmlabs-online/admin-pan/pull/51.
- In progress / next: Ming reviews and merges PR #51.
- Gotchas: name sort on prod needs org-admin-api gate M-10 (ICU collation). Board updated on the session branch.
