import { z } from 'zod'
import { type components } from '@/api'
import { APP_KEY_PATTERN } from '@/features/apps/data/app-schema'

const day = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/)
  .optional()
  .catch(undefined)

const environments = [
  'production',
  'staging',
] as const satisfies readonly components['schemas']['ReleaseEnvironment'][]

const statuses = [
  'pending',
  'deployed',
  'failed',
] as const satisfies readonly components['schemas']['ReleaseStatus'][]

const sorts = [
  'created_at',
  'deployed_at',
] as const satisfies readonly components['schemas']['ReleaseSort'][]

/**
 * URL search state for `/releases` (the `GET /api/v1/releases` filters plus
 * `release`, the open detail). Only enums, an app key, uuids and days: no free
 * text (R5).
 */
export const releasesSearchSchema = z.object({
  page: z.number().optional().catch(1),
  pageSize: z.number().int().min(1).max(100).optional().catch(20),
  app: z.string().regex(APP_KEY_PATTERN).optional().catch(undefined),
  environment: z.enum(environments).optional().catch(undefined),
  status: z.enum(statuses).optional().catch(undefined),
  from: day,
  to: day,
  sort: z.enum(sorts).optional().catch(undefined),
  release: z.guid().optional().catch(undefined),
})
export type ReleasesSearch = z.infer<typeof releasesSearchSchema>

/** The filter keys (not `page`, `sort` or `release`). */
export const FILTER_KEYS = [
  'app',
  'environment',
  'status',
  'from',
  'to',
] as const
