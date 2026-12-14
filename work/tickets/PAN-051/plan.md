Status: READY

# Plan — PAN-051: Apps: open an app's own admin panel and set its admin_url

## Scope summary
Quoted from `work/tickets/PAN-051/ticket.md`:
- "Refresh `src/api/openapi.json` from org-admin-api `main` and regenerate `src/api/schema.d.ts` (field `admin_url`)."
- "Row action "Open admin panel" and a link of the same name in the app detail sheet. The link opens in a new tab with `rel="noopener noreferrer"` and an external-link icon, and the sheet shows the host next to it."
- "Optional "Admin panel URL" input in the app form, on create and edit. An empty value sends `null`, which clears the URL."
- Out of scope: any org-admin-api change, reachability checks (Q20), iframe/SSO/per-app admins, building the URL from `origins` (R1).

Contract facts, verified in the clone (`/home/user/mmlabs-online/org-admin-api`, read only):
- `rbac/schemas.py:61` `AppCreate.admin_url: str | None = None`; `:98` `AppUpdate.admin_url` (null clears, absent unchanged, `""` refused); `:140` `AppFields.admin_url` on `AppRead` (`default=None`, so the generated TS field may come out optional).
- `rbac/service.py:162-186`: 422 `unprocessable`, `details: [{"field": "admin_url", "reason": R}]`, R in `admin_url_invalid`, `admin_url_too_long`, `admin_url_host_not_in_origins`, `admin_url_loopback_not_allowed`. `service.py:506-509`: non-null `admin_url` on the `admin` app is 422 field `admin_url`, reason `admin_app_not_allowed`. `service.py:628-639`: 409 `conflict`, `details: [{"field": "origins", "reason": "admin_url_origin_in_use"}]` unless the same PATCH sets or clears `admin_url`.
- Permissions are unchanged: read `admin:apps:read`, write `admin:apps:write` (ADM-068 plan, AC 6 / OQ103).
- The API stores the URL normalized (scheme and host lowercased, default port dropped). The form must not treat that as a change by the user: compare the trimmed input to the stored value as is, and let the API no-op a case-only difference.

## Acceptance criteria → verification
| # | Criterion | How the reviewer verifies it |
|---|---|---|
| 1 | Safe `admin_url` shows "Open admin panel" in the row actions and the detail sheet. The sheet shows the host. New tab, `rel="noopener noreferrer"`, accessible name includes the app key | `apps-table.test.tsx › shows Open admin panel for an app with a safe admin_url`; `app-detail-sheet.test.tsx › admin panel link: href, target, rel, name with app key, host`. Locally: the link opens in a new tab |
| 2 | `admin_url: null` gives no row action and the sheet says "No admin panel". An unsafe value (`javascript:…`, relative) is never a link and shows as plain text | `apps-table.test.tsx › no row action when admin_url is null or unsafe`; `app-detail-sheet.test.tsx › No admin panel when null`, `› unsafe admin_url is plain text, no anchor` (assert `queryByRole('link')` is null and the text is present) |
| 3 | A disabled app still shows the link plus an "app is disabled" note | `app-detail-sheet.test.tsx › disabled app keeps the link and shows the note`; `apps-table.test.tsx › disabled app keeps the row action` |
| 4 | The link shows for `admin:apps:read`; the URL input only for `admin:apps:write`; no input for the `admin` app | `apps-table.test.tsx › read-only caller sees the link` (permissions with only `admin:apps:read`); `app-form-dialog.test.tsx › URL input hidden without apps.update / apps.register`, `› no URL input for the admin app` |
| 5 | The form sets `admin_url` on create and edit and clears with `null`. A 422 shows on the field per `details[].reason`. A 403 is handled. A 409 `admin_url_origin_in_use` shows on `origins`. Apps queries are invalidated after a save | `app-form-dialog.test.tsx › create sends admin_url`, `› create without URL omits it`, `› edit sets admin_url`, `› edit clears with null (not "")`, `› edit with unchanged URL sends nothing`, `› 422 <reason> shows on the field with a linked error` (it.each over the five reasons), `› 409 admin_url_origin_in_use on origins`, `› 403 shows the forbidden panel`; `data/errors.test.ts` cases; the existing invalidation test in `api/queries.test.tsx` still passes |
| 6 | Types come from the regenerated OpenAPI schema; no hand-written `admin_url` type | `pnpm api:types && git diff --exit-code src/api/schema.d.ts` is clean; `grep -n admin_url src` shows no hand-written type; `data.test.ts › openapi snapshot has admin_url on AppCreate, AppUpdate, AppRead` |
| — | R8 | `pnpm typecheck && pnpm lint && pnpm format:check && pnpm test && pnpm build` green |

