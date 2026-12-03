import { isApiError } from '@/api'
import { forbiddenCopy, isForbidden, type ForbiddenCopy } from '@/lib/forbidden'
import { isUnknownOutcome } from '@/features/apps/data/errors'

export type ReleaseAlert =
  | { kind: 'forbidden'; copy: ForbiddenCopy }
  | { kind: 'message'; text: string }

const message = (text: string): ReleaseAlert => ({ kind: 'message', text })

/**
 * Maps a failed delete to what the dialog shows. Fixed copy only: the API
 * message is never shown (R6).
 */
export function releaseDeleteError(error: unknown): ReleaseAlert {
  if (isForbidden(error))
    return { kind: 'forbidden', copy: forbiddenCopy(error) }
  if (isApiError(error, 404))
    return message('This release was already deleted.')
  if (isUnknownOutcome(error))
    return message(
      "We couldn't confirm the delete. The list was refreshed; check it before trying again. Deleting again is safe."
    )
  return message(
    'The API refused to delete this release. Reload and try again.'
  )
}
