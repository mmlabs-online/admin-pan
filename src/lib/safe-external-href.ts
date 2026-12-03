/**
 * A link target from untrusted data, only when it is an http(s) URL (R6).
 * With `httpsOnly` only https passes. Returns the normalised `href` (use it, not the raw string) and the host
 * (punycode for IDNs) so the destination can be shown next to the link.
 */
export function safeExternalHref(
  raw: string | null | undefined,
  options: { httpsOnly?: boolean } = {}
): { href: string; host: string } | null {
  if (!raw) return null
  let u: URL
  try {
    u = new URL(raw)
  } catch {
    return null
  }
  if (u.protocol !== 'https:' && (options.httpsOnly || u.protocol !== 'http:'))
    return null
  return { href: u.href, host: u.host }
}
