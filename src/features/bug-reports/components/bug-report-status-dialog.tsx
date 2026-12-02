import { useEffect, useRef } from 'react'
import { type ApiClient } from '@/api'
import { formatDateTime } from '@/lib/format'
import { toPlainLabel } from '@/lib/plain-label'
import { Button } from '@/components/ui/button'
import { ConfirmDialog } from '@/components/confirm-dialog'
import { ForbiddenPanel } from '@/components/forbidden-panel'
import { shortId } from '@/features/audit-log/lib/format'
import {
  useUpdateBugReportMutation,
  type BugReportDetail,
  type BugReportStatus,
} from '../api/queries'
import { bugReportActionError, type BugReportActionAlert } from '../data/errors'

/** What the user saw when they opened the dialog; later refetches never change it. */
export type StatusSnapshot = {
  etag: string | null
  status: BugReportStatus
  id: string
  appKey: string
  createdAt: string
}

/** Error slot of a confirm dialog: 403 inline panel, or fixed copy (+ Reload when stale). */
export function DialogFailure({
  failure,
  onReload,
}: {
  failure: BugReportActionAlert
  onReload: () => void
}) {
  const reloadRef = useRef<HTMLButtonElement>(null)
  const stale = failure.kind === 'stale'
  useEffect(() => {
    if (stale) reloadRef.current?.focus()
  }, [stale])
  if (failure.kind === 'forbidden')
    return <ForbiddenPanel variant='inline' copy={failure.copy} />
  return (
    <div role='alert' className='space-y-2 text-sm text-destructive'>
      <p>{failure.text}</p>
      {stale && (
        <Button
          ref={reloadRef}
          size='sm'
          variant='outline'
          type='button'
          onClick={onReload}
        >
          Reload
        </Button>
      )}
    </div>
  )
}

type Props = {
  snapshot: StatusSnapshot
  onClose: () => void
  api: ApiClient
  reload: () => Promise<BugReportDetail | undefined>
  announce: (text: string) => void
}

// Mark done / reopen: PATCH /api/v1/bug-reports/{id} { status } with the ETag
// captured when the dialog opened. Never optimistic (R9).
export function BugReportStatusDialog({
  snapshot,
  onClose,
  api,
  reload,
  announce,
}: Props) {
  const done = snapshot.status === 'open'
  const short = shortId(snapshot.id)
  const mutation = useUpdateBugReportMutation(snapshot.id, api, {
    onSuccess: () =>
      announce(`Bug report ${short} ${done ? 'marked done' : 'reopened'}.`),
  })
  const inFlight = useRef(false)

  const handleConfirm = () => {
    if (inFlight.current) return
    inFlight.current = true
    mutation.mutate(
      {
        etag: snapshot.etag,
        body: { status: done ? 'done' : 'open' },
      },
      {
        onSuccess: onClose,
        onSettled: () => {
          inFlight.current = false
        },
      }
    )
  }

  const handleOpenChange = (next: boolean) => {
    if (next || mutation.isPending) return
    mutation.reset()
    onClose()
  }

  const handleReload = async () => {
    const fresh = await reload()
    if (!fresh) return
    mutation.reset()
    onClose()
    announce(`Bug report ${short} reloaded.`)
  }

  const where = `${toPlainLabel(snapshot.appKey)}, reported ${formatDateTime(snapshot.createdAt)}.`

  return (
    <ConfirmDialog
      open
      onOpenChange={handleOpenChange}
      handleConfirm={handleConfirm}
      isLoading={mutation.isPending}
      pendingText={done ? 'Marking done…' : 'Reopening…'}
      title={
        done
          ? `Mark bug report ${short} as done?`
          : `Reopen bug report ${short}?`
      }
      desc={
        <p>
          {where}{' '}
          {done
            ? 'The status changes to done and you are recorded as the handler. To add a resolution note, save it separately.'
            : 'The status returns to open. The handler is cleared and the note is kept.'}
        </p>
      }
      confirmText={done ? 'Mark done' : 'Reopen'}
      error={
        mutation.isError ? (
          <DialogFailure
            failure={bugReportActionError(mutation.error, 'status')}
            onReload={() => void handleReload()}
          />
        ) : undefined
      }
    />
  )
}
