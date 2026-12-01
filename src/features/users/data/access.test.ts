import { describe, expect, it } from 'vitest'
import {
  accessChips,
  chipLabel,
  summarizeAccess,
  type AccessChip,
} from './access'
import { type User } from './schema'

const role = (role_key: string, org_id: string | null, n = 0) => ({
  assignment_id: `a-${role_key}-${org_id}-${n}`,
  role_id: `r-${role_key}`,
  role_key,
  org_id,
  expires_at: null,
})
const app = (
  key: string,
  roles: ReturnType<typeof role>[],
  app_status: 'active' | 'disabled' = 'active'
) => ({ app: key, app_status, roles })

const USER: User = {
  id: 'u1',
  email: 'a@b.c',
  display_name: null,
  status: 'active',
  email_verified_at: null,
  created_at: '2026-01-01T00:00:00Z',
  updated_at: '2026-01-01T00:00:00Z',
}

describe('accessChips', () => {
  it('app-wide -> one App-wide chip; 3 orgs -> one "3 orgs" chip; 1 org; both scopes -> two chips; API order kept', () => {
    const chips = accessChips([
      app('admin', [role('admin:viewer', null)]),
      app('calechip', [
        role('calechip:member', null),
        role('calechip:member', 'o1'),
        role('calechip:member', 'o2'),
        role('calechip:owner', 'o1'),
      ]),
      app('stoktok', [
        role('stoktok:x', 'o1'),
        role('stoktok:x', 'o2'),
        role('stoktok:x', 'o3'),
      ]),
    ])
    expect(chips.map(chipLabel)).toEqual([
      'admin:viewer · App-wide',
      'calechip:member · App-wide',
      'calechip:member · 2 orgs',
      'calechip:owner · 1 org',
      'stoktok:x · 3 orgs',
    ])
  })
})

describe('chipLabel', () => {
  it('disabled app adds "· app disabled"', () => {
    const [chip] = accessChips([app('x', [role('x:member', null)], 'disabled')])
    expect(chipLabel(chip)).toBe('x:member · App-wide · app disabled')
    const c: AccessChip = { ...chip, appDisabled: false }
    expect(chipLabel(c)).toBe('x:member · App-wide')
  })
})

describe('summarizeAccess', () => {
  it('missing access -> missing; [] -> none', () => {
    expect(summarizeAccess(USER)).toEqual({ kind: 'missing' })
    expect(
      summarizeAccess({ ...USER, access: [], access_truncated: false } as User)
    ).toEqual({ kind: 'none' })
  })

  it('<=3 chips -> none hidden; 5 chips -> 3 visible, 2 hidden; truncated flag kept', () => {
    const mk = (n: number, truncated: boolean) =>
      ({
        ...USER,
        access: [
          app(
            'x',
            Array.from({ length: n }, (_, i) => role(`x:r${i}`, null))
          ),
        ],
        access_truncated: truncated,
      }) as User
    expect(summarizeAccess(mk(3, false))).toMatchObject({
      kind: 'some',
      hidden: 0,
      truncated: false,
    })
    const s = summarizeAccess(mk(5, true))
    expect(s).toMatchObject({ kind: 'some', hidden: 2, truncated: true })
    if (s.kind === 'some') expect(s.visible).toHaveLength(3)
  })
})
