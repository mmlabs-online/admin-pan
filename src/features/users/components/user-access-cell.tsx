import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Can } from '@/components/permissions/can'
import { chipLabel, summarizeAccess } from '../data/access'
import { type User } from '../data/schema'
import { useUsers } from './users-provider'

/** Read-only "Access" cell: values come from the list response as-is. */
export function UserAccessCell({ user }: { user: User }) {
  const { openView } = useUsers()
  const summary = summarizeAccess(user)
  if (summary.kind === 'missing')
    return (
      <>
        <span className='text-muted-foreground' aria-hidden>
          —
        </span>
        <span className='sr-only'>Access not available</span>
      </>
    )
  if (summary.kind === 'none')
    return <span className='text-muted-foreground'>No roles</span>

  const { visible, hidden, truncated } = summary
  const overflow =
    hidden > 0
      ? `+${hidden} more${truncated ? ' (list truncated)' : ''}`
      : truncated
        ? 'More (list truncated)'
        : null
  return (
    <div className='flex flex-wrap items-center gap-1'>
      <ul className='flex flex-wrap gap-1'>
        {visible.map((chip) => (
          <li key={chip.key}>
            <Badge variant='outline'>{chipLabel(chip)}</Badge>
          </li>
        ))}
      </ul>
      {overflow && (
        <Can
          action='users.view'
          fallback={
            <span className='text-sm text-muted-foreground'>{overflow}</span>
          }
        >
          <Button
            type='button'
            variant='link'
            size='sm'
            onClick={() => openView(user, 'roles')}
          >
            {overflow}
            <span className='sr-only'>, show all access for {user.email}</span>
          </Button>
        </Can>
      )}
    </div>
  )
}
