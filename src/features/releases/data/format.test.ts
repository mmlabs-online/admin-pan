import { describe, expect, it } from 'vitest'
import {
  createdViaLabel,
  environmentLabel,
  migrationsLabel,
  releaseStatusLabel,
  riskLabel,
  shortSha,
} from './format'

describe('release labels', () => {
  it('migrationsLabel true/false/null → Yes/No/Unknown', () => {
    expect(migrationsLabel(true)).toBe('Yes')
    expect(migrationsLabel(false)).toBe('No')
    expect(migrationsLabel(null)).toBe('Unknown')
  })

  it('shortSha null → null and 40-char → 12', () => {
    expect(shortSha(null)).toBeNull()
    expect(shortSha('a'.repeat(40))).toBe('a'.repeat(12))
  })

  it('status, environment, created_via and risk labels', () => {
    expect(releaseStatusLabel('deployed')).toBe('Deployed')
    expect(environmentLabel('staging')).toBe('Staging')
    expect(createdViaLabel('app')).toBe('App release report')
    expect(createdViaLabel('deployer')).toBe('Deployment report')
    expect(riskLabel('high')).toBe('High risk')
  })

  it('unknown enum values pass through as plain text', () => {
    expect(releaseStatusLabel('rolled‮back')).toBe('rolledback')
    expect(environmentLabel('qa')).toBe('qa')
  })
})