## Ming verification after merge
With a local or hosted org-admin-api, set an admin URL on one real app (its origin must be one of the app's origins). Open it from the row and from the sheet. Check that the admin app shows no URL input. (ADM-068's own post-deploy check covers the API side.)

## Files to create / modify
No file matches a High path of `.claude/loop.config.md` (I did not find a match; the implementer confirms with `.claude/loop.config.md`). Gate is "none".

| File | Change | Required because | High path? |
|---|---|---|---|
| `src/api/openapi.json` | Refresh from org-admin-api `main` (method under Approach 0) | R2, AC 6 | No |
| `src/api/schema.d.ts` | Output of `pnpm api:types` (never hand-edit) | R2, CI drift check | No |
| `src/lib/safe-external-href.ts` | Add `safeAdminPanelHref(raw)`: `safeExternalHref(raw)`, then reject `http:` unless `hostname` is `localhost` or `127.0.0.1`, reject a URL with username/password. Existing `safeExternalHref` stays as is (releases and bug-reports use it) | Q17 (b), R6. A wrapper keeps the other two callers unchanged | No |
| `src/lib/safe-external-href.test.ts` | Tests for the wrapper | Test plan (unit) | No |
| `src/features/apps/data/app-schema.ts` | Add `admin_url: z.string().trim().max(ADMIN_URL_MAX, ...)` to `appFormSchema` and `export const ADMIN_URL_MAX = 2048` (note: the API owns the rest; no scheme check here) | AC 5 | No |
| `src/features/apps/data/app-schema.test.ts` | Tests for `admin_url` (empty valid, 2048 ok, 2049 error, trimmed) | R8 | No |
| `src/features/apps/data/data.ts` | `appUpdateDiff`: add `admin_url` (`''` → `null`, only when it differs from `current.admin_url ?? ''`, never for the `admin` app). Export a helper `adminUrlFormValue(app)` (`app.admin_url ?? ''`) if useful. Line 139-159 | AC 5 | No |
| `src/features/apps/data/data.test.ts` | Diff tests; openapi snapshot guard for `admin_url` | AC 5, 6 | No |
| `src/features/apps/data/errors.ts` | `AppFormField` and `APP_FIELDS` get `'admin_url'`; `UNPROCESSABLE_BY_FIELD` gets five `admin_url/<reason>` entries; `CONFLICT_BY_FIELD` gets `'origins/admin_url_origin_in_use'` (lines 9-34, 95-108, 122-201). Copy under Approach 5 | AC 5 | No |
| `src/features/apps/data/errors.test.ts` | Cases for the new mappings | AC 5 | No |
| `src/features/apps/components/app-form-dialog.tsx` | "Admin panel URL" input after Origins (or after Org mode); default value; create body; sent via diff on edit; hidden for the `admin` app and without permission (lines 162-185, 232-238, 466-535) | AC 4, 5 | No |
| `src/features/apps/components/apps-row-actions.tsx` | Link button "Open admin panel" for `apps.view` holders, outside the `apps.update` dropdown (lines 26-37) | AC 1-4 | No |
| `src/features/apps/components/admin-panel-link.tsx` (new) | One small component used by the row and the sheet: `<a href target='_blank' rel='noopener noreferrer'>` with an `ExternalLink` icon (`aria-hidden`), an sr-only "(opens in a new tab)", and the accessible name `Open admin panel for <key>`. Takes `app` and `variant: 'row' \| 'sheet'`. Returns `null` when `safeAdminPanelHref` fails (the row) | One place for R6 and R10 | No |
| `src/features/apps/components/app-detail-sheet.tsx` | `AppOverview` rows (from line 163): "Admin panel" row: link + host + disabled note; "No admin panel" when null; plain text (`<code>`) when unsafe | AC 1-3 | No |
| `src/features/apps/components/test-data.ts` | Give `calechip` and one more app an `admin_url`; the others `null`; keep the `admin` app `null`. Add any field that typecheck demands on other `App` literals | Fixtures | No |
| `src/features/apps/components/apps-table.test.tsx`, `app-detail-sheet.test.tsx`, `app-form-dialog.test.tsx` | Tests listed below | R8 | No |

## Data model / migration
None (admin-pan has no storage).

## API contract
Consumed only; owned by org-admin-api ADM-068 (merged).

