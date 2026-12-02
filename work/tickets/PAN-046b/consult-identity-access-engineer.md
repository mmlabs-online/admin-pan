## PAN-046b consult: identity and access (write gating, 403 on PATCH, unknown source, ETag lifecycle)

Slice 1 left a clean base. The registry has `bugReports.view`, the route entry and the nav item. `Can`, `queryView`, `ForbiddenPanel variant='inline'`, the 403 permission refresher and `clearOnAuthChange` all exist. Slice 2 needs no new auth code. The real risks are in the ETag lifecycle: which ETag a write is based on, an auth-change race, and Cloudflare weakening the tag. None of them is in the permission gating.

### Findings

1. **Registry.** `admin:bug-reports:write` is already in `ADMIN_PERMISSIONS`, but no `ACTIONS` entry uses it yet (`src/lib/permissions/registry.ts:248-251` only has `bugReports.view`). In the snapshot, `PATCH /api/v1/bug-reports/{report_id}` has `x-permission: admin:bug-reports:write` and no `x-requires-super` (`src/api/openapi.json:18081-18259`). So `perm()` is the right helper, not `superOf()`.
2. **`Can disable` takes exactly one `ActionId`** (`src/components/permissions/can.tsx:12-19`). It disables only on `denied` and renders its own "Requires admin:bug-reports:write" span, linked by `describedBy`. It does not know about any other reason to disable, such as a missing ETag or a pending mutation.
3. **Fail-open source.** `MePermissionProvider` gives `unknown` while loading and on any error, and the default context is `unknownPermissionSource` (`src/context/permission-provider.tsx:31-36,75-81`). Without a provider in tests, controls are enabled. That is the right harness for the "unknown + PATCH 403" test.
4. **403 plumbing on mutations.** `MutationCache.onError` calls `refresh(error)` *before* the `handlesOwnErrors` check (`src/lib/query-client.ts:56-61`). An inline-handled PATCH 403 `permission_denied` still refetches `/me/permissions`, so the controls flip to disabled on their own. `forbiddenCopy` never shows the server message (`src/lib/forbidden.ts`). `isForbidden` matches only `kind: 'http'`, so a gate 403 (`not_member`) stays with AuthGate. `users-status-dialog.tsx` is the existing inline-403 dialog pattern to copy.
5. **If-Match typing.** In the generated schema, `If-Match` is a header parameter typed `string[] | null` (FastAPI list header), not `string` (`openapi.json:18095-18115`). openapi-fetch's array-header serialisation (`append` per item, or `String(array)`) is not visible here because `node_modules` is not installed. With one element both give the same value, but a test must pin it.
6. **The 412 carries the current ETag only as a header**, and the OpenAPI does not even list it under the 412 headers. `ApiError` deliberately holds no headers (`src/api/errors.ts:36`), and the middleware throws before the caller sees the `Response` (`src/api/client.ts:91-94`). The client cannot read the 412's ETag without widening `ApiError`, and it should not. "Reload = re-GET" is the right design.
7. **CORS.** Already verified in the PAN-046 plan (`org-admin-api app/core/cors.py:45-48`): the API allows the `If-Match` request header and exposes `ETag`.
8. **The auth epoch is not an account-change signal.** `currentAuthEpoch()` only increments on a final 401 (`src/api/auth-hooks.ts:15-19`). No mutation in the repo uses `setQueryData` today, so writing the PATCH response into the cache (as the split proposal does) is a new pattern with no existing guard.
9. **List rows have no ETag.** Only `GET /bug-reports/{id}` and PATCH return one (`openapi.json:17978,18138`).

### Recommendations

**AC1 / R4: registry actions**
- Add these three actions, each as `perm('admin:bug-reports:write', 'PATCH /api/v1/bug-reports/{report_id}')`:
  - `'bugReports.markDone'`
  - `'bugReports.reopen'`
  - `'bugReports.editNote'`
- `registry.test.ts` checks each one against the snapshot automatically.
- Do not use `admin:*`, and do not merge the three into one id. Separate ids keep the copy and tests clear.

