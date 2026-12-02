import { type components } from '@/api'
import { json } from '@/test-utils/api'

export const REL = '0b9c6a2e-3f5d-4c1a-9a7e-1d2f3a4b5c09'

export const summary = (
  over: Partial<components['schemas']['ReleaseSummary']> = {}
): components['schemas']['ReleaseSummary'] => ({
  id: REL,
  app_key: 'stoktok',
  version: '1.4.0',
  environment: 'production',
  status: 'deployed',
  changes_count: 2,
  created_at: '2026-11-01T00:00:00Z',
  updated_at: '2026-11-01T00:00:00Z',
  created_via: 'app',
  deploy_run_url: 'https://github.com/org/repo/actions/runs/1',
  deployed_at: '2026-11-02T10:00:00Z',
  deployment_pr: 'https://github.com/org/repo/pull/7',
  git_sha: 'abcdef1234567890abcdef1234567890abcdef12',
  has_migrations: false,
  ...over,
})

export const detail = (
  over: Partial<components['schemas']['StaffReleaseDetail']> = {}
): components['schemas']['StaffReleaseDetail'] => ({
  ...summary(),
  images: [{ name: 'ghcr.io/org/stoktok', digest: `sha256:${'a'.repeat(64)}` }],
  changes: [
    {
      title: 'Fix the save button',
      pr_url: 'https://github.com/org/repo/pull/5',
      ticket_id: 'STK-12',
      risk: 'low',
    },
  ],
  bug_reports: { open: 2, done: 1 },
  ...over,
})

export const page = (
  items: components['schemas']['ReleaseSummary'][],
  total = items.length
) => json({ items, total, limit: 20, offset: 0 })