| Method | Path | Request | Response | Codes | Permission |
|---|---|---|---|---|---|
| GET | `/api/v1/apps`, `/api/v1/apps/{key}` | unchanged | `AppRead` + `admin_url: string \| null` | as today | `admin:apps:read` |
| POST | `/api/v1/apps` | `AppCreate` + optional `admin_url` | `AppRead` | 201, 401, 403, 409, 422 (field `admin_url`: `admin_url_invalid`, `admin_url_too_long`, `admin_url_host_not_in_origins`, `admin_url_loopback_not_allowed`) | `admin:apps:write` |
| PATCH | `/api/v1/apps/{key}` | `AppUpdate` + `admin_url` (set, `null` clears, absent unchanged) | `AppRead` | 200, 401, 403, 404, 409 `conflict` (field `origins`, reason `admin_url_origin_in_use`), 422 (the four reasons + `admin_app_not_allowed`) | `admin:apps:write` (+ `admin:*` on the `admin` app) |

## Tests to write
| Test (file › name) | Covers |
|---|---|
| `src/lib/safe-external-href.test.ts › safeAdminPanelHref` (table): https any host ok; `http://localhost:5173/x` and `http://127.0.0.1:8080` ok; `http://example.com`, `http://[::1]`, `http://localhost.evil.com`, `javascript:alert(1)`, `data:text/html,x`, `//example.com`, `/admin`, `example.com`, `https://user:pw@example.com`, `''`, `null`, `undefined` → `null`; returns normalised `href` and `host` | AC 1, 2 (R6) |
| `app-schema.test.ts › appFormSchema admin_url` | empty and whitespace-only OK; 2048 chars OK; 2049 → message; value trimmed |
| `data.test.ts › appUpdateDiff admin_url` | set from null; clear → `null` (not `''`); unchanged → no key; same value with surrounding spaces → no key; the `admin` app never sends it; role fields unaffected |
| `data.test.ts › openapi snapshot has admin_url` (reads `openapi.json?raw` like the existing drift guards) | AC 6 |
| `errors.test.ts › admin_url 422 reasons` (it.each five reasons: field `admin_url`, plain-words copy, no server text, no alert) | AC 5 |
| `errors.test.ts › 409 admin_url_origin_in_use → origins`; `› origin_taken still wins its own mapping`; `› 403 on edit → forbidden alert` | AC 5 |
| `apps-table.test.tsx › Open admin panel row action` (safe, null, unsafe, disabled, read-only caller) | AC 1-4 |
| `app-detail-sheet.test.tsx › admin panel row` (link attrs, accessible name with key, host text, "No admin panel", unsafe plain text, disabled note, admin app shows "No admin panel") | AC 1-3 |
| `app-form-dialog.test.tsx › admin_url` (create with/without; edit set; clear sends `null`; unchanged sends nothing and makes no request; 422 per reason: error text linked by `aria-describedby`, field `aria-invalid`; 409 on origins; 403 panel; input hidden for the `admin` app and without the permission; query invalidation by the existing mutation hooks) | AC 4, 5 |

## Approach
0. **Refresh the OpenAPI snapshot (do first).** Earlier tickets (PAN-034, PAN-034b, `impl-log.md`) used the clone's own CLI, not a running app:
   1. In the clone: `git rev-parse --short HEAD`, and `git log --oneline -5 | grep -i 127` (or `grep -n admin_url app/modules/rbac/models.py`, which must match, line 141) to prove PR #127 is in. Never edit the clone (read-only).
   2. Generate into the scratchpad: `cd /home/user/mmlabs-online/org-admin-api && UV_PROJECT_ENVIRONMENT=<scratchpad>/oaa-venv DATABASE_URL=postgresql+asyncpg://x:x@localhost/x uv run python -m app.cli openapi --output <scratchpad>/openapi-<rev>.json` (the same command PAN-034 recorded; `make openapi OUT=…` is the same thing). It needs `uv` and network access for dependencies through the proxy.
   3. Compare with `src/api/openapi.json`. PAN-034/034b refreshed only fragments (the snapshot was not at main). Do the same here with a scratchpad Python script (keeps the `0.0` number formatting, keys sorted, 2-space JSON, trailing newline): replace `components.schemas.AppCreate`, `AppRead`, `AppUpdate`, and `paths['/api/v1/apps'].post` and `paths['/api/v1/apps/{key}'].patch` (new 409/422 texts). Check that every `$ref` target is already in the snapshot and deep-equal. If the full diff shows only `admin_url`-related changes, a full replace is also fine. If the full diff has unrelated changes, use the fragment replace and record the rest as a follow-up (as PAN-034 did).
   4. `pnpm api:types`. `git diff --stat src/api/` shows only `admin_url`-related changes. Run it again: no further diff. Record rev, command and diff stat in `impl-log.md`.
   5. If `uv` or its dependencies cannot be installed in this sandbox, do not hand-write types. Other options: (a) `python3 -m venv` plus `pip install` from `pyproject.toml` if the proxy allows PyPI; (b) a local `make dev` (needs Postgres) and `curl localhost:8000/openapi.json`; (c) if neither works, set the ticket `BLOCKED` with the note "snapshot refresh needs a machine with uv or Docker", and ask Ming to run step 2 and place the file at `<scratchpad>/openapi-<rev>.json`.
