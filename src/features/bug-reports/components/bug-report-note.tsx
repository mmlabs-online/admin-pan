import { useId, useRef, useState } from 'react'
import { type ApiClient } from '@/api'
import { formatDateTime } from '@/lib/format'
import { toPlainLabel, toPlainText } from '@/lib/plain-label'
import { Button } from '@/components/ui/button'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { ConfirmDialog } from '@/components/confirm-dialog'
import { Can } from '@/components/permissions/can'
import { shortId } from '@/features/audit-log/lib/format'
import {
  useUpdateBugReportMutation,
  type BugReportDetail,
  type BugReportRead,
} from '../api/queries'
import { bugReportActionError } from '../data/errors'
import { NOTE_MAX, countChars, noteSchema } from '../data/note-schema'
import { MISSING_ETAG_ID } from './bug-report-actions'
import { DialogFailure } from './bug-report-status-dialog'
import { type NoteSession } from './use-note-edit-session'

type Props = {
  report: BugReportRead
  etag: string | null
  api: ApiClient
  session: NoteSession
  mutating: boolean
  reload: () => Promise<BugReportDetail | undefined>
  announce: (text: string) => void
}

const plain = (note: string | null) => (note ? toPlainText(note) : null)

export function BugReportNote({
  report,
  etag,
  api,
  session,
  mutating,
  reload,
  announce,
}: Props) {
  const id = useId()
  const editRef = useRef<HTMLButtonElement>(null)
  const areaRef = useRef<HTMLTextAreaElement>(null)
  const [clearEtag, setClearEtag] = useState<{ etag: string | null } | null>(
    null
  )
  const focusEdit = () => setTimeout(() => editRef.current?.focus(), 0)

  const mutation = useUpdateBugReportMutation(report.id, api, {
    onSuccess: (_data, vars) => {
      const cleared =
        'resolution_note' in vars.body && vars.body.resolution_note === null
      announce(cleared ? 'Note cleared.' : 'Note saved.')
      session.stop()
      focusEdit()
    },
  })

  const s = session.state
  const failure =
    mutation.isError && s ? bugReportActionError(mutation.error, 'note') : null
  const stale = !!s && (session.stale || failure?.kind === 'stale')

  const handleReload = async () => {
    const fresh = await reload()
    if (!fresh) return
    mutation.reset()
    session.rebase(fresh.etag, fresh.report.resolution_note)
    areaRef.current?.focus()
  }

  const save = (e: React.FormEvent) => {
    e.preventDefault()
    if (!s || stale || mutation.isPending) return
    const parsed = noteSchema.safeParse(s.draft)
    if (!parsed.success) {
      session.setFieldError(parsed.error.issues[0].message)
      areaRef.current?.focus()
      return
    }
    mutation.mutate(
      { etag: s.baseEtag, body: { resolution_note: parsed.data } },
      {
        onError: (error) => {
          if (bugReportActionError(error, 'note').kind === 'invalid')
            areaRef.current?.focus()
        },
      }
    )
  }

  const edit = () => {
    announce('')
    mutation.reset()
    session.start(etag, report.resolution_note)
    setTimeout(() => areaRef.current?.focus(), 0)
  }

  const cancel = () => {
    mutation.reset()
    session.stop()
    focusEdit()
  }

  const note = plain(report.resolution_note)

  return (
    <section className='space-y-2'>
      <h3 className='font-semibold'>Resolution note (staff only)</h3>
      {s ? (
        <form onSubmit={save} className='space-y-2' noValidate>
          <Label htmlFor={`${id}-note`}>Resolution note</Label>
          <Textarea
            id={`${id}-note`}
            ref={areaRef}
            dir='auto'
            value={s.draft}
            onChange={(e) => session.setDraft(e.target.value)}
            aria-invalid={
              !!(s.fieldError || failure?.kind === 'invalid') || undefined
            }
            aria-describedby={[
              `${id}-help`,
              `${id}-count`,
              (s.fieldError || failure?.kind === 'invalid') && `${id}-error`,
            ]
              .filter(Boolean)
              .join(' ')}
          />
          <p id={`${id}-help`} className='text-xs text-muted-foreground'>
            Staff only. Not shown to the reporter.
          </p>
          <p id={`${id}-count`} className='text-xs text-muted-foreground'>
            {countChars(s.draft.trim())} / {NOTE_MAX}
          </p>
          {(s.fieldError || failure?.kind === 'invalid') && (
            <p
              id={`${id}-error`}
              role='alert'
              className='text-sm text-destructive'
            >
              {s.fieldError ?? (failure?.kind === 'invalid' && failure.text)}
            </p>
          )}
          {session.stale && failure?.kind !== 'stale' ? (
            <div role='alert' className='space-y-2 text-sm text-destructive'>
              <p>
                This report changed since you started editing. Your draft is
                kept. Reload to see the latest saved note, then save again.
              </p>
              <Button
                type='button'
                size='sm'
                variant='outline'
                onClick={() => void handleReload()}
              >
                Reload
              </Button>
            </div>
          ) : (
            failure &&
            failure.kind !== 'invalid' && (
              <DialogFailure
                failure={failure}
                onReload={() => void handleReload()}
              />
            )
          )}
          {s.latest && s.draft.trim() !== (s.latest.note ?? '') && (
            <div className='rounded-md border p-2 text-sm'>
              <p className='font-medium'>Latest saved note</p>
              <p dir='auto' className='break-words whitespace-pre-wrap'>
                {plain(s.latest.note) ?? 'No note'}
              </p>
            </div>
          )}
          <div className='flex gap-2'>
            <Button
              type='submit'
              size='sm'
              disabled={
                s.draft.trim() === (s.baseNote ?? '') || mutating || stale
              }
            >
              Save note
            </Button>
            <Button
              type='button'
              size='sm'
              variant='outline'
              onClick={cancel}
              disabled={mutation.isPending}
            >
              Cancel
            </Button>
          </div>
        </form>
      ) : (
        <>
          {note ? (
            <p dir='auto' className='text-sm break-words whitespace-pre-wrap'>
              {note}
            </p>
          ) : (
            <p className='text-sm text-muted-foreground'>No note</p>
          )}
          <Can action='bugReports.editNote' disable>
            {({ disabled, describedBy }) => {
              const off = disabled || !etag || mutating
              const described =
                [describedBy, !etag && MISSING_ETAG_ID]
                  .filter(Boolean)
                  .join(' ') || undefined
              return (
                <div className='flex gap-2'>
                  <Button
                    ref={editRef}
                    size='sm'
                    variant='outline'
                    disabled={off}
                    aria-describedby={described}
                    onClick={edit}
                  >
                    {note ? 'Edit note' : 'Add note'}
                  </Button>
                  {note && (
                    <Button
                      size='sm'
                      variant='outline'
                      disabled={off}
                      aria-describedby={described}
                      onClick={() => {
                        announce('')
                        mutation.reset()
                        setClearEtag({ etag })
                      }}
                    >
                      Clear note
                    </Button>
                  )}
                </div>
              )
            }}
          </Can>
        </>
      )}
      {clearEtag && (
        <ClearNoteDialog
          report={report}
          etag={clearEtag.etag}
          mutation={mutation}
          reload={reload}
          onClose={() => {
            mutation.reset()
            setClearEtag(null)
            focusEdit()
          }}
        />
      )}
    </section>
  )
}

