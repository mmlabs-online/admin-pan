import { Badge } from '@/components/ui/badge'

/** Text label, so the status is not conveyed by colour alone (R10). */
export function BugReportStatusBadge({ status }: { status: string }) {
  return (
    <Badge variant={status === 'open' ? 'default' : 'outline'}>
      {status === 'open' ? 'Open' : status === 'done' ? 'Done' : status}
    </Badge>
  )
}
