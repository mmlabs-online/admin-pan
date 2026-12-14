# Requests to org-admin-api from admin-pan (2026-12-14)

Paste the prompt below into an org-admin-api session. That repo's planner decides the design; this is a proposal. Source: admin-pan spec §5.4.1, owner answers Q17–Q21 (2026-12-14).

```
/idea "Apps: optional admin_url (link to the app's own admin UI) on AppCreate / AppUpdate / AppRead"
```

Context:
- admin-pan's Apps page gets an "Open admin panel" link per app that opens the app's own admin UI in a new tab. admin-pan must not invent the URL (R1), so the API has to store it.

What admin-pan needs from the contract (no design implied):
- `admin_url: string | null` on `AppRead` (`GET /apps`, `GET /apps/{key}`); optional on `AppCreate`; optional on `AppUpdate`, where `null` clears it.
- Validation (owner, Q17 = b): https only, and the URL's host must be the host of one of the app's own `origins`; `http://localhost` / `127.0.0.1` accepted only outside production; max length 2048. Invalid value → 422 error envelope with a field-level `details` entry and a stable code.
- Open for that repo: what happens to a stored `admin_url` whose host is later removed from `origins` (reject the origins change, clear the field, or keep it).
- Permissions unchanged: read with `admin:apps:read`, set with `admin:apps:create` / `admin:apps:update`.
- Audit entry with before/after `admin_url` on change (as the existing app update audit).
- No reachability check at write time (Q20).
- Field present in `/openapi.json` so admin-pan regenerates its types.
