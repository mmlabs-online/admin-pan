import { toPlainLabel } from '@/lib/plain-label'

// Unknown values (a newer API) pass through as plain text.
const labelOf =
  (labels: Record<string, string>) =>
  (value: string): string =>
    labels[value] ?? toPlainLabel(value)

export const releaseStatusLabel = labelOf({
  pending: 'Pending',
  deployed: 'Deployed',
  failed: 'Failed',
})

export const environmentLabel = labelOf({
  production: 'Production',
  staging: 'Staging',
})

export const createdViaLabel = labelOf({
  app: 'App release report',
  deployer: 'Deployment report',
})

export const riskLabel = labelOf({
  low: 'Low risk',
  medium: 'Medium risk',
  high: 'High risk',
})

/** null means unknown (a record created from a deploy report). */
export function migrationsLabel(value: boolean | null): string {
  return value === null ? 'Unknown' : value ? 'Yes' : 'No'
}

/** First 12 characters of a commit sha, or null when unknown. */
export function shortSha(sha: string | null): string | null {
  return sha ? toPlainLabel(sha).slice(0, 12) : null
}
