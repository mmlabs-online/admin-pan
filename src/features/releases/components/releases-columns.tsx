import { type ColumnDef } from '@tanstack/react-table'
import { formatDateTime, formatNumber } from '@/lib/format'
import { type ReleaseSummary } from '../api/queries'
import { environmentLabel, migrationsLabel } from '../data/format'
import { ReleaseStatusBadge } from './release-status-badge'
import { VersionButton, type OpenRelease } from './version-button'

export function getReleasesColumns(
  onOpen: OpenRelease
): ColumnDef<ReleaseSummary>[] {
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
    { accessorKey: 'app_key', header: 'App' },
    {
      accessorKey: 'environment',
      header: 'Environment',
      cell: ({ row }) => environmentLabel(row.original.environment),
    },
    {
      id: 'version',
      header: 'Version',
      cell: ({ row }) => <VersionButton row={row.original} onOpen={onOpen} />,
    },
    {
      accessorKey: 'status',
      header: 'Status',
      cell: ({ row }) => <ReleaseStatusBadge status={row.original.status} />,
    },
    {
      accessorKey: 'deployed_at',
      header: 'Deployed',
      cell: ({ row }) =>
        row.original.deployed_at ? (
          <time
            dateTime={row.original.deployed_at}
            className='text-xs text-nowrap'
          >
            {formatDateTime(row.original.deployed_at)}
          </time>
        ) : (
          <span className='text-muted-foreground'>Not deployed</span>
        ),
    },
    {
      accessorKey: 'changes_count',
      header: 'Changes',
      cell: ({ row }) => formatNumber(row.original.changes_count),
    },
    {
      accessorKey: 'has_migrations',
      header: 'Migrations',
      cell: ({ row }) => migrationsLabel(row.original.has_migrations),
    },
  ]
}
