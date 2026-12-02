import { describe, expect, it } from 'vitest'
import { ApiError } from './errors'
import { ifMatchHeader, parseStrongEtag, unwrapWithEtag } from './etag'

describe('parseStrongEtag', () => {
  it.each(['"123"', '"a1b2"'])('accepts %s', (tag) => {
    expect(parseStrongEtag(tag)).toBe(tag)
  })

  it.each([
    null,
    '',
    ' ',
    '*',
    '""',
    'W/"1"',
    '"1", "2"',
    '"a b"',
    '123',
    '"é"',
    `"${'a'.repeat(70)}"`,
  ])('rejects %j', (raw) => {
    expect(parseStrongEtag(raw)).toBeNull()
  })
})

describe('unwrapWithEtag', () => {
  const res = (etag?: string) =>
    new Response(null, { headers: etag ? { ETag: etag } : {} })

  it('returns data and the parsed tag', () => {
    expect(unwrapWithEtag({ data: { a: 1 }, response: res('"7"') })).toEqual({
      data: { a: 1 },
      etag: '"7"',
    })
  })

  it('weak or missing header gives etag null, data still returned', () => {
    expect(unwrapWithEtag({ data: 1, response: res('W/"7"') })).toEqual({
      data: 1,
      etag: null,
    })
    expect(unwrapWithEtag({ data: 1, response: res() }).etag).toBeNull()
  })
})

describe('ifMatchHeader', () => {
  it('wraps a strong tag in a one-element array', () => {
    expect(ifMatchHeader('"7"')).toEqual({ 'If-Match': ['"7"'] })
  })

  it.each([null, '*', 'W/"1"', ''])(
    'throws precondition_missing for %j',
    (v) => {
      try {
        ifMatchHeader(v)
        expect.unreachable()
      } catch (e) {
        expect(e).toBeInstanceOf(ApiError)
        expect((e as ApiError).code).toBe('precondition_missing')
      }
    }
  )
})
