import { type ReactNode } from 'react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { ApiError } from '@/api'
import { apiError, fakeApi, json } from '@/test-utils/api'
import { describe, expect, it, vi } from 'vitest'
import { renderHook } from 'vitest-browser-react'
import { clearOnAuthChange } from '@/lib/query-client'
import { toAuditRange } from '@/features/audit-log/lib/format'
import {
  BUG_REPORTS_GC_TIME_MS,
  bugReportQueryOptions,
  bugReportsKeys,
  bugReportsQueryOptions,
  toBugReportsListParams,
  useUpdateBugReportMutation,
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
    const { client, seen } = fakeApi(() =>
      json({ id: ID }, 200, { ETag: '"1733"' })
    )
    const options = bugReportQueryOptions(ID, client)
    const data = await new QueryClient().fetchQuery(options)
    expect(data).toEqual({ report: { id: ID }, etag: '"1733"' })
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

describe('useUpdateBugReportMutation', () => {
  const setup = async (
    handler: Parameters<typeof fakeApi>[0],
    { seed = true }: { seed?: boolean } = {}
  ) => {
    const api = fakeApi(handler)
    const qc = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    })
    if (seed)
      qc.setQueryData(bugReportsKeys.detail(ID), {
        report: { id: ID },
        etag: '"1"',
      })
    const hook = await renderHook(
      () => useUpdateBugReportMutation(ID, api.client),
      {
        wrapper: ({ children }: { children: ReactNode }) => (
          <QueryClientProvider client={qc}>{children}</QueryClientProvider>
        ),
      }
    )
    return { ...api, qc, hook }
  }
  const patches = (seen: Request[]) => seen.filter((r) => r.method === 'PATCH')

  it.each([
    [{ status: 'done' }],
    [{ status: 'open' }],
    [{ resolution_note: 'x' }],
    [{ resolution_note: null }],
  ] as const)('sends exactly one If-Match and body %j', async (body) => {
    const { hook, seen } = await setup((req) =>
      req.method === 'PATCH'
        ? json({ id: ID }, 200, { ETag: '"1734"' })
        : json({ id: ID }, 200, { ETag: '"1734"' })
    )
    await hook.result.current.mutateAsync({ etag: '"1733"', body })
    const [req] = patches(seen)
    expect(req.url).toContain(`/api/v1/bug-reports/${ID}`)
    expect(req.headers.get('if-match')).toBe('"1733"')
    expect(await req.clone().json()).toEqual(body)
  })

  it.each([null, '*', 'W/"1"'])(
    'etag %j rejects with precondition_missing and sends nothing',
    async (etag) => {
      const { hook, seen } = await setup(() => json({ id: ID }))
      await expect(
        hook.result.current.mutateAsync({ etag, body: { status: 'done' } })
      ).rejects.toMatchObject({ code: 'precondition_missing' })
      expect(seen).toHaveLength(0)
    }
  )

  it('success writes the response and its new ETag, then refetches', async () => {
    const { hook, qc } = await setup(() =>
      json({ id: ID, status: 'done' }, 200, { ETag: '"2"' })
    )
    const spy = vi.spyOn(qc, 'invalidateQueries')
    await hook.result.current.mutateAsync({
      etag: '"1"',
      body: { status: 'done' },
    })
    expect(spy).toHaveBeenCalledWith({ queryKey: bugReportsKeys.all })
    expect(qc.getQueryData(bugReportsKeys.detail(ID))).toEqual({
      report: { id: ID, status: 'done' },
      etag: '"2"',
    })
  })

  it('a PATCH response without an ETag stores etag null, never the request one', async () => {
    const { hook, qc } = await setup(() => json({ id: ID }))
    await hook.result.current.mutateAsync({
      etag: '"1"',
      body: { status: 'done' },
    })
    expect(
      (qc.getQueryData(bugReportsKeys.detail(ID)) as { etag: unknown }).etag
    ).toBeNull()
  })

  it('does not recreate the detail key when the cache was cleared mid-flight', async () => {
    let release = () => {}
    const gate = new Promise<void>((r) => (release = r))
    const { hook, qc } = await setup(async () => {
      await gate
      return json({ id: ID }, 200, { ETag: '"2"' })
    })
    const p = hook.result.current.mutateAsync({
      etag: '"1"',
      body: { status: 'done' },
    })
    qc.clear()
    release()
    await p
    expect(qc.getQueryData(bugReportsKeys.detail(ID))).toBeUndefined()
  })

  it('412 does not invalidate; 404 and network errors do', async () => {
    const run = async (res: () => Response) => {
      const { hook, qc } = await setup(() => res())
      const spy = vi.spyOn(qc, 'invalidateQueries')
      await expect(
        hook.result.current.mutateAsync({
          etag: '"1"',
          body: { status: 'done' },
        })
      ).rejects.toBeInstanceOf(ApiError)
      return spy.mock.calls.length
    }
    expect(await run(() => apiError(412, 'precondition_failed'))).toBe(0)
    expect(await run(() => apiError(404, 'not_found'))).toBe(1)
    expect(await run(() => apiError(503, 'unavailable'))).toBe(1)
  })
})
