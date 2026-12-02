import { describe, expect, it } from 'vitest'
import {
  MAX_ATTACHMENT_BYTES,
  fetchBugReportAttachment,
  isAttachmentRefused,
  sniffImageType,
} from './attachments'
import { createApiClient } from './client'
import type { components } from './schema'

type Att = components['schemas']['BugReportAttachmentRead']

const R = '0b9c6a2e-3f5d-4c1a-9a7e-1d2f3a4b5c01'
const A = '0b9c6a2e-3f5d-4c1a-9a7e-1d2f3a4b5c11'
const ascii = (s: string) => [...s].map((c) => c.charCodeAt(0))
const PNG = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0]
const JPEG = [0xff, 0xd8, 0xff, 0xe0, 0, 0]
const GIF = [...ascii('GIF89a'), 0, 0]
const WEBP = [...ascii('RIFF'), 0, 0, 0, 0, ...ascii('WEBP'), 0]
const bytes = (a: number[]) => new Uint8Array(a)

const att = (type: string, size: number, id = A) =>
  ({
    id,
    content_type: type,
    size_bytes: size,
    created_at: '2026-11-10T09:00:00Z',
  }) as Att

function setup(respond: () => Response) {
  const seen: Request[] = []
  const api = createApiClient({
    baseUrl: 'https://api.test',
    fetch: (() => respond()) as unknown as typeof globalThis.fetch,
    bearerFetch: async (req) => {
      const r = new Request(req)
      r.headers.set('authorization', 'Bearer tok')
      seen.push(r)
      r.signal.throwIfAborted()
      return respond()
    },
  })
  return { api, seen }
}

const img = (b: number[], type: string) => () =>
  new Response(bytes(b), { headers: { 'content-type': type } })

describe('sniffImageType', () => {
  it('recognises PNG, JPEG, GIF87a/89a, WebP and returns null for SVG, HTML, RIFF-non-WEBP, short input', () => {
    expect(sniffImageType(bytes(PNG))).toBe('image/png')
    expect(sniffImageType(bytes(JPEG))).toBe('image/jpeg')
    expect(sniffImageType(bytes(GIF))).toBe('image/gif')
    expect(sniffImageType(bytes([...ascii('GIF87a'), 0]))).toBe('image/gif')
    expect(sniffImageType(bytes(WEBP))).toBe('image/webp')
    expect(
      sniffImageType(new TextEncoder().encode('<svg xmlns=""/>'))
    ).toBeNull()
    expect(sniffImageType(new TextEncoder().encode('<html></html>'))).toBeNull()
    expect(
      sniffImageType(bytes([...ascii('RIFF'), 0, 0, 0, 0, ...ascii('WAVE')]))
    ).toBeNull()
    expect(sniffImageType(bytes([0x89, 0x50]))).toBeNull()
  })
})

describe('fetchBugReportAttachment', () => {
  it('sends one GET through bearerFetch with Authorization: Bearer, the image Accept header, and no query string', async () => {
    const { api, seen } = setup(img(PNG, 'image/png'))
    await fetchBugReportAttachment(api, R, att('image/png', PNG.length))
    expect(seen).toHaveLength(1)
    const u = new URL(seen[0].url)
    expect(u.search).toBe('')
    expect(u.pathname).toBe(`/api/v1/bug-reports/${R}/attachments/${A}/content`)
    expect(seen[0].method).toBe('GET')
    expect(seen[0].headers.get('authorization')).toBe('Bearer tok')
    expect(seen[0].headers.get('accept')).toBe(
      'image/png, image/jpeg, image/webp, image/gif'
    )
  })

  it.each([
    ['image/png', PNG],
    ['image/jpeg', JPEG],
    ['image/gif', GIF],
    ['image/webp', WEBP],
  ])('returns a Blob typed %s', async (type, b) => {
    const { api } = setup(img(b, `${type}; charset=binary`))
    const blob = await fetchBugReportAttachment(api, R, att(type, b.length))
    expect(blob.type).toBe(type)
    expect(blob.size).toBe(b.length)
  })

  it('refuses without a request: non-UUID ids, type outside the allow-list, size_bytes > 5 MiB', async () => {
    const { api, seen } = setup(img(PNG, 'image/png'))
    const cases: [string, Att][] = [
      ['not-a-uuid', att('image/png', 10)],
      [R, att('image/png', 10, '../x')],
      [R, att('image/svg+xml', 10)],
      [R, att('image/png', MAX_ATTACHMENT_BYTES + 1)],
      [R, att('image/png', 0)],
    ]
    for (const [r, a] of cases)
      await expect(fetchBugReportAttachment(api, r, a)).rejects.toSatisfy(
        isAttachmentRefused
      )
    expect(seen).toHaveLength(0)
  })

  it.each([
    [
      'response type differs from metadata',
      img(PNG, 'image/jpeg'),
      'image/png',
      PNG.length,
    ],
    ['magic bytes differ', img(JPEG, 'image/png'), 'image/png', JPEG.length],
    [
      'SVG body labelled image/png',
      () =>
        new Response('<svg xmlns="http://www.w3.org/2000/svg"/>', {
          headers: { 'content-type': 'image/png' },
        }),
      'image/png',
      39,
    ],
    [
      'HTML body labelled image/png',
      () =>
        new Response('<html><script>1</script></html>', {
          headers: { 'content-type': 'image/png' },
        }),
      'image/png',
      31,
    ],
    [
      'byteLength differs from size_bytes',
      img(PNG, 'image/png'),
      'image/png',
      PNG.length + 1,
    ],
  ])('refuses: %s', async (_n, respond, type, size) => {
    const { api } = setup(respond)
    await expect(
      fetchBugReportAttachment(api, R, att(type, size))
    ).rejects.toSatisfy(isAttachmentRefused)
  })

  it('passes the AbortSignal (aborted → ApiError kind aborted)', async () => {
    const { api } = setup(img(PNG, 'image/png'))
    const c = new AbortController()
    c.abort()
    await expect(
      fetchBugReportAttachment(api, R, att('image/png', PNG.length), c.signal)
    ).rejects.toMatchObject({ kind: 'aborted' })
  })
})