1. Look at the regenerated `AppRead` type. If `admin_url` is optional, read it with `app.admin_url ?? null` everywhere (a helper in `data.ts`). Fix typecheck errors in other `App` fixtures the minimal way.
2. `safeAdminPanelHref` + tests (R6; pure logic first). The Q17 rule lives in one place and the row, the sheet and the form all use it.
3. `app-schema.ts`, `data.ts` diff, `errors.ts` mapping, with unit tests.
4. `AdminPanelLink` component; wire it into the row (`Can action='apps.view'`) and the sheet. Sheet: row label "Admin panel"; content: the link text "Open admin panel", the host in `<span class='font-mono'>`, a "(app is disabled)" note when `status === 'disabled'`; "No admin panel" for null; the raw string in `<code>` for an unsafe value (never an `href`). The URL is shown as text only through React escaping (R6).
5. Form: a `FormField name='admin_url'` with `FormLabel` "Admin panel URL" and `FormDescription` "Link to this app's own admin UI. Optional; leave empty to remove it. Must start with https:// and use one of the app's origins." Show only when `currentRow?.key !== ADMIN_APP_KEY` and the caller can do the action (`useActionPermission(isEdit ? 'apps.update' : 'apps.register')` is not 'denied'; check `Can` / the hook in `src/context/permission-provider` and follow the pattern used for `apps.setSuperAdminRole`). Create body: add `admin_url` only when non-empty. Edit: via `appUpdateDiff`. The `admin_url` value is trimmed; `''` → `null` only in edit. Error copy (plain words, the API text is never shown):
   - `admin_url_invalid`: "Enter a full web address that starts with https:// and has no ? query."
   - `admin_url_too_long`: "This address is too long. Use at most 2048 characters."
   - `admin_url_host_not_in_origins`: "The address must be on one of this app's origins. Add the origin first, or change the address."
   - `admin_url_loopback_not_allowed`: "localhost addresses are not allowed in this environment."
   - `admin_app_not_allowed`: "The admin app can't have an admin panel URL."
   - 409 `admin_url_origin_in_use` (field `origins`): "The admin panel URL still uses one of these origins. Change or clear the admin panel URL in the same save, or keep the origin."
   Editing the origins and the URL together works in one PATCH (the API allows it), so no extra UI logic.
6. Rules: R1 (no URL built from origins), R2 (generated types, no HTTP outside `src/api/`; mutations already in `api/queries.ts`; `AppCreate` and `AppUpdate` types are the generated ones), R4 (link for `admin:apps:read`; input for `admin:apps:write`; a 403 is shown and the API stays the authority), R5/R6 (no URL in logs; scheme/host check before `href`; `rel` set), R8, R9 (this is not a destructive action, so no confirm dialog; the form stays non-optimistic and shows API errors), R10 (labelled input with linked error, link name includes key, icon `aria-hidden`, the new-tab hint is for screen readers too).
7. Run `pnpm format`, then all five checks.

## Specialist input used
None (fast lane; no consult files).

## Assumptions
- **Row action is a link button next to "View", not a menu item.** The dropdown is inside `Can action='apps.update'` (`apps-row-actions.tsx:38`), but the ticket says anyone with `admin:apps:read` sees the link, and a link is not a menu action. This keeps the link for read-only staff. Applies to the `admin` app too: it always has `null`, so nothing shows.
- `safeAdminPanelHref` is a wrapper, not a change to `safeExternalHref` (planner's decision under the ticket's technical notes). `[::1]` is not accepted for `http` (the ticket names only `localhost` / `127.0.0.1`); the API may store it, then it shows as plain text. Credentials in the URL (`user:pw@`) also fail the check; the API says the URL must carry no credentials.
- The client pre-check is only the 2048 length (the API owns the rest, R4); no scheme check in the form, so an `http://` value gets the API's `admin_url_invalid` message.
- The host shown in the sheet is `URL.host` from the wrapper (punycode for IDNs, includes the port).
- Hotspots: the files under `src/features/apps/` and `src/api/openapi.json` / `schema.d.ts` may also be edited by other open tickets. I did not scan the board; the orchestrator should expect a rebase if another apps ticket is in `IN_PROGRESS`, `REVIEW` or `DONE`. `openapi.json` is the most likely conflict.
- Size: about 300-400 changed lines excluding the generated snapshot (`schema.d.ts` and `openapi.json` add roughly 80-120 lines). One cycle.

## Blocking questions
None.

## Split proposal
None.
