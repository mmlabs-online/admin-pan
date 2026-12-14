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

/**
 * An app's own admin panel link (spec §5.4.1, Q17): https on any host, `http`
 * only on `localhost` / `127.0.0.1`, and no credentials in the URL.
 */
export function safeAdminPanelHref(
  raw: string | null | undefined
): { href: string; host: string } | null {
  const safe = safeExternalHref(raw)
  if (!safe) return null
  const u = new URL(safe.href)
  if (u.username || u.password) return null
  if (
    u.protocol === 'http:' &&
    u.hostname !== 'localhost' &&
    u.hostname !== '127.0.0.1'
  )
    return null
  return safe
}
