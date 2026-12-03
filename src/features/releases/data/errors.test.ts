import { ApiError } from '@/api'
import { describe, expect, it } from 'vitest'
import { releaseDeleteError } from './errors'

const http = (status: number, code = 'x') =>
  new ApiError({ kind: 'http', status, code, message: 'SERVER TEXT' })
const other = (kind: 'network' | 'timeout' | 'invalid_response') =>
  new ApiError({ kind, status: 0, code: kind, message: 'SERVER TEXT' })
const text = (e: unknown) => {
  const a = releaseDeleteError(e)
  return a.kind === 'message' ? a.text : undefined
}

describe('releaseDeleteError', () => {
  it('403 → forbidden with forbiddenCopy', () => {
    const a = releaseDeleteError(http(403, 'admin_wildcard_required'))
    expect(a.kind).toBe('forbidden')
    if (a.kind === 'forbidden')
      expect(a.copy.title).toBe('Only super admins can do this')
  })

  it('5xx, network, timeout, invalid_response → fixed unknown-outcome copy', () => {
    for (const e of [
      http(500),
      http(503),
      other('network'),
      other('timeout'),
      other('invalid_response'),
    ])
      expect(text(e)).toContain("We couldn't confirm the delete.")
  })

  it('422, other 4xx, non-ApiError → fixed "refused" copy; output never contains error.message', () => {
    for (const e of [http(422), http(409), http(400), new Error('SERVER TEXT')])
      expect(text(e)).toBe(
        'The API refused to delete this release. Reload and try again.'
      )
    for (const e of [http(500), http(422), http(404)])
      expect(text(e)).not.toContain('SERVER TEXT')
  })

  it('404 (defensive) → "This release was already deleted."', () => {
    expect(text(http(404, 'not_found'))).toBe(
      'This release was already deleted.'
    )
  })
})
