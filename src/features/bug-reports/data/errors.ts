import { isApiError } from '@/api'
import { forbiddenCopy, isForbidden, type ForbiddenCopy } from '@/lib/forbidden'
import { isUnknownOutcome } from '@/features/apps/data/errors'

export type BugReportActionAlert =
  | { kind: 'forbidden'; copy: ForbiddenCopy }
  | {
      kind:
        | 'stale'
        | 'gone'
        | 'invalid'
        | 'unconfirmed'
        | 'missing_etag'
        | 'other'
      text: string
    }

/**
 * Maps a failed status or note PATCH to fixed copy. The server `message` and
 * `details` are never shown: a 422 detail can echo the note (R5).
 */
export function bugReportActionError(
  error: unknown,
  target: 'status' | 'note'
): BugReportActionAlert {
  if (isForbidden(error))
    return { kind: 'forbidden', copy: forbiddenCopy(error) }
  if (isApiError(error, 412))
    return {
      kind: 'stale',
      text: 'This report was changed by someone else. Reload to see the latest, then try again.',
    }
  if (isApiError(error, 404))
    return { kind: 'gone', text: 'This bug report no longer exists.' }
  if (isApiError(error, 422))
    return {
      kind: 'invalid',
      text:
        target === 'note'
          ? 'The API rejected this note. Use 1–5000 characters without control characters.'
          : 'The API rejected this change.',
    }
  if (isUnknownOutcome(error))
    return {
      kind: 'unconfirmed',
      text: "We couldn't confirm the change. The report was reloaded; check it before trying again.",
    }
  if (isApiError(error) && error.code === 'precondition_missing')
    return { kind: 'missing_etag', text: MISSING_ETAG_TEXT }
  return { kind: 'other', text: "Couldn't save the change. Try again." }
}

export const MISSING_ETAG_TEXT = "Can't save safely. Reload the report."
