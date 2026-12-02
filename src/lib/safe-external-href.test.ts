import { describe, expect, it } from 'vitest'
import { safeExternalHref } from './safe-external-href'

describe('safeExternalHref', () => {
  it.each([
    'javascript:alert(1)',
    'JaVaScRiPt:alert(1)',
    ' \tjavascript:alert(1)',
    'data:text/html,<script>alert(1)</script>',
    'vbscript:msgbox(1)',
    '//evil.com',
    '/relative',
    '',
    'not a url',
  ])('rejects %j', (raw) => {
    expect(safeExternalHref(raw)).toBeNull()
  })

  it('rejects null and undefined', () => {
    expect(safeExternalHref(null)).toBeNull()
    expect(safeExternalHref(undefined)).toBeNull()
  })

  it('accepts http(s) and returns the normalised href and host', () => {
    expect(safeExternalHref('HTTP://Example.com/x')).toEqual({
      href: 'http://example.com/x',
      host: 'example.com',
    })
    expect(safeExternalHref('https://example.com:8443/a?b=1#c')).toEqual({
      href: 'https://example.com:8443/a?b=1#c',
      host: 'example.com:8443',
    })
  })

  it('shows an IDN host as punycode', () => {
    expect(safeExternalHref('https://bücher.example/')?.host).toBe(
      'xn--bcher-kva.example'
    )
  })

  it('httpsOnly accepts https and rejects http (any case), javascript:, data: and relative', () => {
    const o = { httpsOnly: true }
    expect(safeExternalHref('https://example.com/x', o)?.href).toBe(
      'https://example.com/x'
    )
    for (const raw of [
      'http://example.com',
      'HTTP://example.com',
      'javascript:alert(1)',
      'data:text/html,x',
      '/relative',
    ])
      expect(safeExternalHref(raw, o)).toBeNull()
    expect(safeExternalHref('http://example.com')).not.toBeNull()
  })
})
