import { useEffect, useState } from 'react'
import { useIsMutating, useQuery, useQueryClient } from '@tanstack/react-query'
import { getApi, isApiError, type ApiClient, type components } from '@/api'
import { formatDateTime } from '@/lib/format'
import { toPlainLabel, toPlainText } from '@/lib/plain-label'
import { queryView } from '@/lib/query-view'
import { safeExternalHref } from '@/lib/safe-external-href'
import { Button } from '@/components/ui/button'
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from '@/components/ui/sheet'
import { ForbiddenPanel } from '@/components/forbidden-panel'
import { shortId } from '@/features/audit-log/lib/format'
import {
  bugReportQueryOptions,
  bugReportsKeys,
  type BugReportDetail,
} from '../api/queries'
import { BugReportActions } from './bug-report-actions'
import { BugReportAttachments } from './bug-report-attachments'
import { BugReportNote } from './bug-report-note'
import { BugReportStatusBadge } from './bug-report-status-badge'
import { ReleaseMatchLabel } from './release-match-label'
import { useNoteEditSession, type NoteSession } from './use-note-edit-session'

type Report = components['schemas']['BugReportRead']
type Release = components['schemas']['ReleaseSummary']

type Props = {
  reportId: string
  onClose: () => void
  onCloseAutoFocus?: (e: Event) => void
  /** Injected client (tests only). */
  api?: ApiClient
}

export function BugReportDetailSheet({
  reportId,
  onClose,
  onCloseAutoFocus,
  api = getApi(),
}: Props) {
  const queryClient = useQueryClient()
  const q = useQuery(bugReportQueryOptions(reportId, api))
  const view = queryView(q)
  const gone = view.status === 'error' && isApiError(view.error, 404)

  // The report is gone: drop its row from the list.
  useEffect(() => {
    if (gone)
      void queryClient.invalidateQueries({ queryKey: bugReportsKeys.lists() })
  }, [gone, queryClient])

  const detail = view.status === 'success' ? view.data : null
  const report = detail?.report ?? null
  const mutating =
    useIsMutating({ mutationKey: bugReportsKeys.update(reportId) }) > 0
  const session = useNoteEditSession(detail?.etag, mutating)
  const [announcement, setAnnouncement] = useState('')
  const reload = async (): Promise<BugReportDetail | undefined> => {
    const r = await q.refetch()
    return r.isError ? undefined : r.data
  }

  return (
    <Sheet open onOpenChange={(open) => !open && onClose()}>
      <SheetContent
        className='w-full overflow-y-auto sm:max-w-xl'
        onCloseAutoFocus={onCloseAutoFocus}
        // A dirty note draft is not lost to a stray Escape or click.
        onEscapeKeyDown={(e) => session.dirty && e.preventDefault()}
        onInteractOutside={(e) => session.dirty && e.preventDefault()}
      >
        <SheetHeader className='pe-10'>
          <SheetTitle>Bug report {shortId(reportId)}</SheetTitle>
          <SheetDescription>
            {report
              ? `${report.app_key} · ${formatDateTime(report.created_at)}`
              : 'Details of one bug report.'}
          </SheetDescription>
        </SheetHeader>
        <div className='px-4 pb-6'>
          <p role='status' aria-live='polite' className='mb-2 text-sm'>
            {announcement}
          </p>
          {view.status === 'forbidden' ? (
            <ForbiddenPanel
              variant='inline'
              copy={view.copy}
              onRetry={() => void q.refetch()}
            />
          ) : gone ? (
            <p role='alert'>This bug report no longer exists.</p>
          ) : view.status === 'error' ? (
            <div role='alert' className='space-y-2'>
              <p>Couldn&apos;t load this bug report.</p>
              <Button size='sm' onClick={() => void q.refetch()}>
                Retry
              </Button>
            </div>
          ) : detail ? (
            <DetailBody
              report={detail.report}
              etag={detail.etag}
              api={api}
              session={session}
              mutating={mutating}
              reload={reload}
              announce={setAnnouncement}
            />
          ) : (
            <p role='status' aria-busy='true'>
              Loading bug report…
            </p>
          )}
        </div>
      </SheetContent>
    </Sheet>
  )
}

function Field({
  label,
  children,
}: {
  label: string
  children: React.ReactNode
}) {
  return (
    <div className='grid grid-cols-3 gap-2 py-1.5'>
      <dt className='text-sm text-muted-foreground'>{label}</dt>
      <dd className='col-span-2 text-sm break-words'>{children}</dd>
    </div>
  )
}

const muted = (text: string) => (
  <span className='text-muted-foreground'>{text}</span>
)

