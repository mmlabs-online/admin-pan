// The one binary endpoint (bug report images). Narrow on purpose: a path- and
// type-scoped bypass of the JSON-only response check in client.ts, plus checks
// that the bytes really are the image the API said they are (R6).
import { unwrap, type ApiClient } from './client'
import { ApiError } from './errors'
import type { components } from './schema'

type ImageType = components['schemas']['ImageType']
type Attachment = components['schemas']['BugReportAttachmentRead']

export const ALLOWED_IMAGE_TYPES: ReadonlySet<string> = new Set<ImageType>([
  'image/png',
  'image/jpeg',
  'image/webp',
  'image/gif',
])
export const MAX_ATTACHMENT_BYTES = 5 * 1024 * 1024

const UUID = '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}'
const UUID_RE = new RegExp(`^${UUID}$`, 'i')
const CONTENT_PATH = new RegExp(
  `^/api/v1/bug-reports/${UUID}/attachments/${UUID}/content$`,
  'i'
)

export const isAttachmentContentPath = (url: string) =>
  CONTENT_PATH.test(new URL(url).pathname)

export const normalizeContentType = (header: string | null | undefined) =>
  (header ?? '').split(';')[0].trim().toLowerCase()

const startsWith = (b: Uint8Array, sig: number[], at = 0) =>
  sig.every((v, i) => b[at + i] === v)
const ascii = (s: string) => [...s].map((c) => c.charCodeAt(0))

export function sniffImageType(b: Uint8Array): ImageType | null {
  if (startsWith(b, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))
    return 'image/png'
  if (startsWith(b, [0xff, 0xd8, 0xff])) return 'image/jpeg'
  if (startsWith(b, ascii('GIF87a')) || startsWith(b, ascii('GIF89a')))
    return 'image/gif'
  if (
    b.length >= 12 &&
    startsWith(b, ascii('RIFF')) &&
    startsWith(b, ascii('WEBP'), 8)
  )
    return 'image/webp'
  return null
}

const REFUSED_CODE = 'attachment_refused'
const refusal = () =>
  new ApiError({
    kind: 'invalid_response',
    status: 0,
    code: REFUSED_CODE,
    message: 'The attachment is not an allowed image',
  })

export const isAttachmentRefused = (e: unknown) =>
  e instanceof ApiError && e.code === REFUSED_CODE

/** Fetches one image with the Bearer header; returns a Blob typed from our constant. */
export async function fetchBugReportAttachment(
  api: ApiClient,
  reportId: string,
  attachment: Attachment,
  signal?: AbortSignal
): Promise<Blob> {
  const type = attachment.content_type
  if (
    !UUID_RE.test(reportId) ||
    !UUID_RE.test(attachment.id) ||
    !ALLOWED_IMAGE_TYPES.has(type) ||
    !(attachment.size_bytes > 0) ||
    attachment.size_bytes > MAX_ATTACHMENT_BYTES
  )
    throw refusal()

  const result = await api.GET(
    '/api/v1/bug-reports/{report_id}/attachments/{attachment_id}/content',
    {
      params: { path: { report_id: reportId, attachment_id: attachment.id } },
      parseAs: 'arrayBuffer',
      headers: { Accept: [...ALLOWED_IMAGE_TYPES].join(', ') },
      signal,
    }
  )
  const data: unknown = unwrap(result)
  if (
    !(data instanceof ArrayBuffer) ||
    normalizeContentType(result.response.headers.get('content-type')) !==
      type ||
    data.byteLength !== attachment.size_bytes ||
    data.byteLength > MAX_ATTACHMENT_BYTES ||
    sniffImageType(new Uint8Array(data)) !== type
  )
    throw refusal()
  return new Blob([data], { type })
}
