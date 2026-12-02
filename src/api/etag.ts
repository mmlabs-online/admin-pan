import { unwrap } from './client'
import { ApiError } from './errors'

// One opaque strong tag in printable ASCII (no `"` or `,` inside), 1-64 long.
// Anything else (absent, empty, `*`, weak `W/`, lists, non-ASCII) is not a
// usable precondition and fails closed (ADR 0009).
const STRONG_ETAG = /^"[\x21\x23-\x2B\x2D-\x7E]{1,64}"$/

export function parseStrongEtag(raw: string | null | undefined): string | null {
  return raw != null && STRONG_ETAG.test(raw) ? raw : null
}

/** `unwrap` plus the parsed `ETag` response header (null when absent or weak). */
export function unwrapWithEtag<T>(result: { data?: T; response: Response }): {
  data: T
  etag: string | null
} {
  const data = unwrap(result)
  return { data, etag: parseStrongEtag(result.response.headers.get('ETag')) }
}

/**
 * The only builder of `If-Match` for versioned writes. Throws before any
 * request when there is no usable strong tag: a blank header would be an
 * unconditional write on the server.
 */
export function ifMatchHeader(etag: string | null): { 'If-Match': [string] } {
  const strong = parseStrongEtag(etag)
  if (!strong)
    throw new ApiError({
      kind: 'config',
      status: 0,
      code: 'precondition_missing',
      message: 'No usable ETag for If-Match',
    })
  return { 'If-Match': [strong] }
}
