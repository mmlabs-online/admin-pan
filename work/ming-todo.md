# Ming's to-do (things only Ming can do)

Agents read this before `/run`. A ticket waits on an item only if it lists the item in `Needs Ming`.
Tick (`- [x]`) and date items when done. `/run` adds plan-approval and escalation items here.
Never write a secret value here: name the secret and where Ming puts it.

## Always
- Review and merge the PRs that `/run` opens (`/status` lists them). Agents never merge.

## Open
- [ ] M-1 (for PAN-050, 2026-12-06): in org-admin-api, confirm admin-pan's own app key (not `admin`), issue an app credential with scope `releases` for it, and store it as the secret `MMLABS_RELEASE_CREDENTIAL` in admin-pan's GitHub Environment `release`. Write the app key (not the secret) in PAN-050's notes.
- [ ] M-2 (2026-12-06): send org-admin-api the question in `work/tickets/PAN-048b/org-admin-api-question.md` (what a retried CI write does after a release is deleted) and record the answer there.
