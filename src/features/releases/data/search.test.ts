import { describe, expect, it } from 'vitest'
import { releasesSearchSchema } from './search'

const ID = '0b9c6a2e-3f5d-4c1a-9a7e-1d2f3a4b5c01'

describe('releasesSearchSchema', () => {
  it('keeps valid keys', () => {
    const input = {
      page: 2,
      pageSize: 50,
      app: 'admin',
      environment: 'staging',
      status: 'failed',
      from: '2026-11-01',
      to: '2026-11-30',
      sort: 'deployed_at',
      release: ID,
    }
    expect(releasesSearchSchema.parse(input)).toEqual(input)
  })

  it('bad app key, environment, status, sort, day and release id fall back to undefined; pageSize is capped', () => {
    const out = releasesSearchSchema.parse({
      app: '<script>',
      environment: 'dev',
      status: 'closed',
      sort: 'version',
      release: 'x',
      from: '2026-13-40x',
      to: 'tomorrow',
      pageSize: 10000,
    })
    expect(out.app).toBeUndefined()
    expect(out.environment).toBeUndefined()
    expect(out.status).toBeUndefined()
    expect(out.sort).toBeUndefined()
    expect(out.release).toBeUndefined()
    expect(out.from).toBeUndefined()
    expect(out.to).toBeUndefined()
    expect(out.pageSize).toBe(20)
  })
})
