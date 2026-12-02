import { Badge } from '@/components/ui/badge'
import { releaseStatusLabel } from '../data/format'

/** Text label, so the status is not conveyed by colour alone (R10). */
export function ReleaseStatusBadge({ status }: { status: string }) {
  return (
    <Badge variant={status === 'deployed' ? 'default' : 'outline'}>
      {releaseStatusLabel(status)}
    </Badge>
  )
}
