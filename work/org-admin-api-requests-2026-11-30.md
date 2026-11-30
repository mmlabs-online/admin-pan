# Request to org-admin-api from admin-pan (2026-11-30)

Paste the prompt below into an org-admin-api session. That repo's planner decides the design; this is a proposal. Checked against org-admin-api `main` f292148: OQ3 is open in its spec and no backlog ticket names it.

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
