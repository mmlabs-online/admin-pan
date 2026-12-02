import { keepPreviousData, queryOptions } from '@tanstack/react-query'
import {
  getApi,
  toPageParams,
  unwrap,
  type ApiClient,
  type components,
  type paths,
} from '@/api'
import { APP_KEY_PATTERN } from '@/features/apps/data/app-schema'
import { toAuditRange } from '@/features/audit-log/lib/format'
import { type ReleasesSearch } from '../data/search'

export type ReleasesListParams = NonNullable<
  paths['/api/v1/releases']['get']['parameters']['query']
>
export type ReleasesLiveParams = NonNullable<
  paths['/api/v1/releases/live']['get']['parameters']['query']
>
export type ReleaseSummary = components['schemas']['ReleaseSummary']
export type StaffReleaseDetail = components['schemas']['StaffReleaseDetail']

const strip = (p: object) =>
  Object.fromEntries(Object.entries(p).filter(([, v]) => v !== undefined))

export const releasesKeys = {
  all: ['releases'] as const,
  lists: () => [...releasesKeys.all, 'list'] as const,
  list: (p: ReleasesListParams) => [...releasesKeys.lists(), strip(p)] as const,
  lives: () => [...releasesKeys.all, 'live'] as const,
  live: (p: ReleasesLiveParams) => [...releasesKeys.lives(), strip(p)] as const,
  details: () => [...releasesKeys.all, 'detail'] as const,
  detail: (id: string) => [...releasesKeys.details(), id] as const,
}

const validApp = (app: string | undefined) =>
  app && APP_KEY_PATTERN.test(app) ? { app } : {}

/**
 * URL search -> `GET /api/v1/releases` params. Empty or invalid values are
 * omitted. Days become local-day instants on `created_at`; see `toAuditRange`.
 * The default sort is omitted.
 */
export function toReleasesListParams(search: Partial<ReleasesSearch>) {
  const pagination = {
    pageIndex: Math.max(0, (search.page ?? 1) - 1),
    pageSize: search.pageSize ?? 20,
  }
  const { from, to } = toAuditRange(search.from, search.to)
  return {
    ...toPageParams(pagination),
    ...validApp(search.app),
    ...(search.environment ? { environment: search.environment } : {}),
    ...(search.status ? { status: search.status } : {}),
    ...(from ? { created_from: from } : {}),
    ...(to ? { created_to: to } : {}),
    ...(search.sort === 'deployed_at' ? { sort: search.sort } : {}),
  } satisfies ReleasesListParams
}

/** The live view follows only the app and environment filters. */
export function toReleasesLiveParams(search: Partial<ReleasesSearch>) {
  return {
    ...validApp(search.app),
    ...(search.environment ? { environment: search.environment } : {}),
    limit: 100,
    offset: 0,
  } satisfies ReleasesLiveParams
}

// The injected client is a dependency, not cache data (tests only).
export function releasesQueryOptions(
  params: ReleasesListParams,
  api: ApiClient = getApi()
) {
  // eslint-disable-next-line @tanstack/query/exhaustive-deps
  return queryOptions({
    queryKey: releasesKeys.list(params),
    queryFn: async ({ signal }) =>
      unwrap(
        await api.GET('/api/v1/releases', { params: { query: params }, signal })
      ),
    placeholderData: keepPreviousData,
  })
}

export function releasesLiveQueryOptions(
  params: ReleasesLiveParams,
  api: ApiClient = getApi()
) {
  // eslint-disable-next-line @tanstack/query/exhaustive-deps
  return queryOptions({
    queryKey: releasesKeys.live(params),
    queryFn: async ({ signal }) =>
      unwrap(
        await api.GET('/api/v1/releases/live', {
          params: { query: params },
          signal,
        })
      ),
    placeholderData: keepPreviousData,
  })
}

export function releaseQueryOptions(id: string, api: ApiClient = getApi()) {
  // eslint-disable-next-line @tanstack/query/exhaustive-deps
  return queryOptions({
    queryKey: releasesKeys.detail(id),
    queryFn: async ({ signal }) =>
      unwrap(
        await api.GET('/api/v1/releases/{release_id}', {
          params: { path: { release_id: id } },
          signal,
        })
      ),
    staleTime: 0,
  })
}
