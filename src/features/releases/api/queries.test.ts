import { describe, expect, it } from 'vitest'
import { toAuditRange } from '@/features/audit-log/lib/format'
import {
  releasesKeys,
  toReleasesListParams,
  toReleasesLiveParams,
} from './queries'

describe('toReleasesListParams', () => {
  it('page/pageSize → limit/offset', () => {
    expect(toReleasesListParams({ page: 3, pageSize: 10 })).toEqual({
      limit: 10,
      offset: 20,
    })
  })

  it('app (invalid omitted), environment, status', () => {
    expect(
      toReleasesListParams({
        app: 'admin',
        environment: 'staging',
        status: 'failed',
      })
    ).toMatchObject({ app: 'admin', environment: 'staging', status: 'failed' })
    expect(toReleasesListParams({ app: 'Not Valid!' })).not.toHaveProperty(
      'app'
    )
  })

  it('from/to → created_from/created_to via toAuditRange', () => {
    const r = toAuditRange('2026-11-01', '2026-11-30')
    const p = toReleasesListParams({ from: '2026-11-01', to: '2026-11-30' })
    expect(p).toMatchObject({ created_from: r.from, created_to: r.to })
    expect(p).not.toHaveProperty('from')
  })

  it('sort only when deployed_at', () => {
    expect(toReleasesListParams({ sort: 'deployed_at' })).toMatchObject({
      sort: 'deployed_at',
    })
    expect(toReleasesListParams({ sort: 'created_at' })).not.toHaveProperty(
      'sort'
    )
    expect(toReleasesListParams({})).not.toHaveProperty('sort')
  })
})

describe('toReleasesLiveParams', () => {
  it('app and environment only, limit 100, offset 0; ignores status, dates, sort, page', () => {
    expect(
      toReleasesLiveParams({
        app: 'admin',
        environment: 'production',
        status: 'failed',
        from: '2026-11-01',
        to: '2026-11-02',
        sort: 'deployed_at',
        page: 4,
        pageSize: 10,
      })
    ).toEqual({
      app: 'admin',
      environment: 'production',
      limit: 100,
      offset: 0,
    })
    expect(toReleasesLiveParams({})).toEqual({ limit: 100, offset: 0 })
  })
})

describe('releasesKeys', () => {
  it('list/live keys strip undefined values', () => {
    expect(releasesKeys.list({ limit: 20, app: undefined })).toEqual(
      releasesKeys.list({ limit: 20 })
    )
    expect(releasesKeys.live({ limit: 100, environment: undefined })).toEqual(
      releasesKeys.live({ limit: 100 })
    )
  })
})
