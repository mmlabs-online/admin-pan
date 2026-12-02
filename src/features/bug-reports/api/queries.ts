import {
  keepPreviousData,
  queryOptions,
  useMutation,
  useQueryClient,
} from '@tanstack/react-query'
import {
  getApi,
  ifMatchHeader,
  isApiError,
  toPageParams,
  unwrap,
  unwrapWithEtag,
  type ApiClient,
  type components,
  type paths,
} from '@/api'
import { type MutationSuccessOptions } from '@/lib/mutation-success'
import { APP_KEY_PATTERN } from '@/features/apps/data/app-schema'
import { isUnknownOutcome } from '@/features/apps/data/errors'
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
  update: (id: string) => [...bugReportsKeys.all, 'update', id] as const,
}

export type BugReportRead = components['schemas']['BugReportRead']
export type BugReportStatus = components['schemas']['BugReportStatus']
/** The report and the strong ETag of the GET (null: writes fail closed). */
export type BugReportDetail = { report: BugReportRead; etag: string | null }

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
    queryFn: async ({ signal }): Promise<BugReportDetail> => {
      const { data, etag } = unwrapWithEtag(
        await api.GET('/api/v1/bug-reports/{report_id}', {
          params: { path: { report_id: id } },
          signal,
        })
      )
      return { report: data, etag }
    },
    staleTime: 0,
    gcTime: BUG_REPORTS_GC_TIME_MS,
  })
}

export type UpdateBugReportVars = {
  etag: string | null
  body: { status: BugReportStatus } | { resolution_note: string | null }
}

/**
 * PATCH /api/v1/bug-reports/{id} with If-Match — admin:bug-reports:write.
 * Never optimistic (R9); no request without a strong ETag (ADR 0009).
 */
export function useUpdateBugReportMutation(
  id: string,
  api: ApiClient = getApi(),
  options?: MutationSuccessOptions<BugReportDetail, UpdateBugReportVars>
) {
  const qc = useQueryClient()
  return useMutation({
    mutationKey: bugReportsKeys.update(id),
    retry: false,
    meta: { handlesOwnErrors: true },
    mutationFn: async ({
      etag,
      body,
    }: UpdateBugReportVars): Promise<BugReportDetail> => {
      const header = ifMatchHeader(etag)
      const { data, etag: next } = unwrapWithEtag(
        await api.PATCH('/api/v1/bug-reports/{report_id}', {
          params: { path: { report_id: id }, header },
          body: body satisfies components['schemas']['BugReportUpdate'],
        })
      )
      return { report: data, etag: next }
    },
    onSuccess: async (data, vars) => {
      await qc.cancelQueries({ queryKey: bugReportsKeys.detail(id) })
      // Only while the key still exists: a sign-out clears the cache mid-flight.
      if (qc.getQueryData(bugReportsKeys.detail(id)) !== undefined)
        qc.setQueryData(bugReportsKeys.detail(id), data)
      void qc.invalidateQueries({ queryKey: bugReportsKeys.all })
      options?.onSuccess?.(data, vars)
    },
    onError: (error) => {
      if (isApiError(error, 404) || isUnknownOutcome(error))
        void qc.invalidateQueries({ queryKey: bugReportsKeys.all })
    },
  })
}
