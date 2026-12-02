import { useState } from 'react'

type NoteState = {
  draft: string
  /** ETag and note the draft was started from; never the live cache value. */
  baseEtag: string | null
  baseNote: string | null
  fieldError: string | null
  /** The saved note after a Reload, shown beside the draft. */
  latest: { note: string | null } | null
}

/**
 * Editor state. It lives in the sheet, above the body switch, so a draft
 * survives a failed background refetch that swaps the body out.
 */
export function useNoteEditSession(
  liveEtag: string | null | undefined,
  mutating: boolean
) {
  const [s, setS] = useState<NoteState | null>(null)
  const patch = (p: Partial<NoteState>) => setS((c) => c && { ...c, ...p })

  // The report changed under the draft (background refetch). Never judged
  // while our own write is in flight.
  const stale =
    s !== null && !mutating && liveEtag !== undefined && liveEtag !== s.baseEtag

  return {
    state: s,
    stale,
    editing: s !== null,
    dirty: s !== null && s.draft !== (s.baseNote ?? ''),
    start: (etag: string | null, note: string | null) =>
      setS({
        draft: note ?? '',
        baseEtag: etag,
        baseNote: note,
        fieldError: null,
        latest: null,
      }),
    stop: () => setS(null),
    setDraft: (draft: string) => patch({ draft, fieldError: null }),
    setFieldError: (fieldError: string | null) => patch({ fieldError }),
    rebase: (etag: string | null, note: string | null) =>
      patch({ baseEtag: etag, baseNote: note, latest: { note } }),
  }
}

export type NoteSession = ReturnType<typeof useNoteEditSession>