**AC1: Can / disable gating**
- Put the write controls only in the detail sheet, not as table row actions (Finding 9). A row action would need a detail fetch first to get the ETag, and without one it could only fail closed.
- Wrap Mark done, Reopen, Edit note, Save note and Clear note in `<Can action=… disable>`.
- Compute the final state as `disabled = permDisabled || !baseEtag || mutation.isPending`.
- Build `aria-describedby` from every reason that applies: the `Can` id plus the id of a visible "Can't save safely. Reload the report." text when there is no ETag. Each reason must be visible text, not a tooltip (R10).
- Show only one of Done or Reopen, depending on `status`.
- When the source is `denied`, keep showing the note as read-only plain text (as in slice 1). Do not render a disabled textarea that holds the note.
- Keep dialog and draft state in the sheet, not inside the `Can` render prop. After a 403, the permission refetch flips the trigger to disabled. The open dialog and the typed draft must survive that re-render.
- When a dialog closes after its trigger has become disabled, return focus to the sheet title or the reason text. Focus cannot go back to a disabled button.

**AC1 / AC5: 403 on PATCH, handled inline**
- Set `useUpdateBugReportMutation` with `meta: { handlesOwnErrors: true }` and `retry: false`.
- On `isForbidden(err)`, the dialog or note editor stays open, the draft is kept, and `<ForbiddenPanel variant='inline' copy={forbiddenCopy(err)}>` is shown.
- Do not record a "learned denial" (ADR 0004). Rely on the refresher.
- Do not toast on 403. The global `handleServerError` is already skipped by `handlesOwnErrors`.

**Unknown-permission source (AC5 tests)**
- Render the sheet without a `PermissionProvider`, or with `unknownPermissionSource`, and mock PATCH to answer 403 `permission_denied` with `details.required = 'admin:bug-reports:write'`. Assert:
  - the controls start enabled
  - the inline panel shows the required permission
  - the draft is unchanged
  - no optimistic status change happened
  - no toast is shown
- Add a separate unit test with a real `createQueryClient()` asserting that a PATCH 403 invalidates `mePermissionsKeys.all` even though `handlesOwnErrors` is set. That pins the refresh path.
- Read-only test: `WithPermissions granted={['admin:bug-reports:read']}`. Assert the data renders, the controls are disabled, "Requires admin:bug-reports:write" is visible and linked, and no PATCH is sent.

**AC5 / R9: ETag source and lifecycle**
- **ETag helper:** put `unwrapWithEtag(result) → { data, etag: string | null }` in `src/api/` (R2).
  - Return `etag` only if it is a single **strong** entity tag: `/^"[\x21\x23-\x7E\x80-\xFF]*"$/`.
  - Treat a weak tag (`W/"…"`), a list, `*` or an empty value as `null`, which disables the writes (fail closed).
  - Never send `*`, never send an empty header, and never omit the header (that would make the write unconditional).
- **Detail query:** `queryFn` returns `{ report, etag }`, with the same key `['bug-reports','detail',id]`, `staleTime: 0` and `gcTime: BUG_REPORTS_GC_TIME_MS`.
  - Keep no ETag in a module variable, a ref that outlives the sheet, zustand or storage. `clearOnAuthChange` (`queryClient.clear()`) then drops it with the report.
  - Add a test: after `clearOnAuthChange` fires, `getQueryData(detail(id))` is `undefined`.
- **Base ETag captured when the user starts an action (important).** In PROD, `refetchOnWindowFocus` is on and the detail has `staleTime: 0`, so the detail query refreshes its ETag silently while someone is typing.
  - If the PATCH used the *current* query ETag, a note drafted against version N would be sent with version N+1's tag. That overwrites another admin's change, and the 412 that should have caught it never happens: a lost update.
  - So capture `baseEtag` (and the base note) when the confirm dialog opens or when note editing starts, and send that value.
  - If the query's ETag changes while the draft is open, show "This report changed since you started editing" with Reload. Do not rebase silently.
  - Test: start editing, refetch with a new ETag, Save sends the *old* tag, the server answers 412, and the banner appears.
