import { ApiError } from '@/api'
import { describe, expect, it } from 'vitest'
import {
  appFormError,
  appStatusError,
  credentialIssueError,
  credentialRevokeError,
  isUnknownOutcome,
  joinRequestDecisionError,
  permissionAdminError,
  permissionFormError,
} from './errors'

const err = (status: number, code: string, details: unknown = null) =>
  new ApiError({
    kind: 'http',
    status,
    code,
    message: 'server text',
    details,
  })
const reason = (r: string) => [{ field: 'x', reason: r }]
const create = { mode: 'create' } as const
const edit = (appKey = 'stoktok') => ({ mode: 'edit', appKey }) as const

describe('appFormError', () => {
  it('409 conflict, details null, create -> key; 409 origin_taken -> origins; 409 conflict on edit of admin -> admin rule alert; other edit 409 -> changed-meanwhile alert', () => {
    expect(appFormError(err(409, 'conflict'), create)).toEqual({
      fields: { key: 'An app with this key already exists.' },
      alert: null,
    })
    const taken = appFormError(
      err(409, 'conflict', [{ field: 'origins', reason: 'origin_taken' }]),
      create
    )
    expect(Object.keys(taken.fields)).toEqual(['origins'])
    expect(appFormError(err(409, 'conflict'), edit('admin')).alert).toEqual({
      kind: 'message',
      text: 'The admin app must stay active, closed, with org mode None and no default role.',
    })
    expect(appFormError(err(409, 'conflict'), edit()).alert).toMatchObject({
      text: expect.stringContaining('changed by someone else'),
    })
  })

  it('422 unprocessable apex_not_allowed / too_many_origins / loopback_not_allowed -> origins; unknown reason -> alert', () => {
    for (const r of [
      'apex_not_allowed',
      'too_many_origins',
      'loopback_not_allowed',
    ])
      expect(
        Object.keys(
          appFormError(err(422, 'unprocessable', reason(r)), edit('admin'))
            .fields
        )
      ).toEqual(['origins'])
    expect(
      appFormError(err(422, 'unprocessable', reason('nope')), edit())
    ).toEqual({
      fields: {},
      alert: { kind: 'message', text: 'The API rejected these values.' },
    })
  })

  it('422 validation_error maps body.key/name/join_policy/org_mode/origins(.n); unmapped -> alert', () => {
    const mapped = appFormError(
      err(422, 'validation_error', [
        { type: 't', loc: ['body', 'key'], msg: 'bad key' },
        { type: 't', loc: ['body', 'name'], msg: 'bad name' },
        { type: 't', loc: ['body', 'join_policy'], msg: 'bad jp' },
        { type: 't', loc: ['body', 'org_mode'], msg: 'bad om' },
        { type: 't', loc: ['body', 'origins', 2], msg: 'bad origin' },
      ]),
      create
    )
    expect(mapped.fields).toEqual({
      key: 'bad key',
      name: 'bad name',
      join_policy: 'bad jp',
      org_mode: 'bad om',
      origins: 'bad origin',
    })
    expect(mapped.alert).toBeNull()
    expect(
      appFormError(
        err(422, 'validation_error', [{ loc: ['query', 'x'], msg: 'm' }]),
        create
      ).alert
    ).toMatchObject({ kind: 'message' })
  })

  it('403 permission_denied and admin_wildcard_required -> forbidden alert; 404 -> "This app no longer exists."; other ApiError -> message <= 200; non-ApiError -> generic', () => {
    for (const code of ['permission_denied', 'admin_wildcard_required'])
      expect(appFormError(err(403, code), edit()).alert?.kind).toBe('forbidden')
    expect(appFormError(err(404, 'not_found'), edit()).alert).toEqual({
      kind: 'message',
      text: 'This app no longer exists.',
    })
    const long = new ApiError({
      kind: 'http',
      status: 500,
      code: 'x',
      message: 'm'.repeat(300),
    })
    const alert = appFormError(long, edit()).alert
    expect(alert?.kind === 'message' && alert.text).toHaveLength(200)
    expect(appFormError(new Error('boom'), edit()).alert).toEqual({
      kind: 'message',
      text: 'Something went wrong.',
    })
  })
})

