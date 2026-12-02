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

// Attachments: byte strings carry the right magic bytes (decoding is not under test).
const b64 = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0))
const PNG_BYTES = b64(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg=='
)
const pad = (head: number[]) =>
  Uint8Array.from([...head, 0, 0, 0, 0, 0, 0, 0, 0])
export const IMAGE_BYTES = {
  'image/png': PNG_BYTES,
  'image/jpeg': pad([0xff, 0xd8, 0xff, 0xe0]),
  'image/gif': pad([...'GIF89a'].map((c) => c.charCodeAt(0))),
  'image/webp': pad([
    ...[...'RIFF'].map((c) => c.charCodeAt(0)),
    0,
    0,
    0,
    0,
    ...[...'WEBP'].map((c) => c.charCodeAt(0)),
  ]),
} as const

export const ATT_ID = '0b9c6a2e-3f5d-4c1a-9a7e-1d2f3a4b5c11'
export const ATT2_ID = '0b9c6a2e-3f5d-4c1a-9a7e-1d2f3a4b5c12'
type Att = NonNullable<Report['attachments']>[number]
export const makeAttachment = (
  type: keyof typeof IMAGE_BYTES = 'image/png',
  id = ATT_ID
): Att => ({
  id,
  content_type: type,
  size_bytes: IMAGE_BYTES[type].length,
  created_at: '2026-11-10T09:00:00Z',
})
export const ATT_PNG = makeAttachment('image/png')
export const ATT_GIF = makeAttachment('image/gif', ATT2_ID)

export const imageResponse = (bytes: Uint8Array, type: string, status = 200) =>
  new Response(bytes as BodyInit, { status, headers: { 'content-type': type } })

/** GET report plus GET .../content (default: the PNG, or the image matching the attachment). */
export function contentApi(
  rep: Report,
  content: (req: Request) => Response | Promise<Response> = (req) => {
    const id = new URL(req.url).pathname.split('/').slice(-2)[0]
    const a = rep.attachments?.find((x) => x.id === id)
    const t = (a?.content_type ?? 'image/png') as keyof typeof IMAGE_BYTES
    return imageResponse(IMAGE_BYTES[t], t)
  }
) {
  const api = fakeApi((req) =>
    new URL(req.url).pathname.endsWith('/content')
      ? content(req)
      : json(rep, 200, { ETag: '"1"' })
  )
  return {
    ...api,
    contentGets: () => api.seen.filter((r) => r.url.endsWith('/content')),
  }
}