- **Sending the header:** `params: { header: { 'If-Match': [baseEtag] } }`. Pin in a test that the request has exactly one `If-Match` header whose value is byte-equal to the ETag received, quotes included (Finding 5).
- **Fail closed:** if `baseEtag` is null, the mutation function throws before calling `api.PATCH`. That is a second guard behind the disabled button. Test that `fakeApi` saw no PATCH call.
- **After a 200:**
  - Write the PATCH response's `{ report, etag }` into the cache only if the detail query still exists: `if (qc.getQueryData(key) !== undefined) qc.setQueryData(key, …)`. Otherwise a PATCH still in flight across a sign-out or account switch would put the previous account's data back into the cleared cache (Finding 8).
  - Then invalidate `bugReportsKeys.lists()`.
  - Call `cancelQueries({ queryKey: detail })` in `onMutate`, so an older detail refetch cannot overwrite the newer ETag.
  - Add a test: clear the cache mid-flight, then resolve the PATCH, and the detail key stays empty.
- **On 412:** do not auto-refetch. Reload refetches the detail and resets `baseEtag`. In the note editor the draft is kept and the newly saved note is shown beside it.
- **On 404:** invalidate `bugReportsKeys.all`; the sheet shows "no longer exists".
- **On 401:** the gate takes over. The draft is lost by design. Never persist the draft (it may contain PII; R3/R5).

**ADR 0009**
- Record three rules:
  - strong ETag only, else fail closed
  - the base ETag is captured when the action starts
  - the 412 ETag is not read; Reload re-GETs instead
- Include the auth-change cache guard. PAN-044 will reuse it.

### Risks

1. **Cloudflare weakens strong ETags** on responses it compresses, unless "Respect Strong ETags" is enabled for the zone. The API sits behind Cloudflare Tunnel. A `W/"…"` tag sent back gets a 412 (the API rejects weak tags), so every write would 412 in a loop. With the strong-only rule above it fails closed instead, which is safe but means no write works. Verify against the deployed API before release. If needed, record a follow-up in `mmlabs-online/deployment` or org-admin-api to enable "Respect Strong ETags", or to send `Cache-Control: no-transform` on these responses.
2. **Silent rebase lost-update** if the implementer sends the live query ETag instead of the captured base ETag (see above). It is the easiest bug to miss and the hardest to notice in production.
3. **Fail-open window.** While the source is `unknown`, read-only staff see enabled controls and can type a long note before they get a 403. That is acceptable only because the draft is kept and the 403 is shown inline; the tests must cover it.
4. **Repopulating the cache across accounts** through a `setQueryData` in `onSuccess`, if the existence guard is skipped.
5. **Per-app admins (Q16) are unchanged.** `:write` is global to all apps, and the UI must not imply per-app scoping in its copy.

### Open questions

1. Has anyone checked the deployed `api.mmlabs.online` GET `/bug-reports/{id}` ETag for weakening through Cloudflare? If it arrives weak, is PAN-046b shipped with writes failing closed (disabled with a reason), or blocked until the infra follow-up?
2. Note editing while the report is `open` versus `done`: the API allows both. Should the UI allow a note on an open report? The API's answer is yes; flag this to UX if the spec intends otherwise.
3. Should there be one shared "Requires admin:bug-reports:write" line for the sheet's action bar instead of one per control (three repeated spans)? This is UX and a11y polish; `Can` would need a small `hideReason` option, or the actions could be grouped under one `Can`. It is R7-sensitive, so the planner should decide.

Relevant files:
- /home/user/admin-pan/work/tickets/PAN-046b/ticket.md
- /home/user/admin-pan/work/tickets/PAN-046/plan.md (Split proposal)
- /home/user/admin-pan/src/lib/permissions/registry.ts
- /home/user/admin-pan/src/components/permissions/can.tsx
- /home/user/admin-pan/src/context/permission-provider.tsx
- /home/user/admin-pan/src/lib/query-client.ts
- /home/user/admin-pan/src/lib/permissions/permission-refresh.ts
- /home/user/admin-pan/src/lib/forbidden.ts
- /home/user/admin-pan/src/api/client.ts
- /home/user/admin-pan/src/api/errors.ts
- /home/user/admin-pan/src/api/auth-hooks.ts
- /home/user/admin-pan/src/api/openapi.json (lines 17978, 18081-18259)
- /home/user/admin-pan/src/features/bug-reports/api/queries.ts
- /home/user/admin-pan/src/features/bug-reports/components/bug-report-detail-sheet.tsx
- /home/user/admin-pan/src/features/users/components/users-status-dialog.tsx (inline-403 dialog pattern)
- /home/user/admin-pan/src/test-utils/permissions.tsx