const refuse = (
  status: 409 | 422,
  field: string,
  why: string,
  ctx: Parameters<typeof appFormError>[1] = edit()
) =>
  appFormError(
    err(status, status === 409 ? 'conflict' : 'unprocessable', [
      { field, reason: why },
    ]),
    ctx
  )
const only = (r: ReturnType<typeof appFormError>) => {
  expect(r.alert).toBeNull()
  return Object.entries(r.fields)
}

describe('appFormError role refusals', () => {
  // [field, reason, expected field when sent has the field, copy]
  const rows: [string, string, string, string][] = [
    ['default_role_id', 'unknown_role', 'default_role_id', 'no longer exists'],
    [
      'org_owner_role_id',
      'unknown_role',
      'org_owner_role_id',
      'no longer exists',
    ],
    [
      'super_admin_role_id',
      'unknown_role',
      'super_admin_role_id',
      'no longer exists',
    ],
    [
      'default_role_id',
      'role_has_admin_permissions',
      'default_role_id',
      "can't be the default role",
    ],
    [
      'default_role_id',
      'role_has_org_permissions',
      'default_role_id',
      'org-scoped permissions',
    ],
    [
      'default_role_id',
      'same_as_super_admin_role',
      'default_role_id',
      "can't also be the default role",
    ],
    [
      'org_owner_role_id',
      'role_has_admin_permissions',
      'org_owner_role_id',
      "can't be the org owner role",
    ],
    [
      'org_owner_role_id',
      'org_mode_required',
      'org_owner_role_id',
      'needs org mode Required',
    ],
    [
      'org_owner_role_id',
      'same_as_default_role',
      'org_owner_role_id',
      "can't also be the org owner role",
    ],
    [
      'org_owner_role_id',
      'same_as_super_admin_role',
      'org_owner_role_id',
      "can't also be the org owner role",
    ],
    [
      'super_admin_role_id',
      'admin_app_not_allowed',
      'super_admin_role_id',
      "admin app can't have",
    ],
    [
      'super_admin_role_id',
      'org_mode_required',
      'super_admin_role_id',
      'needs org mode Required',
    ],
    [
      'super_admin_role_id',
      'system_role',
      'super_admin_role_id',
      'System roles',
    ],
    [
      'super_admin_role_id',
      'same_as_default_role',
      'super_admin_role_id',
      "can't also be the super-admin role",
    ],
    [
      'super_admin_role_id',
      'same_as_org_owner_role',
      'super_admin_role_id',
      "can't also be the super-admin role",
    ],
    [
      'super_admin_role_id',
      'role_has_org_permissions',
      'super_admin_role_id',
      'app-level permissions only',
    ],
    [
      'super_admin_role_id',
      'wildcard_not_allowed',
      'super_admin_role_id',
      'holds stoktok:*',
    ],
  ]
  it.each(rows)('422 %s/%s -> fixed copy on %s', (field, why, target, copy) => {
    const [[f, text]] = only(
      refuse(422, field, why, { ...edit(), sent: [field] })
    )
    expect(f).toBe(target)
    expect(text).toContain(copy)
    expect(text).not.toContain('server text')
  })

  it('shared reasons are routed by the fields that were sent', () => {
    const route = (field: string, why: string, sent: string[]) =>
      only(refuse(422, field, why, { ...edit(), sent }))[0][0]
    expect(
      route('default_role_id', 'role_has_org_permissions', ['org_mode'])
    ).toBe('org_mode')
    expect(
      route('default_role_id', 'role_has_org_permissions', ['default_role_id'])
    ).toBe('default_role_id')
    expect(route('org_owner_role_id', 'org_mode_required', ['org_mode'])).toBe(
      'org_mode'
    )
    expect(
      route('org_owner_role_id', 'org_mode_required', ['org_owner_role_id'])
    ).toBe('org_owner_role_id')
    expect(route('org_owner_role_id', 'org_mode_required', ['name'])).toBe(
      'org_owner_role_id'
    )
    expect(
      route('org_owner_role_id', 'same_as_default_role', ['default_role_id'])
    ).toBe('default_role_id')
    expect(
      route('org_owner_role_id', 'same_as_default_role', ['org_owner_role_id'])
    ).toBe('org_owner_role_id')
    expect(route('org_owner_role_id', 'same_as_default_role', [])).toBe(
      'org_owner_role_id'
    )
  })

  it('409 reasons map by field; unmapped reason -> refused alert; reason-less keeps the old alerts', () => {
    expect(
      only(refuse(409, 'super_admin_role_id', 'role_has_assignments'))[0][0]
    ).toBe('super_admin_role_id')
    expect(
      only(refuse(409, 'org_mode', 'super_admin_role_designated'))[0][0]
    ).toBe('org_mode')
    expect(only(refuse(409, 'org_mode', 'org_mode_in_use'))[0][0]).toBe(
      'org_mode'
    )
    expect(refuse(409, 'origins', 'origin_taken').fields).toHaveProperty(
      'origins'
    )
    const other = refuse(409, 'x', 'something_new')
    expect(other.alert).toEqual({
      kind: 'message',
      text: 'The API refused this change.',
    })
    expect(JSON.stringify(other.alert)).not.toContain('someone else')
  })

  it('edit 403 says nothing was saved; create 403 is unchanged', () => {
    for (const code of ['admin_wildcard_required', 'permission_denied']) {
      const alert = appFormError(err(403, code), edit()).alert
      expect(alert?.kind).toBe('forbidden')
      if (alert?.kind === 'forbidden')
        expect(alert.copy.description.endsWith('Nothing was saved.')).toBe(true)
    }
    const created = appFormError(err(403, 'permission_denied'), create).alert
    if (created?.kind === 'forbidden')
      expect(created.copy.description).not.toContain('Nothing was saved.')
  })

  it('validation_error on body.org_owner_role_id -> that field', () => {
    expect(
      appFormError(
        err(422, 'validation_error', [
          { loc: ['body', 'org_owner_role_id'], msg: 'bad id' },
        ]),
        edit()
      ).fields
    ).toEqual({ org_owner_role_id: 'bad id' })
  })
})

