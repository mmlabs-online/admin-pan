# Question for org-admin-api (proposed ticket): release write after a delete

Context: admin-pan PAN-048b lets super admins delete a wrong release record (`DELETE /api/v1/releases/{release_id}`, ADM-033). The API description says "A retried CI write may recreate it", and `docs/release-log.md` says "the log can be repaired later by repeating the call".

Please document in `docs/release-log.md` (and the OpenAPI description of the two PUT routes):
1. After a release is deleted, does a repeated `PUT /api/v1/apps/{key}/releases/{environment}/{version}` (or `…/deployment`) create a **new** row with a **new** `release_id`, or can it ever revive or update the deleted row?
2. Is the deploy status of a recreated record reset to `pending` (app write) or set directly by the deploy report?
3. Is there any window where a CI write and a delete of the same natural key race, and what does the client see (404, 409, 201)?

admin-pan only needs the answer for its confirmation copy and risk notes; no admin-pan change depends on it today.

Answer (fill in):