function ClearNoteDialog({
  report,
  etag,
  mutation,
  reload,
  onClose,
}: {
  report: BugReportRead
  etag: string | null
  mutation: ReturnType<typeof useUpdateBugReportMutation>
  reload: () => Promise<BugReportDetail | undefined>
  onClose: () => void
}) {
  const inFlight = useRef(false)
  const confirm = () => {
    if (inFlight.current) return
    inFlight.current = true
    mutation.mutate(
      { etag, body: { resolution_note: null } },
      {
        onSuccess: onClose,
        onSettled: () => {
          inFlight.current = false
        },
      }
    )
  }
  return (
    <ConfirmDialog
      open
      destructive
      onOpenChange={(next) => {
        if (!next && !mutation.isPending) onClose()
      }}
      handleConfirm={confirm}
      isLoading={mutation.isPending}
      pendingText='Clearing…'
      title={`Clear the resolution note of bug report ${shortId(report.id)}?`}
      desc={
        <p>
          {toPlainLabel(report.app_key)}, reported{' '}
          {formatDateTime(report.created_at)}. The note is removed for all
          staff. Status and handler do not change.
        </p>
      }
      confirmText='Clear note'
      error={
        mutation.isError ? (
          <DialogFailure
            failure={bugReportActionError(mutation.error, 'note')}
            onReload={() => void reload().then((fresh) => fresh && onClose())}
          />
        ) : undefined
      }
    />
  )
}