describe('appStatusError', () => {
  it("409 on 'admin' -> 'The admin app must stay active.'; other 409; 403; 404; other", () => {
    expect(appStatusError(err(409, 'conflict'), 'admin')).toEqual({
      kind: 'message',
      text: 'The admin app must stay active.',
    })
    expect(appStatusError(err(409, 'conflict'), 'stoktok')).toMatchObject({
      text: expect.stringContaining('changed by someone else'),
    })
    expect(appStatusError(err(403, 'permission_denied'), 'x').kind).toBe(
      'forbidden'
    )
    expect(appStatusError(err(404, 'not_found'), 'x')).toMatchObject({
      text: 'This app no longer exists.',
    })
    expect(appStatusError(err(500, 'x'), 'x')).toMatchObject({
      text: 'server text',
    })
  })
})

describe('permissionFormError', () => {
  it('409 -> action field; 422 validation body.key -> action, body.description -> description; 422 unprocessable reasons -> alert; 403; 404', () => {
    expect(permissionFormError(err(409, 'conflict')).fields.action).toBe(
      'A permission with this key already exists.'
    )
    expect(
      permissionFormError(
        err(422, 'validation_error', [
          { loc: ['body', 'key'], msg: 'bad key' },
          { loc: ['body', 'description'], msg: 'too long' },
        ])
      ).fields
    ).toEqual({ action: 'bad key', description: 'too long' })
    for (const [r, text] of [
      ['prefix_mismatch', 'The key must start with the app key.'],
      [
        'admin_app_permission_must_be_admin',
        'This permission must be admin only.',
      ],
      ['wildcard_must_be_admin', 'This permission must be admin only.'],
      ['reserved_scope', 'This key has a fixed scope.'],
      ['other', 'The API rejected these values.'],
    ])
      expect(
        permissionFormError(err(422, 'unprocessable', reason(r))).alert
      ).toEqual({ kind: 'message', text })
    expect(
      permissionFormError(err(403, 'admin_wildcard_required')).alert?.kind
    ).toBe('forbidden')
    expect(permissionFormError(err(404, 'not_found')).alert).toMatchObject({
      text: 'This app no longer exists.',
    })
  })
})

