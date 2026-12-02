import { QueryClient } from '@tanstack/react-query'
import { fakeApi, json } from '@/test-utils/api'
import { describe, expect, it } from 'vitest'
import { clearOnAuthChange } from '@/lib/query-client'
import { toAuditRange } from '@/features/audit-log/lib/format'
import {
  BUG_REPORTS_GC_TIME_MS,
  bugReportQueryOptions,
  bugReportsKeys,
  bugReportsQueryOptions,
  toBugReportsListParams,
} from './queries'

const ID = '0b9c6a2e-3f5d-4c1a-9a7e-1d2f3a4b5c01'

describe('toBugReportsListParams', () => {
  it('maps page/pageSize/app/status/from/to/release to limit/offset/app_key/status/from/to/release_id', () => {
    expect(
      toBugReportsListParams({
        page: 2,
        pageSize: 20,
        app: 'admin',
        status: 'open',
        release: ID,
        from: '2026-11-03',
        to: '2026-11-05',
      })
    ).toEqual({
      limit: 20,
      offset: 20,
      app_key: 'admin',
      status: 'open',
      release_id: ID,
      ...toAuditRange('2026-11-03', '2026-11-05'),
    })
  })

  it('drops invalid values and never sends reporter_id, app_version or release_match', () => {
    const p = toBugReportsListParams({
      app: 'Bad Key',
      release: 'nope',
      report: ID,
    } as never)
    expect(p).toEqual({ limit: 20, offset: 0 })
    expect(Object.keys(p)).not.toContain('reporter_id')
  })
})

describe('bug reports queries', () => {
  it('list sends only the set params; the key has no email', async () => {
    const { client, seen } = fakeApi(() =>
      json({ items: [], total: 0, limit: 20, offset: 0 })
    )
    const params = toBugReportsListParams({ status: 'done' })
    const options = bugReportsQueryOptions(params, client)
    await new QueryClient().fetchQuery(options)
    const url = new URL(seen[0].url)
    expect(url.pathname).toBe('/api/v1/bug-reports')
    expect(url.search).toBe('?limit=20&offset=0&status=done')
    expect(options.queryKey).toEqual([
      'bug-reports',
      'list',
      { limit: 20, offset: 0, status: 'done' },
    ])
    expect(JSON.stringify(options.queryKey)).not.toContain('@')
  })

  it('detail sends GET /api/v1/bug-reports/{id}; key and staleTime', async () => {
    const { client, seen } = fakeApi(() => json({ id: ID }))
    const options = bugReportQueryOptions(ID, client)
    await new QueryClient().fetchQuery(options)
    expect(new URL(seen[0].url).pathname).toBe(`/api/v1/bug-reports/${ID}`)
    expect(options.queryKey).toEqual(['bug-reports', 'detail', ID])
    expect(options.staleTime).toBe(0)
  })

  it('gcTime is short and clearOnAuthChange removes bug-reports keys', async () => {
    const { client } = fakeApi(() => json({ id: ID }))
    expect(bugReportQueryOptions(ID, client).gcTime).toBe(
      BUG_REPORTS_GC_TIME_MS
    )
    expect(bugReportsQueryOptions({}, client).gcTime).toBe(
      BUG_REPORTS_GC_TIME_MS
    )
    expect(BUG_REPORTS_GC_TIME_MS).toBeLessThanOrEqual(5000)
    const qc = new QueryClient()
    await qc.fetchQuery(bugReportQueryOptions(ID, client))
    expect(qc.getQueryData(bugReportsKeys.detail(ID))).toBeDefined()
    let fire = () => {}
    clearOnAuthChange(qc, (l) => {
      fire = l
      return () => {}
    })
    fire()
    expect(qc.getQueryData(bugReportsKeys.detail(ID))).toBeUndefined()
  })
})
