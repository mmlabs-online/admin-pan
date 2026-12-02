import { z } from 'zod'
import { type components } from '@/api'
import { APP_KEY_PATTERN } from '@/features/apps/data/app-schema'

const day = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/)
  .optional()
  .catch(undefined)

const statuses = [
  'open',
  'done',
] as const satisfies readonly components['schemas']['BugReportStatus'][]

/**
 * URL search state for `/bug-reports` (the `GET /api/v1/bug-reports` filters
 * plus `report`, the open detail). Only enums, an app key, uuids and days: no
 * free text, no email (R5). `release` is the key PAN-048 links to.
 */
export const bugReportsSearchSchema = z.object({
  page: z.number().optional().catch(1),
  pageSize: z.number().int().min(1).max(100).optional().catch(20),
  app: z.string().regex(APP_KEY_PATTERN).optional().catch(undefined),
  status: z.enum(statuses).optional().catch(undefined),
  from: day,
  to: day,
  release: z.guid().optional().catch(undefined),
  report: z.guid().optional().catch(undefined),
})
export type BugReportsSearch = z.infer<typeof bugReportsSearchSchema>

/** The filter keys (not `page` or `report`). */
export const FILTER_KEYS = ['app', 'status', 'from', 'to', 'release'] as const
