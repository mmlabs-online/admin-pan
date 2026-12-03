import { useEffect, useRef, useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Link } from '@tanstack/react-router'
import { getApi, isApiError, type ApiClient } from '@/api'
import { formatDateTime } from '@/lib/format'
import { toPlainLabel } from '@/lib/plain-label'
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
import { Can } from '@/components/permissions/can'
import {
  releaseQueryOptions,
  releasesKeys,
  type StaffReleaseDetail,
} from '../api/queries'
import {
  createdViaLabel,
  environmentLabel,
  migrationsLabel,
  riskLabel,
} from '../data/format'
import {
  ReleaseDeleteDialog,
  type ReleaseDeleteTarget,
} from './release-delete-dialog'
import { ReleaseStatusBadge } from './release-status-badge'

type Props = {
  releaseId: string
  onClose: () => void
  /** The release was deleted (or already gone); the sheet should close. */
  onDeleted?: (id: string) => void
  onCloseAutoFocus?: (e: Event) => void
  /** Injected client (tests only). */
  api?: ApiClient
}

export function ReleaseDetailSheet({
  releaseId,
  onClose,
  onDeleted,
  onCloseAutoFocus,
  api = getApi(),
}: Props) {
  // Snapshot taken when the Delete button is clicked (not live data).
  const [confirm, setConfirm] = useState<ReleaseDeleteTarget | null>(null)
  const deleteButton = useRef<HTMLButtonElement>(null)
  const queryClient = useQueryClient()
  const q = useQuery(releaseQueryOptions(releaseId, api))
  const view = queryView(q)
  const gone = view.status === 'error' && isApiError(view.error, 404)

  // The release is gone: drop it from the list and the live view.
  useEffect(() => {
    if (gone) {
      void queryClient.invalidateQueries({ queryKey: releasesKeys.lists() })
      void queryClient.invalidateQueries({ queryKey: releasesKeys.lives() })
    }
  }, [gone, queryClient])

  const release = view.status === 'success' ? view.data : null

  return (
    <Sheet open onOpenChange={(open) => !open && onClose()}>
      <SheetContent
        className='w-full overflow-y-auto sm:max-w-xl'
        onCloseAutoFocus={onCloseAutoFocus}
      >
        <SheetHeader className='pe-10'>
          <SheetTitle>
            {release ? (
              <>
                Release <bdi>{toPlainLabel(release.version)}</bdi>
              </>
            ) : (
              'Release'
            )}
          </SheetTitle>
          <SheetDescription>
            {release
              ? `${release.app_key} · ${environmentLabel(release.environment)}`
              : 'Details of one release.'}
          </SheetDescription>
        </SheetHeader>
        <div className='px-4 pb-6'>
          {view.status === 'forbidden' ? (
            <ForbiddenPanel
              variant='inline'
              copy={view.copy}
              onRetry={() => void q.refetch()}
            />
          ) : gone ? (
            <p role='alert'>This release no longer exists.</p>
          ) : view.status === 'error' ? (
            <div role='alert' className='space-y-2'>
              <p>Couldn&apos;t load this release.</p>
              <Button size='sm' onClick={() => void q.refetch()}>
                Retry
              </Button>
            </div>
          ) : release ? (
            <DetailBody
              release={release}
              deleteButton={deleteButton}
              onDelete={() =>
                setConfirm({
                  id: release.id,
                  app_key: release.app_key,
                  environment: release.environment,
                  version: release.version,
                })
              }
            />
          ) : (
            <p role='status' aria-busy='true'>
              Loading release…
            </p>
          )}
        </div>
        {confirm && (
          <ReleaseDeleteDialog
            target={confirm}
            open
            api={api}
            onOpenChange={(open) => {
              if (open) return
              setConfirm(null)
              // Cancel: the dialog is gone, so focus goes back to its opener.
              setTimeout(() => deleteButton.current?.focus(), 0)
            }}
            onDeleted={() => {
              setConfirm(null)
              onDeleted?.(confirm.id)
            }}
          />
        )}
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

/** CI-supplied URL: a link only after the https scheme check (R6). */
function HttpsLink({ raw }: { raw: string | null }) {
  if (!raw) return muted('None')
  const safe = safeExternalHref(raw, { httpsOnly: true })
  if (!safe)
    return (
      <>
        <bdi>{toPlainLabel(raw)}</bdi> {muted('(not linked: not an https URL)')}
      </>
    )
  return (
    <a
      href={safe.href}
      target='_blank'
      rel='noopener noreferrer'
      referrerPolicy='no-referrer'
      className='break-all underline underline-offset-4'
    >
      {safe.href}
    </a>
  )
}

function BugReportCounts({ release }: { release: StaffReleaseDetail }) {
  const { open, done } = release.bug_reports
  const link = (status: 'open' | 'done', n: number) =>
    n > 0 ? (
      <Link
        to='/bug-reports'
        search={{ release: release.id, status }}
        className='underline underline-offset-4'
      >
        {n} {status}
      </Link>
    ) : (
      <span>
        {n} {status}
      </span>
    )
  return (
    <>
      {link('open', open)}
      {', '}
      {link('done', done)}
      {open + done > 0 && (
        <div>
          <Link
            to='/bug-reports'
            search={{ release: release.id }}
            className='underline underline-offset-4'
          >
            All linked bug reports
          </Link>
        </div>
      )}
      <p className='text-xs text-muted-foreground'>
        Includes reports linked by app version and inferred links.
      </p>
    </>
  )
}

function DetailBody({
  release,
  onDelete,
  deleteButton,
}: {
  release: StaffReleaseDetail
  deleteButton: React.Ref<HTMLButtonElement>
  onDelete: () => void
}) {
  return (
    <div className='flex flex-col gap-6'>
      <dl>
        <Field label='Status'>
          <ReleaseStatusBadge status={release.status} />
        </Field>
        <Field label='Release ID'>
          <code className='text-xs break-all'>{release.id}</code>
        </Field>
        <Field label='App'>{release.app_key}</Field>
        <Field label='Environment'>
          {environmentLabel(release.environment)}
        </Field>
        <Field label='Version'>
          <bdi>{toPlainLabel(release.version)}</bdi>
        </Field>
        <Field label='Commit'>
          {release.git_sha ? (
            <code className='text-xs break-all'>
              {toPlainLabel(release.git_sha)}
            </code>
          ) : (
            muted('Unknown (record created from a deploy report)')
          )}
        </Field>
        <Field label='Migrations'>
          {migrationsLabel(release.has_migrations)}
        </Field>
        <Field label='Created'>{formatDateTime(release.created_at)}</Field>
        <Field label='Updated'>{formatDateTime(release.updated_at)}</Field>
        <Field label='Deployed'>
          {release.deployed_at
            ? formatDateTime(release.deployed_at)
            : muted('Not deployed')}
        </Field>
        <Field label='Created via'>
          {createdViaLabel(release.created_via)}
        </Field>
        <Field label='Deployment PR'>
          <HttpsLink raw={release.deployment_pr} />
        </Field>
        <Field label='Deploy run'>
          <HttpsLink raw={release.deploy_run_url} />
        </Field>
        <Field label='Bug reports'>
          <BugReportCounts release={release} />
        </Field>
      </dl>

      <section aria-labelledby='release-images-heading' className='space-y-2'>
        <h3 id='release-images-heading' className='font-semibold'>
          Images
        </h3>
        {release.images.length === 0 ? (
          <p className='text-sm text-muted-foreground'>No images reported</p>
        ) : (
          <ul className='space-y-2 text-sm'>
            {release.images.map((img, i) => (
              <li key={i}>
                <bdi>{toPlainLabel(img.name)}</bdi>
                <div>
                  <code className='text-xs break-all'>
                    {toPlainLabel(img.digest)}
                  </code>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section aria-labelledby='release-changes-heading' className='space-y-2'>
        <h3 id='release-changes-heading' className='font-semibold'>
          Changes
        </h3>
        {release.changes.length === 0 ? (
          <p className='text-sm text-muted-foreground'>No changes reported</p>
        ) : (
          <ol className='space-y-3 text-sm'>
            {release.changes.map((c, i) => (
              <li key={i} className='space-y-0.5'>
                <span dir='auto'>{toPlainLabel(c.title)}</span>
                {c.ticket_id && (
                  <>
                    {' '}
                    <code className='text-xs'>{toPlainLabel(c.ticket_id)}</code>
                  </>
                )}
                {c.risk && (
                  <>
                    {' '}
                    <span className='text-xs text-muted-foreground'>
                      {riskLabel(c.risk)}
                    </span>
                  </>
                )}
                <div>
                  <HttpsLink raw={c.pr_url} />
                </div>
              </li>
            ))}
          </ol>
        )}
      </section>

      <Can action='releases.delete'>
        <div>
          <Button
            ref={deleteButton}
            variant='outline'
            className='text-destructive'
            onClick={onDelete}
          >
            Delete release
          </Button>
        </div>
      </Can>
    </div>
  )
}
