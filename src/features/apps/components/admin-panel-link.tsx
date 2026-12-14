import { ExternalLink } from 'lucide-react'
import { safeAdminPanelHref } from '@/lib/safe-external-href'
import { Button } from '@/components/ui/button'
import { type App } from '../data/app-schema'

/**
 * "Open admin panel": a new-tab link to the app's own admin UI. Only a URL that
 * passes `safeAdminPanelHref` becomes an `href` (R6); otherwise nothing is
 * rendered and the caller shows the raw value as text.
 */
export function AdminPanelLink({
  app,
  variant,
}: {
  app: Pick<App, 'key' | 'admin_url'>
  variant: 'row' | 'sheet'
}) {
  const safe = safeAdminPanelHref(app.admin_url)
  if (!safe) return null
  const icon = <ExternalLink className='size-4' aria-hidden='true' />
  const hint = (
    <span className='sr-only'> for {app.key} (opens in a new tab)</span>
  )

  if (variant === 'sheet')
    return (
      <a
        href={safe.href}
        target='_blank'
        rel='noopener noreferrer'
        className='inline-flex items-center gap-1 underline underline-offset-4'
      >
        Open admin panel
        {icon}
        {hint}
      </a>
    )
  return (
    <Button variant='ghost' size='sm' className='h-8' asChild>
      <a href={safe.href} target='_blank' rel='noopener noreferrer'>
        {icon}
        Open admin panel
        {hint}
      </a>
    </Button>
  )
}
