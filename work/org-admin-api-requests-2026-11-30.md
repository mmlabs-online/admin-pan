# Requests to org-admin-api from admin-pan (2026-11-30)

Paste each prompt below into its own org-admin-api session. That repo's planner decides the design; this is a proposal. Checked against org-admin-api `main` f292148: OQ3 is open in its spec and no backlog ticket names it.

```
/idea "Mandatory second factor for staff on the admin app (OQ3)"
```

Context:
- The owner answered admin-pan spec §8 Q6 on 2026-11-26: a second-factor step for staff is mandatory in v1. That answers OQ3; org-admin-api's spec should record it.

What admin-pan needs from the contract (no design implied):
- A way to learn after the password step that a second factor is required or must be enrolled, with stable error codes.
- Enrolment, verification and recovery for staff who lose the factor, including the first super admin.
- No `aud=admin` token without a completed second factor; other apps unaffected.
- Audit entries for enrolment, reset and failed attempts; throttling of attempts.
- Support in `@mmlabs/auth-client`, because admin-pan may sign in only through it (R3).

Open for that repo: factor type (TOTP, passkey), whether the step is remembered per device session, and who may reset a colleague's factor.

---

```
/idea "App-scoped staff access to bug reports: an app's admins see and handle only their own app's reports"
```

Context:
- Owner decision 2026-11-30: bug reports are for the super admin and for the admins of each app. Super admin already works through `admin:*`.
- Today `admin:bug-reports:read` and `:write` are permissions of the `admin` app without an app dimension. `GET /bug-reports` filters by `app_key` only on request, so any holder reads every app's reports, including reporter emails and images. Granting them to one app's admins would expose the other apps.

What admin-pan needs (no design implied):
- The server restricts list, detail, PATCH and attachment content to the caller's apps; an out-of-scope report answers 404.
- The caller's allowed apps are readable, so the UI can build the app filter and gate the screen (for example in `GET /me/permissions`).
- A definition of "admin of an app" (a designated role per app), and whether that person needs `admin` app membership to get an `aud=admin` token.
- Audit and tests for cross-app refusal.

Open for the owner: admin-pan spec §8 Q16.
