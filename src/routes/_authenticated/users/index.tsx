import { createFileRoute } from '@tanstack/react-router'
import { Users } from '@/features/users'
import { usersSearchSchema } from '@/features/users/data/schema'

// `page`, `pageSize` and `status` live in the URL; the list is
// POST /api/v1/users/search (admin:users:read). The email filter is component
// state, sent in the body, not URL state (R5, ADR 0005).
export const Route = createFileRoute('/_authenticated/users/')({
  validateSearch: usersSearchSchema,
  component: Users,
})
