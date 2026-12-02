import { keepPreviousData, queryOptions } from '@tanstack/react-query'
import { getApi, toPageParams, unwrap, type ApiClient, type paths } from '@/api'
import { APP_KEY_PATTERN } from '@/features/apps/data/app-schema'
import { toAuditRange } from '@/features/audit-log/lib/format'
import { type BugReportsSearch } from '../data/search'

export type BugReportsListParams = NonNullable<
  paths['/api/v1/bug-reports']['get']['parameters']['query']
>

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

// Rows and details carry the reporter's email (PII): keep them in memory only
// briefly after the screen closes (R5). clearOnAuthChange clears them on sign-out.
export const BUG_REPORTS_GC_TIME_MS = 5_000

export const bugReportsKeys = {
  all: ['bug-reports'] as const,
  lists: () => [...bugReportsKeys.all, 'list'] as const,
  list: (p: BugReportsListParams) =>
    [
      ...bugReportsKeys.lists(),
      Object.fromEntries(Object.entries(p).filter(([, v]) => v !== undefined)),
    ] as const,
  details: () => [...bugReportsKeys.all, 'detail'] as const,
  detail: (id: string) => [...bugReportsKeys.details(), id] as const,
}

/**
 * URL search -> `GET /api/v1/bug-reports` params. Empty or invalid values are
 * omitted (a bad uuid or app key would be a 422). Days become local-day
 * instants; see `toAuditRange`. Never sends reporter_id, app_version or
 * release_match (not filters of this screen).
 */
export function toBugReportsListParams(search: Partial<BugReportsSearch>) {
  const pagination = {
    pageIndex: Math.max(0, (search.page ?? 1) - 1),
    pageSize: search.pageSize ?? 20,
  }
  return {
    ...toPageParams(pagination),
    ...(search.app && APP_KEY_PATTERN.test(search.app)
      ? { app_key: search.app }
      : {}),
    ...(search.status ? { status: search.status } : {}),
    ...(search.release && UUID.test(search.release)
      ? { release_id: search.release }
      : {}),
    ...toAuditRange(search.from, search.to),
  } satisfies BugReportsListParams
}

// The injected client is a dependency, not cache data (tests only).
export function bugReportsQueryOptions(
  params: BugReportsListParams,
  api: ApiClient = getApi()
) {
  // eslint-disable-next-line @tanstack/query/exhaustive-deps
  return queryOptions({
    queryKey: bugReportsKeys.list(params),
    queryFn: async ({ signal }) =>
      unwrap(
        await api.GET('/api/v1/bug-reports', {
          params: { query: params },
          signal,
        })
      ),
    placeholderData: keepPreviousData,
    gcTime: BUG_REPORTS_GC_TIME_MS,
  })
}

export function bugReportQueryOptions(id: string, api: ApiClient = getApi()) {
  // eslint-disable-next-line @tanstack/query/exhaustive-deps
  return queryOptions({
    queryKey: bugReportsKeys.detail(id),
    queryFn: async ({ signal }) =>
      unwrap(
        await api.GET('/api/v1/bug-reports/{report_id}', {
          params: { path: { report_id: id } },
          signal,
        })
      ),
    staleTime: 0,
    gcTime: BUG_REPORTS_GC_TIME_MS,
  })
}
