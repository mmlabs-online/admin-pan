import { useRef, useState } from 'react'
import { type ApiClient } from '@/api'
import { Button } from '@/components/ui/button'
import { Can } from '@/components/permissions/can'
import { type BugReportDetail, type BugReportRead } from '../api/queries'
import { MISSING_ETAG_TEXT } from '../data/errors'
import { BugReportStatusBadge } from './bug-report-status-badge'
import {
  BugReportStatusDialog,
  type StatusSnapshot,
} from './bug-report-status-dialog'

export const MISSING_ETAG_ID = 'bug-report-missing-etag'
export const EDITING_ID = 'bug-report-editing-reason'

type Props = {
  report: BugReportRead
  etag: string | null
  api: ApiClient
  /** A write is in flight for this report. */
  mutating: boolean
  /** The note editor is open. */
  editing: boolean
  reload: () => Promise<BugReportDetail | undefined>
  announce: (text: string) => void
}

/** Status badge, the one Mark done / Reopen button and the reasons it is disabled. */
export function BugReportActions({
  report,
  etag,
  api,
  mutating,
  editing,
  reload,
  announce,
}: Props) {
  const [snapshot, setSnapshot] = useState<StatusSnapshot | null>(null)
  const buttonRef = useRef<HTMLButtonElement>(null)
  const open = report.status === 'open'

  const start = () => {
    announce('')
    setSnapshot({
      etag,
      status: report.status,
      id: report.id,
      appKey: report.app_key,
      createdAt: report.created_at,
    })
  }

  return (
    <div className='space-y-2'>
      <div className='flex items-center justify-between gap-2'>
        <BugReportStatusBadge status={report.status} />
        <Can
          action={open ? 'bugReports.markDone' : 'bugReports.reopen'}
          disable
        >
          {({ disabled, describedBy }) => (
            <Button
              ref={buttonRef}
              size='sm'
              variant='outline'
              disabled={disabled || !etag || mutating || editing}
              aria-describedby={
                [describedBy, !etag && MISSING_ETAG_ID, editing && EDITING_ID]
                  .filter(Boolean)
                  .join(' ') || undefined
              }
              onClick={start}
            >
              {open ? 'Mark done' : 'Reopen'}
            </Button>
          )}
        </Can>
      </div>
      {!etag && (
        <div className='flex items-center gap-2 text-sm text-muted-foreground'>
          <p id={MISSING_ETAG_ID}>{MISSING_ETAG_TEXT}</p>
          <Button size='sm' variant='outline' onClick={() => void reload()}>
            Reload
          </Button>
        </div>
      )}
      {editing && (
        <p id={EDITING_ID} className='text-sm text-muted-foreground'>
          Save or cancel the note first.
        </p>
      )}
      {snapshot && (
        <BugReportStatusDialog
          snapshot={snapshot}
          api={api}
          reload={reload}
          announce={announce}
          onClose={() => {
            setSnapshot(null)
            // The button may still be disabled while Radix restores focus.
            setTimeout(() => buttonRef.current?.focus(), 0)
          }}
        />
      )}
    </div>
  )
}
