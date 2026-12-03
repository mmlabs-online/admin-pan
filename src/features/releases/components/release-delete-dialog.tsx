import { useRef } from 'react'
import { type ApiClient } from '@/api'
import { toast } from 'sonner'
import { toPlainLabel } from '@/lib/plain-label'
import { ConfirmDialog } from '@/components/confirm-dialog'
import { ForbiddenPanel } from '@/components/forbidden-panel'
import { useDeleteReleaseMutation } from '../api/queries'
import { releaseDeleteError } from '../data/errors'
import { environmentLabel } from '../data/format'

/** The release as it was when the dialog opened (a snapshot, not live data). */
export type ReleaseDeleteTarget = {
  id: string
  app_key: string
  environment: string
  version: string
}

type Props = {
  target: ReleaseDeleteTarget
  open: boolean
  onOpenChange: (open: boolean) => void
  /** The release is gone (deleted now, or already). */
  onDeleted: () => void
  /** Injected client (tests only). */
  api?: ApiClient
}

// DELETE /api/v1/releases/{release_id} — admin:*. Never optimistic (R9).
export function ReleaseDeleteDialog({
  target,
  open,
  onOpenChange,
  onDeleted,
  api,
}: Props) {
  const label = `${target.app_key} · ${environmentLabel(target.environment)} · ${toPlainLabel(target.version)}`
  const mutation = useDeleteReleaseMutation(api, {
    onSuccess: (result) =>
      result === 'already_deleted'
        ? toast.success('This release was already deleted.')
        : toast.success(`Release ${label} deleted.`),
  })
  const inFlight = useRef(false)

  const handleConfirm = () => {
    if (inFlight.current) return
    inFlight.current = true
    mutation.mutate(target.id, {
      onSuccess: () => onDeleted(),
      onSettled: () => {
        inFlight.current = false
      },
    })
  }

  const handleOpenChange = (next: boolean) => {
    if (!next && mutation.isPending) return
    if (!next) mutation.reset()
    onOpenChange(next)
  }

  const alert = mutation.isError ? releaseDeleteError(mutation.error) : null

  return (
    <ConfirmDialog
      open={open}
      onOpenChange={handleOpenChange}
      handleConfirm={handleConfirm}
      isLoading={mutation.isPending}
      pendingText='Deleting…'
      destructive
      title='Delete release?'
      desc={
        <p>
          Delete the release record{' '}
          <span className='font-bold break-all'>
            {target.app_key} · {environmentLabel(target.environment)} ·{' '}
            <bdi>{toPlainLabel(target.version)}</bdi>
          </span>
          ? This can&apos;t be undone. It removes the record only; nothing that
          is deployed changes. Linked bug reports lose their release link. A
          retried CI write may recreate this record.
        </p>
      }
      confirmText='Delete release'
      error={
        alert ? (
          alert.kind === 'forbidden' ? (
            <ForbiddenPanel variant='inline' copy={alert.copy} />
          ) : (
            <p role='alert' className='text-sm text-destructive'>
              {alert.text}
            </p>
          )
        ) : undefined
      }
    />
  )
}
