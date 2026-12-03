import {
  keepPreviousData,
  queryOptions,
  useMutation,
  useQueryClient,
} from '@tanstack/react-query'
import {
  getApi,
  isApiError,
  toPageParams,
  unwrap,
  type ApiClient,
  type components,
  type paths,
} from '@/api'
import { type MutationSuccessOptions } from '@/lib/mutation-success'
import { APP_KEY_PATTERN } from '@/features/apps/data/app-schema'
import { isUnknownOutcome } from '@/features/apps/data/errors'
import { toAuditRange } from '@/features/audit-log/lib/format'
import { bugReportsKeys } from '@/features/bug-reports/api/queries'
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

export type DeleteReleaseResult = 'deleted' | 'already_deleted'

/**
 * DELETE /api/v1/releases/{release_id} (204) — admin:*. Never optimistic (R9).
 * A 404 means it is already gone, so it counts as success. The detail query is
 * not invalidated: the open sheet would refetch and flash "no longer exists".
 */
export function useDeleteReleaseMutation(
  api: ApiClient = getApi(),
  options?: MutationSuccessOptions<DeleteReleaseResult, string>
) {
  const queryClient = useQueryClient()
  const invalidate = () => {
    for (const queryKey of [
      releasesKeys.lists(),
      releasesKeys.lives(),
      bugReportsKeys.all,
    ])
      void queryClient.invalidateQueries({ queryKey })
  }
  return useMutation({
    mutationFn: async (id: string): Promise<DeleteReleaseResult> => {
      try {
        unwrap(
          await api.DELETE('/api/v1/releases/{release_id}', {
            params: { path: { release_id: id } },
          })
        )
        return 'deleted'
      } catch (e) {
        if (isApiError(e, 404)) return 'already_deleted'
        throw e
      }
    },
    retry: false,
    meta: { handlesOwnErrors: true },
    onSuccess: (data, vars) => {
      invalidate()
      options?.onSuccess?.(data, vars)
    },
    onError: (error) => {
      if (isUnknownOutcome(error)) invalidate()
    },
  })
}
