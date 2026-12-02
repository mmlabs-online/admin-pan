import { useCallback, useEffect, useRef, useState } from 'react'
import { useMutation } from '@tanstack/react-query'
import {
  fetchBugReportAttachment,
  type ApiClient,
  type components,
} from '@/api'

type Attachment = components['schemas']['BugReportAttachmentRead']

export type ViewerSlot =
  | null
  | { id: string; status: 'loading' }
  | { id: string; status: 'ready'; url: string }
  | { id: string; status: 'error'; error: unknown }

/**
 * One image open at a time. A mutation (not a query) so the bytes never sit in
 * the query cache or refetch; the object URL is created only on success and
 * revoked whenever it changes or the component unmounts.
 */
export function useAttachmentViewer(reportId: string, api: ApiClient) {
  const [slot, setSlot] = useState<ViewerSlot>(null)
  const ctrl = useRef<AbortController | null>(null)
  const m = useMutation({
    mutationFn: ({
      attachment,
      signal,
    }: {
      attachment: Attachment
      signal: AbortSignal
    }) => fetchBugReportAttachment(api, reportId, attachment, signal),
    retry: false,
    gcTime: 0,
    meta: { handlesOwnErrors: true },
  })
  const { mutate } = m

  const view = useCallback(
    (a: Attachment) => {
      ctrl.current?.abort()
      const c = new AbortController()
      ctrl.current = c
      setSlot({ id: a.id, status: 'loading' })
      mutate(
        { attachment: a, signal: c.signal },
        {
          onSuccess: (blob) => {
            if (c.signal.aborted) return
            setSlot({
              id: a.id,
              status: 'ready',
              url: URL.createObjectURL(blob),
            })
          },
          onError: (error) => {
            if (c.signal.aborted) return
            setSlot({ id: a.id, status: 'error', error })
          },
        }
      )
    },
    [mutate]
  )

  const hide = useCallback(() => {
    ctrl.current?.abort()
    setSlot(null)
  }, [])

  const url = slot?.status === 'ready' ? slot.url : undefined
  useEffect(
    () => () => {
      if (url) URL.revokeObjectURL(url)
    },
    [url]
  )
  useEffect(() => () => ctrl.current?.abort(), [])

  return { slot, view, hide }
}
