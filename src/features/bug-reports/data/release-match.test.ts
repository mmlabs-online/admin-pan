import { describe, expect, it } from 'vitest'
import { describeRelease } from './release-match'

const rel = { version: '1.4.0', environment: 'production' as const }

describe('describeRelease', () => {
  it('reported + release → version and environment, not a guess', () => {
    const v = describeRelease('reported', rel)
    expect(v.kind).toBe('reported')
    expect(v.label).toBe('1.4.0 (production)')
    expect(v.explanation).not.toMatch(/Inferred/)
  })

  it('inferred + release → version and an explanation that says inferred', () => {
    const v = describeRelease('inferred', rel)
    expect(v.kind).toBe('inferred')
    expect(v.label).toBe('1.4.0 (production)')
    expect(v.explanation).toMatch(/^Inferred/)
  })

  it('none → "No release"', () => {
    const v = describeRelease('none', null)
    expect(v.kind).toBe('none')
    expect(v.label).toBe('No release')
  })

  it('reported/inferred + null → "Linked release deleted", different from none', () => {
    const r = describeRelease('reported', null)
    const i = describeRelease('inferred', null)
    expect(r.kind).toBe('deleted')
    expect(r.label).toBe('Linked release deleted')
    expect(r.explanation).not.toMatch(/guess/)
    expect(i.kind).toBe('deleted')
    expect(i.explanation).toMatch(/was a guess/)
    expect(r.label).not.toBe(describeRelease('none', null).label)
  })

  it('unknown value → neutral "Unknown link", no throw', () => {
    expect(describeRelease('mystery', rel).kind).toBe('unknown')
    expect(describeRelease('mystery', null).label).toBe('Unknown link')
  })

  it('strips control characters from version and environment', () => {
    expect(
      describeRelease('reported', {
        version: '1\u202E.0',
        environment: 'production',
      }).version
    ).toBe('1.0')
  })
})