/** Link only after the http(s) scheme check (R6); otherwise plain text. */
function SafeLink({ raw, hint }: { raw: string | null; hint?: string }) {
  if (!raw) return muted('None')
  const safe = safeExternalHref(raw)
  if (!safe) return <bdi>{toPlainLabel(raw)}</bdi>
  return (
    <>
      <a
        href={safe.href}
        target='_blank'
        rel='noopener noreferrer'
        referrerPolicy='no-referrer'
        className='break-all underline underline-offset-4'
      >
        {safe.href}
      </a>
      {hint && <span className='text-muted-foreground'> {hint}</span>}
    </>
  )
}

function attachmentsText(n: number) {
  return n === 0 ? muted('None') : n === 1 ? '1 image' : `${n} images`
}

function ReleaseFields({ release }: { release: Release }) {
  return (
    <div className='mt-1 space-y-0.5 text-xs text-muted-foreground'>
      <p>Status: {release.status}</p>
      {release.deployed_at && (
        <p>Deployed: {formatDateTime(release.deployed_at)}</p>
      )}
      {release.git_sha && (
        <p>
          Commit: <code>{toPlainLabel(release.git_sha).slice(0, 12)}</code>
        </p>
      )}
      {release.deployment_pr && (
        <p>
          Deployment PR: <SafeLink raw={release.deployment_pr} />
        </p>
      )}
      {release.deploy_run_url && (
        <p>
          Deploy run: <SafeLink raw={release.deploy_run_url} />
        </p>
      )}
    </div>
  )
}

type BodyProps = {
  report: Report
  etag: string | null
  api: ApiClient
  session: NoteSession
  mutating: boolean
  reload: () => Promise<BugReportDetail | undefined>
  announce: (text: string) => void
}

function DetailBody({
  report,
  etag,
  api,
  session,
  mutating,
  reload,
  announce,
}: BodyProps) {
  const { reporter, handler } = report
  const reporterName = reporter.display_name
    ? toPlainLabel(reporter.display_name)
    : ''
  const handlerName = handler?.display_name
    ? toPlainLabel(handler.display_name)
    : ''

  return (
    <div className='flex flex-col gap-6'>
      <BugReportActions
        report={report}
        etag={etag}
        api={api}
        mutating={mutating}
        editing={session.editing}
        reload={reload}
        announce={announce}
      />
      <dl>
        <Field label='Status'>
          <BugReportStatusBadge status={report.status} />
        </Field>
        <Field label='Report ID'>
          <code className='text-xs break-all'>{report.id}</code>
        </Field>
        <Field label='App'>{report.app_key}</Field>
        <Field label='Reporter'>
          {reporterName ? <bdi>{reporterName}</bdi> : muted('Unnamed user')}
          <div>
            <bdi>{reporter.email}</bdi>
          </div>
          <code className='text-xs break-all'>{reporter.id}</code>
        </Field>
        <Field label='Organization ID'>
          {report.org_id ? (
            <code className='text-xs break-all'>{report.org_id}</code>
          ) : (
            muted('None')
          )}
        </Field>
        <Field label='Created'>{formatDateTime(report.created_at)}</Field>
        <Field label='Updated'>{formatDateTime(report.updated_at)}</Field>
        <Field label='App version'>
          {report.app_version && toPlainLabel(report.app_version) ? (
            <bdi>{toPlainLabel(report.app_version)}</bdi>
          ) : (
            muted('Not reported')
          )}
        </Field>
        <Field label='Release'>
          <ReleaseMatchLabel
            releaseMatch={report.release_match}
            release={report.release}
            full
          />
          {report.release && <ReleaseFields release={report.release} />}
        </Field>
        <Field label='Page URL'>
          <SafeLink
            raw={report.page_url}
            hint='(opens a page reported by the app)'
          />
        </Field>
        <Field label='User agent'>
          {report.user_agent ? (
            <code className='text-xs break-all'>
              {toPlainLabel(report.user_agent)}
            </code>
          ) : (
            muted('None')
          )}
        </Field>
        <Field label='Handler'>
          {report.status === 'open' ? (
            muted('Not handled')
          ) : handler ? (
            <>
              {handlerName ? <bdi>{handlerName}</bdi> : muted('Unnamed user')}
              {report.handled_at && (
                <div className='text-xs text-muted-foreground'>
                  {formatDateTime(report.handled_at)}
                </div>
              )}
            </>
          ) : (
            muted('Unknown (account deleted)')
          )}
        </Field>
        <Field label='Attachments'>
          {attachmentsText((report.attachments ?? []).length)}
        </Field>
      </dl>

      <section className='space-y-2'>
        <h3 className='font-semibold'>Description</h3>
        <p dir='auto' className='text-sm break-words whitespace-pre-wrap'>
          {toPlainText(report.description)}
        </p>
      </section>

      {(report.attachments ?? []).length > 0 && (
        <BugReportAttachments
          key={report.id}
          reportId={report.id}
          attachments={report.attachments ?? []}
          api={api}
        />
      )}

      <BugReportNote
        report={report}
        etag={etag}
        api={api}
        session={session}
        mutating={mutating}
        reload={reload}
        announce={announce}
      />
    </div>
  )
}
