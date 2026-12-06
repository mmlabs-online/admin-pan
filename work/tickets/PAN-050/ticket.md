# PAN-050: Report admin-pan's own releases to the org-admin-api release log

| Field | Value |
|---|---|
| State | BACKLOG |
| Priority | P2 |
| Size | S |
| Areas | architecture, security |
| Gate | plan-approval |
| Depends on | PAN-022, PAN-048 |
| Needs Ming | M-1 |
| Attempts | 0 |
| Created | 2026-12-06 |
| Claimed by | — |
| PR | — |

## Goal
Every admin-pan production release appears in the Releases screen like the other apps' releases, so staff can see which admin-pan version is live and which PRs it contains.

## Scope reference
`docs/spec-v1.md` §5.9 (release log, PAN-048); org-admin-api `docs/release-log.md` (ADM-037, "App write") and ADR-0021 (D30: "admin-pan is registered as its own app row; use its own key, not `admin`"). Follow-up of PAN-048 (plan follow-up 1, ux-architect rec 8) and PAN-022 (`release.yml`).

## Scope
- In `.github/workflows/release.yml`, after the image is pushed, add one step that calls `PUT /api/v1/apps/<admin-pan app key>/releases/production/<vX.Y.Z>` with `git_sha`, `images[{name, digest}]` and `changes[]` (PRs merged since the previous release: `pr_url`, title, `ticket_id` from `PAN-xxx` / `BUG-xxx`, `risk` from the risk-tier label when present).
- The credential is the secret `MMLABS_RELEASE_CREDENTIAL` in the GitHub Environment `release` (M-1).
- A failed report is a warning, never a failed job (`continue-on-error: true` and `|| echo "::warning::…"`).

## Out of scope
- The deploy report (`…/deployment`): it is sent by `mmlabs-online/deployment`, not by this repo.
- Staging builds (admin-pan has no staging release flow today).
- Any change to org-admin-api.

## Acceptance criteria
- [ ] `release.yml` sends exactly one app-write `PUT` per release, after the image push, with `Authorization: Bearer ${{ secrets.MMLABS_RELEASE_CREDENTIAL }}`, a body that follows `docs/release-log.md` (strict fields, `version` = the release tag `vX.Y.Z`, `git_sha` 40 hex, image digest `sha256:…`).
- [ ] `changes[]` lists the PRs merged since the previous release tag (at most 200; titles only, no PII per the release-log PII rule).
- [ ] A 4xx, 5xx, 429 or timeout only produces a workflow warning; the release job still succeeds. The secret never appears in logs, arguments or files (R5).
- [ ] When the secret is not set, the step is skipped with a notice instead of failing.
- [ ] `docs/deploy.md` (or the release section it has) explains the new step, the secret and how to repeat the call to repair the log.

## Technical notes
- Files: `.github/workflows/release.yml` (High path → plan approval), `docs/deploy.md`; possibly a small script under `scripts/` that builds the JSON body (testable with a dry run).
- The admin-pan app key in org-admin-api must be confirmed (M-1); `admin` is org-admin-api's own key and must not be used.
- Risks: the body builder must stay within the API's strict schema (unknown fields → 422); the PR list needs the previous tag (first release: no previous tag → empty or bounded list).

## Test plan
- Unit / script: dry-run the body builder against a fixture of merged PRs; validate the JSON shape.
- Manual: after the next release, the release shows in admin-pan's Releases screen with its PRs; repeat the step once to confirm `200` (idempotent).

## Notes / answers from Ming

## Handoff
