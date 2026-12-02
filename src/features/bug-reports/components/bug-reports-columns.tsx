import { type ColumnDef } from '@tanstack/react-table'
import { type components } from '@/api'
import { formatDateTime } from '@/lib/format'
import { toPlainLabel } from '@/lib/plain-label'
import { shortId } from '@/features/audit-log/lib/format'
import { BugReportStatusBadge } from './bug-report-status-badge'
import { ReleaseMatchLabel } from './release-match-label'

export type BugReportRow = components['schemas']['BugReportListItem']

const dash = <span className='text-muted-foreground'>—</span>

export function getBugReportsColumns(
  onOpen: (row: BugReportRow) => void,
  setOpener: (id: string, el: HTMLButtonElement | null) => void
): ColumnDef<BugReportRow>[] {
  return [
    {
      accessorKey: 'created_at',
      header: 'Created',
      cell: ({ row }) => (
        <time
          dateTime={row.original.created_at}
          className='text-xs text-nowrap'
        >
          {formatDateTime(row.original.created_at)}
        </time>
      ),
    },
    {
      accessorKey: 'app_key',
      header: 'App',
      cell: ({ row }) => row.original.app_key,
    },
    {
      id: 'description',
      header: 'Description',
      cell: ({ row }) => (
        <button
          type='button'
          ref={(el) => setOpener(row.original.id, el)}
          dir='auto'
          className='block max-w-80 truncate rounded-sm text-start underline-offset-4 hover:underline focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none'
          onClick={() => onOpen(row.original)}
        >
          {toPlainLabel(row.original.description_preview)}
        </button>
      ),
    },
    {
      id: 'reporter',
      header: 'Reporter',
      cell: ({ row }) => {
        const { display_name, id } = row.original.reporter
        const name = display_name ? toPlainLabel(display_name) : ''
        return name ? (
          <bdi>{name}</bdi>
        ) : (
          <code className='text-xs'>
            {shortId(id)}
            <span className='sr-only'> user</span>
          </code>
        )
      },
    },
    {
      accessorKey: 'status',
      header: 'Status',
      cell: ({ row }) => <BugReportStatusBadge status={row.original.status} />,
    },
    {
      accessorKey: 'app_version',
      header: 'App version',
      cell: ({ row }) => {
        const v = row.original.app_version
          ? toPlainLabel(row.original.app_version)
          : ''
        return v ? <bdi>{v}</bdi> : dash
      },
    },
    {
      id: 'release',
      header: 'Release',
      cell: ({ row }) => (
        <ReleaseMatchLabel
          releaseMatch={row.original.release_match}
          release={row.original.release}
        />
      ),
    },
  ]
}
