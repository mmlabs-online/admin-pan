import { Badge } from '@/components/ui/badge'
import { type RoleDefinition } from '../data/role-schema'

/** System / Default / Org owner markers, all from the role's own API fields. */
export function RoleMarkers({ role }: { role: RoleDefinition }) {
  return (
    <>
      {role.is_system && <Badge variant='secondary'>System</Badge>}
      {role.is_default && <Badge variant='secondary'>Default</Badge>}
      {role.is_org_owner && <Badge variant='secondary'>Org owner role</Badge>}
    </>
  )
}

export function RoleNameCell({ role }: { role: RoleDefinition }) {
  return (
    <span className='flex flex-wrap items-center gap-1'>
      {role.name}
      <RoleMarkers role={role} />
    </span>
  )
}
