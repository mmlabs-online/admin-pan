import { createFileRoute } from '@tanstack/react-router'
import { Releases } from '@/features/releases'
import { releasesSearchSchema } from '@/features/releases/data/search'

export const Route = createFileRoute('/_authenticated/releases/')({
  validateSearch: releasesSearchSchema,
  component: Releases,
})
