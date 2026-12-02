import { type components } from '@/api'
import { toPlainLabel } from '@/lib/plain-label'

type ReleaseSummary = components['schemas']['ReleaseSummary']

export type ReleaseView = {
  kind: 'reported' | 'inferred' | 'none' | 'deleted' | 'unknown'
  version?: string
  environment?: string
  /** Visible text for the list cell and the detail. */
  label: string
  /** Longer note for the detail. */
  explanation: string
}

/**
 * How a bug report's release link reads (AC4). `release_match` may gain values
 * (the API says clients should tolerate them), so there is no exhaustive switch.
 */
export function describeRelease(
  releaseMatch: string,
  release: Pick<ReleaseSummary, 'version' | 'environment'> | null
): ReleaseView {
  const isLink = releaseMatch === 'reported' || releaseMatch === 'inferred'
  if (isLink && release) {
    const version = toPlainLabel(release.version)
    const environment = toPlainLabel(release.environment)
    return {
      kind: releaseMatch,
      version,
      environment,
      label: `${version} (${environment})`,
      explanation:
        releaseMatch === 'inferred'
          ? 'Inferred: the app sent no known version, so the production release live at report time was linked.'
          : 'Reported: the app version matches this release.',
    }
  }
  if (isLink)
    return {
      kind: 'deleted',
      label: 'Linked release deleted',
      explanation:
        releaseMatch === 'inferred'
          ? 'The linked release no longer exists (was a guess).'
          : 'The linked release no longer exists.',
    }
  if (releaseMatch === 'none')
    return {
      kind: 'none',
      label: 'No release',
      explanation:
        'The app did not report a version that matches a release, and none was inferred.',
    }
  return {
    kind: 'unknown',
    label: 'Unknown link',
    explanation:
      'This report has a release link type this screen does not know.',
  }
}