describe('permissionAdminError', () => {
  it("409 role_has_assignments -> revoke-first text; 409 conflict -> 'default or org owner role holds it' text; 422 -> 'always admin only'; 403; 404", () => {
    expect(
      permissionAdminError(
        err(409, 'role_has_assignments', [
          { field: 'is_admin', reason: 'role_has_assignments' },
        ])
      )
    ).toMatchObject({ text: expect.stringContaining('Revoke them first') })
    expect(permissionAdminError(err(409, 'conflict'))).toMatchObject({
      text: expect.stringContaining('default role or org owner role'),
    })
    for (const r of [
      'wildcard_must_be_admin',
      'admin_app_permission_must_be_admin',
    ])
      expect(
        permissionAdminError(err(422, 'unprocessable', reason(r)))
      ).toEqual({
        kind: 'message',
        text: 'This permission is always admin only.',
      })
    expect(permissionAdminError(err(403, 'permission_denied')).kind).toBe(
      'forbidden'
    )
    expect(permissionAdminError(err(404, 'not_found'))).toEqual({
      kind: 'message',
      text: 'This permission no longer exists.',
    })
  })
})

const apiErr = (kind: ApiError['kind'], status: number, code = 'x') =>
  new ApiError({ kind, status, code, message: 'server text' })

describe('isUnknownOutcome', () => {
  it('true for kinds network, timeout, aborted, invalid_response and http >= 500; false for 4xx, auth, config', () => {
    for (const kind of [
      'network',
      'timeout',
      'aborted',
      'invalid_response',
    ] as const)
      expect(isUnknownOutcome(apiErr(kind, 0))).toBe(true)
    expect(isUnknownOutcome(apiErr('http', 500))).toBe(true)
    expect(isUnknownOutcome(apiErr('http', 502))).toBe(true)
    expect(isUnknownOutcome(apiErr('http', 409))).toBe(false)
    expect(isUnknownOutcome(apiErr('http', 403))).toBe(false)
    expect(isUnknownOutcome(apiErr('auth', 401))).toBe(false)
    expect(isUnknownOutcome(apiErr('config', 0))).toBe(false)
    expect(isUnknownOutcome(new Error('x'))).toBe(false)
  })
})

describe('credentialIssueError', () => {
  it('409 admin_app / app_disabled / scope_not_available / credential_limit (names the chosen scope) / other 409 / 422 / 404 / 403 -> forbidden / unknown outcome text / other -> fallback', () => {
    const text = (e: unknown) => {
      const a = credentialIssueError(e, 'org-members:read')
      return a.kind === 'message' ? a.text : a.kind
    }
    expect(text(err(409, 'conflict', reason('admin_app')))).toBe(
      'The admin app can only have releases and mail:send credentials.'
    )
    expect(
      text(err(409, 'conflict', reason('scope_not_allowed_for_app')))
    ).toBe(
      'Only the mail-service app can have credentials:introspect credentials.'
    )
    expect(text(err(409, 'conflict', reason('app_disabled')))).toContain(
      'disabled'
    )
    expect(text(err(409, 'conflict', reason('scope_not_available')))).toBe(
      "This scope can't be issued yet."
    )
    expect(text(err(409, 'conflict', reason('credential_limit')))).toContain(
      '2 active org-members:read credentials'
    )
    expect(text(err(409, 'conflict'))).toContain('refused')
    expect(text(err(404, 'not_found'))).toBe('This app no longer exists.')
    expect(text(err(403, 'permission_denied'))).toBe('forbidden')
    const wildcard = credentialIssueError(
      err(403, 'admin_wildcard_required'),
      'manifest'
    )
    expect(wildcard).toMatchObject({
      kind: 'forbidden',
      copy: { title: 'Only super admins can do this' },
    })
    for (const e of [
      apiErr('network', 0),
      apiErr('timeout', 0),
      apiErr('http', 502),
      apiErr('invalid_response', 0),
    ])
      expect(text(e)).toContain("couldn't confirm whether")
    expect(text(err(422, 'validation_error'))).toBe(
      'The API rejected this scope.'
    )
    expect(text(new Error('x'))).toBe('Something went wrong.')
  })
})

