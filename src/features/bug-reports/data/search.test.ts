import { describe, expect, it } from 'vitest'
import { bugReportsSearchSchema } from './search'

const ID = '0b9c6a2e-3f5d-4c1a-9a7e-1d2f3a4b5c01'

describe('bugReportsSearchSchema', () => {
  it('keeps valid page, pageSize, app, status, from, to, release, report', () => {
    const input = {
      page: 2,
      pageSize: 50,
      app: 'admin',
      status: 'done',
      from: '2026-11-01',
      to: '2026-11-30',
      release: ID,
      report: ID,
    }
    expect(bugReportsSearchSchema.parse(input)).toEqual(input)
  })

  it('crafted search is cleaned: invalid values dropped, unknown keys (email) not kept', () => {
    const out = bugReportsSearchSchema.parse({
      app: '<script>',
      status: 'closed',
      release: 'x',
      report: 'x',
      from: '2026-13-40x',
      pageSize: 10000,
      email: 'a@example.com',
    })
    expect(out.app).toBeUndefined()
    expect(out.status).toBeUndefined()
    expect(out.release).toBeUndefined()
    expect(out.report).toBeUndefined()
    expect(out.from).toBeUndefined()
    expect(out.pageSize).toBe(20)
    expect(JSON.stringify(out)).not.toContain('@')
  })
})
