import { createFileRoute } from '@tanstack/react-router'
import { BugReports } from '@/features/bug-reports'
import { bugReportsSearchSchema } from '@/features/bug-reports/data/search'

export const Route = createFileRoute('/_authenticated/bug-reports/')({
  validateSearch: bugReportsSearchSchema,
  component: BugReports,
})