describe('credentialRevokeError', () => {
  it("404 -> 'This credential no longer exists.'; 403 -> forbidden; unknown outcome -> 'revoking again is safe'; other -> fallback", () => {
    expect(credentialRevokeError(err(404, 'not_found'))).toEqual({
      kind: 'message',
      text: 'This credential no longer exists.',
    })
    expect(credentialRevokeError(err(403, 'permission_denied')).kind).toBe(
      'forbidden'
    )
    expect(credentialRevokeError(apiErr('network', 0))).toMatchObject({
      text: expect.stringContaining('revoking again is safe'),
    })
    expect(credentialRevokeError(err(422, 'validation_error'))).toEqual({
      kind: 'message',
      text: 'server text',
    })
  })
})

describe('joinRequestDecisionError', () => {
  const reasons = (reason: string) =>
    err(409, 'conflict', [{ field: 'request_id', reason }])
  const text = (e: unknown) => {
    const a = joinRequestDecisionError(e)
    return a.kind === 'message' ? a.text : a.kind
  }
  it('maps every 409 reason to fixed copy; unknown reasons get the generic line, never the server text', () => {
    const expected: Record<string, string> = {
      not_pending: 'Someone already decided',
      app_disabled: 'This app is disabled',
      join_policy_changed: 'no longer requires approval',
      user_disabled: 'account is disabled',
      email_unverified: "hasn't verified their email",
      default_role_unusable: 'default role is missing',
      brand_new: 'The API refused this decision.',
    }
    for (const [reason, copy] of Object.entries(expected)) {
      expect(text(reasons(reason))).toContain(copy)
      expect(text(reasons(reason))).not.toContain('server text')
    }
    expect(text(err(409, 'conflict'))).toContain('The API refused')
  })
  it('404, 403, unknown outcome and the fallback', () => {
    expect(text(err(404, 'not_found'))).toBe(
      'This join request no longer exists.'
    )
    expect(text(err(403, 'permission_denied'))).toBe('forbidden')
    for (const e of [apiErr('network', 0), apiErr('http', 502)])
      expect(text(e)).toContain("couldn't confirm the decision")
    expect(text(err(422, 'validation_error'))).toBe(
      'The API refused this decision. Refresh the list and try again.'
    )
  })
})

describe('appFormError admin_url', () => {
  it.each([
    'admin_url_invalid',
    'admin_url_too_long',
    'admin_url_host_not_in_origins',
    'admin_url_loopback_not_allowed',
    'admin_app_not_allowed',
  ])('422 %s shows plain words on admin_url, no alert, no server text', (r) => {
    const result = refuse(422, 'admin_url', r)
    expect(result.alert).toBeNull()
    const entries = only(result)
    expect(entries).toHaveLength(1)
    expect(entries[0][0]).toBe('admin_url')
    expect(entries[0][1]).not.toContain('server text')
    expect(entries[0][1].length).toBeGreaterThan(10)
  })

  it('409 admin_url_origin_in_use maps to origins; origin_taken keeps its own copy', () => {
    const inUse = only(refuse(409, 'origins', 'admin_url_origin_in_use'))
    expect(inUse[0][0]).toBe('origins')
    expect(inUse[0][1]).toContain('admin panel URL')
    const taken = only(refuse(409, 'origins', 'origin_taken'))
    expect(taken[0][1]).toContain('already registered')
  })

  it('403 on edit is a forbidden alert', () => {
    expect(
      appFormError(err(403, 'permission_denied'), edit()).alert?.kind
    ).toBe('forbidden')
  })
})
