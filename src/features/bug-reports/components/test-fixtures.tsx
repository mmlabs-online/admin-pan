import { QueryClientProvider, type QueryClient } from '@tanstack/react-query'
import { type components } from '@/api'
import { apiError, fakeApi, json, testQueryClient } from '@/test-utils/api'
import { WithPermissions } from '@/test-utils/permissions'
import { render } from 'vitest-browser-react'
import { type AdminPermission } from '@/lib/permissions/registry'
import { BugReportDetailSheet } from './bug-report-detail-sheet'

type Report = components['schemas']['BugReportRead']

export const ID = '0b9c6a2e-3f5d-4c1a-9a7e-1d2f3a4b5c01'
export const SHORT = '0b9c6a2e'
const USER = '0b9c6a2e-3f5d-4c1a-9a7e-1d2f3a4b5c02'

export const makeReport = (over: Partial<Report> = {}): Report =>
  ({
    id: ID,
    app_key: 'stoktok',
    app_version: '1.4.0',
    attachments: [],
    created_at: '2026-11-10T09:00:00Z',
    updated_at: '2026-11-11T09:00:00Z',
    description: 'DESCRIPTION-MARKER',
    handled_at: null,
    handler: null,
    org_id: null,
    page_url: null,
    release: null,
    release_match: 'none',
    reporter: {
      id: USER,
      display_name: 'NAME-MARKER',
      email: 'alice@example.com',
    },
    resolution_note: null,
    status: 'open',
    user_agent: null,
    ...over,
  }) as Report

type Options = {
  /** Return a response to override the default PATCH handling. */
  patch?: (
    body: Record<string, unknown>
  ) => Response | Promise<Response | undefined> | undefined
  etag?: boolean
}

/** Stateful fake of GET/PATCH /bug-reports/{id}: ETag is a version counter, If-Match is checked. */
export function writableApi(
  initial: Report,
  { patch, etag = true }: Options = {}
) {
  let current = initial
  let version = 1
  const tag = (): Record<string, string> =>
    etag ? { ETag: `"${version}"` } : {}
  const api = fakeApi(async (req) => {
    if (req.method === 'GET') return json(current, 200, tag())
    const body = (await req.clone().json()) as Record<string, unknown>
    const override = await patch?.(body)
    if (override) return override
    if (req.headers.get('if-match') !== `"${version}"`)
      return apiError(412, 'precondition_failed')
    if (body.status === 'done')
      current = {
        ...current,
        status: 'done',
        handled_at: '2026-12-02T10:00:00Z',
        handler: { id: USER, display_name: 'Carol' },
      }
    else if (body.status === 'open')
      current = { ...current, status: 'open', handled_at: null, handler: null }
    if ('resolution_note' in body)
      current = {
        ...current,
        resolution_note: body.resolution_note as string | null,
      }
    version += 1
    return json(current, 200, tag())
  })
  return {
    ...api,
    /** Someone else changes the report: the version moves, the client does not know. */
    bump: (over: Partial<Report> = {}) => {
      current = { ...current, ...over }
      version += 1
    },
    patches: () => api.seen.filter((r) => r.method === 'PATCH'),
    gets: () => api.seen.filter((r) => r.method === 'GET'),
  }
}

export async function showSheet(
  client: ReturnType<typeof fakeApi>['client'],
  granted?: readonly AdminPermission[],
  qc: QueryClient = testQueryClient()
) {
  const sheet = (
    <BugReportDetailSheet reportId={ID} onClose={() => {}} api={client} />
  )
  return {
    qc,
    screen: await render(
      <QueryClientProvider client={qc}>
        {granted ? (
          <WithPermissions granted={granted}>{sheet}</WithPermissions>
        ) : (
          sheet
        )}
      </QueryClientProvider>
    ),
  }
}
