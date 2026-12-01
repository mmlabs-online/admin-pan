import { type components } from '@/api'
import { type User } from './schema'

// Generated from org-admin-api OpenAPI (R2); never hand-copy these shapes.
type UserWithAccess = components['schemas']['UserWithAccessRead']
type AppAccess = components['schemas']['AppAccess']

export const ACCESS_CHIP_LIMIT = 3

export type AccessChip = {
  key: string
  app: string
  appDisabled: boolean
  roleKey: string
  scope: 'app' | 'orgs'
  /** Distinct orgs holding the role; only for `scope: 'orgs'`. */
  count: number
}

export type AccessSummary =
  | { kind: 'missing' }
  | { kind: 'none' }
  | {
      kind: 'some'
      visible: AccessChip[]
      hidden: number
      truncated: boolean
    }

/** The list row carries `access` only when the API honoured `include`. */
export const hasAccess = (u: User): u is UserWithAccess =>
  Array.isArray((u as { access?: unknown }).access)

/** One chip per (role, scope kind) in API order; org rows count distinct orgs. */
export function accessChips(access: AppAccess[]): AccessChip[] {
  const chips: AccessChip[] = []
  const orgs = new Map<string, Set<string>>()
  for (const a of access) {
    for (const r of a.roles) {
      const scope = r.org_id === null ? 'app' : 'orgs'
      const key = `${a.app}|${r.role_id}|${scope}`
      let chip = chips.find((c) => c.key === key)
      if (!chip) {
        chip = {
          key,
          app: a.app,
          appDisabled: a.app_status === 'disabled',
          roleKey: r.role_key,
          scope,
          count: 0,
        }
        chips.push(chip)
        orgs.set(key, new Set())
      }
      if (r.org_id !== null) {
        const set = orgs.get(key)!
        set.add(r.org_id)
        chip.count = set.size
      }
    }
  }
  return chips
}

export function chipLabel(chip: AccessChip): string {
  const scope =
    chip.scope === 'app'
      ? 'App-wide'
      : chip.count === 1
        ? '1 org'
        : `${chip.count} orgs`
  return `${chip.roleKey} · ${scope}${chip.appDisabled ? ' · app disabled' : ''}`
}

export function summarizeAccess(
  user: User,
  limit: number = ACCESS_CHIP_LIMIT
): AccessSummary {
  if (!hasAccess(user)) return { kind: 'missing' }
  const chips = accessChips(user.access)
  if (chips.length === 0) return { kind: 'none' }
  return {
    kind: 'some',
    visible: chips.slice(0, limit),
    hidden: Math.max(0, chips.length - limit),
    truncated: user.access_truncated,
  }
}
