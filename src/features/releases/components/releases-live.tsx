import { useQuery } from '@tanstack/react-query'
import { getApi, type ApiClient } from '@/api'
import { formatDateTime } from '@/lib/format'
import { queryView } from '@/lib/query-view'
import { Button } from '@/components/ui/button'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import { ForbiddenPanel } from '@/components/forbidden-panel'
import { releasesLiveQueryOptions, toReleasesLiveParams } from '../api/queries'
import { environmentLabel, shortSha } from '../data/format'
import { type ReleasesSearch } from '../data/search'
import { VersionButton, type OpenRelease } from './version-button'

type Props = {
  search: Partial<ReleasesSearch>
  onOpen: OpenRelease
  /** Injected client (tests only). */
  api?: ApiClient
}

/** The live release per app and environment, in the API's order (R1). */
export function ReleasesLive({ search, onOpen, api = getApi() }: Props) {
  const q = useQuery(
    releasesLiveQueryOptions(toReleasesLiveParams(search), api)
  )
  const view = queryView(q)
  const filtered = search.app !== undefined || search.environment !== undefined

  return (
    <section
      aria-labelledby='releases-live-heading'
      aria-busy={view.status === 'pending'}
      className='space-y-2'
    >
      <div>
        <h3 id='releases-live-heading' className='text-lg font-semibold'>
          Live now
        </h3>
        <p className='text-sm text-muted-foreground'>
          The deployed release with the latest deploy time, per app and
          environment. Follows the App and Environment filters; Status and dates
          do not apply.
        </p>
      </div>
      {view.status === 'forbidden' ? (
        <ForbiddenPanel
          variant='inline'
          copy={view.copy}
          onRetry={() => void q.refetch()}
        />
      ) : view.status === 'pending' ? (
        <p role='status'>Loading live releases…</p>
      ) : view.status === 'error' ? (
        <div role='alert' className='space-y-2'>
          <p>Couldn&apos;t load live releases.</p>
          <Button size='sm' onClick={() => void q.refetch()}>
            Retry
          </Button>
        </div>
      ) : view.data.items.length === 0 ? (
        <p className='text-sm'>
          {filtered
            ? 'No live release matches the app and environment filters.'
            : 'Nothing is live yet. No app has reported a deployed release.'}
        </p>
      ) : (
        <>
          <div className='overflow-hidden rounded-md border'>
            <Table aria-label='Live releases'>
              <TableHeader>
                <TableRow>
                  <TableHead>App</TableHead>
                  <TableHead>Environment</TableHead>
                  <TableHead>Version</TableHead>
                  <TableHead>Deployed</TableHead>
                  <TableHead>Commit</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {view.data.items.map((r) => {
                  const sha = shortSha(r.git_sha)
                  return (
                    <TableRow key={r.id}>
                      <TableCell>{r.app_key}</TableCell>
                      <TableCell>{environmentLabel(r.environment)}</TableCell>
                      <TableCell>
                        <VersionButton row={r} onOpen={onOpen} />
                      </TableCell>
                      <TableCell>
                        {r.deployed_at ? (
                          <time dateTime={r.deployed_at} className='text-xs'>
                            {formatDateTime(r.deployed_at)}
                          </time>
                        ) : (
                          <span className='text-muted-foreground'>
                            Not deployed
                          </span>
                        )}
                      </TableCell>
                      <TableCell>
                        {sha ? (
                          <code className='text-xs'>{sha}</code>
                        ) : (
                          <span className='text-muted-foreground'>Unknown</span>
                        )}
                      </TableCell>
                    </TableRow>
                  )
                })}
              </TableBody>
            </Table>
          </div>
          {view.data.total > view.data.items.length && (
            <p className='text-sm text-muted-foreground'>
              Showing the first {view.data.items.length} of {view.data.total}{' '}
              live releases. Filter by app to see the rest.
            </p>
          )}
        </>
      )}
    </section>
  )
}
