import { useEffect, useMemo, useRef } from 'react'
import { useQuery } from '@tanstack/react-query'
import {
  flexRender,
  getCoreRowModel,
  useReactTable,
} from '@tanstack/react-table'
import { getApi, isApiError, type ApiClient } from '@/api'
import { queryView } from '@/lib/query-view'
import { type NavigateFn, useTableUrlState } from '@/hooks/use-table-url-state'
import { Button } from '@/components/ui/button'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import { DataTablePagination } from '@/components/data-table'
import { ForbiddenPanel } from '@/components/forbidden-panel'
import { isRangeInverted } from '@/features/audit-log/lib/format'
import { bugReportsQueryOptions, toBugReportsListParams } from '../api/queries'
import { bugReportsSearchSchema, FILTER_KEYS } from '../data/search'
import { BugReportDetailSheet } from './bug-report-detail-sheet'
import { getBugReportsColumns } from './bug-reports-columns'
import { BugReportsFilters } from './bug-reports-filters'

type BugReportsTableProps = {
  search: Record<string, unknown>
  navigate: NavigateFn
  /** Injected client (tests only). */
  api?: ApiClient
}

export function BugReportsTable({
  search: rawSearch,
  navigate,
  api = getApi(),
}: BugReportsTableProps) {
  const openers = useRef(new Map<string, HTMLButtonElement>())
  const columns = useMemo(
    () =>
      getBugReportsColumns(
        (row) => navigate({ search: (prev) => ({ ...prev, report: row.id }) }),
        (id, el) => {
          if (el) openers.current.set(id, el)
          else openers.current.delete(id)
        }
      ),
    [navigate]
  )
  const search = useMemo(
    () => bugReportsSearchSchema.parse(rawSearch),
    [rawSearch]
  )

  // Paging only; the filters are plain URL keys handled by BugReportsFilters.
  const { pagination, onPaginationChange, ensurePageInRange } =
    useTableUrlState({
      search: rawSearch,
      navigate,
      pagination: { defaultPage: 1, defaultPageSize: 20 },
      globalFilter: { enabled: false },
    })

  const inverted = isRangeInverted(search.from, search.to)
  const params = toBugReportsListParams({
    ...search,
    page: pagination.pageIndex + 1,
    pageSize: pagination.pageSize,
  })
  const q = useQuery({
    ...bugReportsQueryOptions(params, api),
    enabled: !inverted,
  })
  const view = queryView(q)

  // eslint-disable-next-line react-hooks/incompatible-library
  const table = useReactTable({
    data: q.data?.items ?? [],
    columns,
    rowCount: q.data?.total ?? 0,
    manualPagination: true,
    manualFiltering: true,
    enableSorting: false,
    state: { pagination },
    getRowId: (row) => row.id,
    onPaginationChange,
    getCoreRowModel: getCoreRowModel(),
  })

  const pageCount = table.getPageCount()
  const settled = q.isSuccess && !q.isPlaceholderData
  useEffect(() => {
    if (settled) ensurePageInRange(pageCount)
  }, [settled, pageCount, ensurePageInRange])

  const resetFilters = () =>
    navigate({
      search: (prev) => ({
        ...prev,
        page: undefined,
        ...Object.fromEntries(FILTER_KEYS.map((k) => [k, undefined])),
      }),
    })

  if (view.status === 'forbidden')
    return (
      <ForbiddenPanel
        variant='page'
        copy={view.copy}
        onRetry={() => void q.refetch()}
      />
    )

  const filtered = FILTER_KEYS.some((k) => search[k] !== undefined)
  const rows = table.getRowModel().rows
  const emptyCopy = filtered
    ? 'No bug reports match these filters.'
    : 'No bug reports yet.'
  const rejected = view.status === 'error' && isApiError(view.error, 422)
  const status = inverted
    ? ''
    : view.status === 'pending'
      ? 'Loading bug reports…'
      : view.status === 'success'
        ? rows.length
          ? `${q.data?.total ?? 0} reports, page ${pagination.pageIndex + 1} of ${Math.max(pageCount, 1)}`
          : emptyCopy
        : ''
  const releaseHint = search.release
    ? q.data?.items.find((r) => r.release?.id === search.release)?.release
        ?.version
    : undefined

  return (
    <div className='flex flex-1 flex-col gap-4'>
      <BugReportsFilters
        search={search}
        navigate={navigate}
        releaseHint={releaseHint}
      />
      <p role='status' aria-live='polite' className='sr-only'>
        {status}
      </p>
      <div className='overflow-hidden rounded-md border'>
        <Table
          aria-label='Bug reports'
          aria-busy={view.status === 'pending' && !inverted}
        >
          <TableHeader>
            {table.getHeaderGroups().map((headerGroup) => (
              <TableRow key={headerGroup.id}>
                {headerGroup.headers.map((header) => (
                  <TableHead key={header.id} colSpan={header.colSpan}>
                    {header.isPlaceholder
                      ? null
                      : flexRender(
                          header.column.columnDef.header,
                          header.getContext()
                        )}
                  </TableHead>
                ))}
              </TableRow>
            ))}
          </TableHeader>
          <TableBody>
            {inverted ? (
              <MessageRow span={columns.length}>
                Fix the date range to load reports.
              </MessageRow>
            ) : view.status === 'pending' ? (
              <MessageRow span={columns.length}>
                Loading bug reports…
              </MessageRow>
            ) : view.status === 'error' ? (
              <MessageRow span={columns.length}>
                <div role='alert' className='space-y-2'>
                  {rejected ? (
                    <>
                      <p>The API rejected these filters.</p>
                      <Button size='sm' onClick={resetFilters}>
                        Reset
                      </Button>
                    </>
                  ) : (
                    <>
                      <p>Couldn&apos;t load bug reports.</p>
                      <Button size='sm' onClick={() => void q.refetch()}>
                        Retry
                      </Button>
                    </>
                  )}
                </div>
              </MessageRow>
            ) : rows.length ? (
              rows.map((row) => (
                <TableRow key={row.id}>
                  {row.getVisibleCells().map((cell) => (
                    <TableCell key={cell.id}>
                      {flexRender(
                        cell.column.columnDef.cell,
                        cell.getContext()
                      )}
                    </TableCell>
                  ))}
                </TableRow>
              ))
            ) : (
              <MessageRow span={columns.length}>
                <div className='space-y-2'>
                  <p>{emptyCopy}</p>
                  {filtered && (
                    <Button size='sm' variant='outline' onClick={resetFilters}>
                      Reset
                    </Button>
                  )}
                </div>
              </MessageRow>
            )}
          </TableBody>
        </Table>
      </div>
      <DataTablePagination table={table} className='mt-auto' />

      {search.report && (
        <BugReportDetailSheet
          reportId={search.report}
          api={api}
          onClose={() =>
            navigate({ search: (prev) => ({ ...prev, report: undefined }) })
          }
          onCloseAutoFocus={(e) => {
            const opener = openers.current.get(search.report!)
            if (opener) {
              e.preventDefault()
              opener.focus()
            }
          }}
        />
      )}
    </div>
  )
}

function MessageRow({
  span,
  children,
}: {
  span: number
  children: React.ReactNode
}) {
  return (
    <TableRow>
      <TableCell colSpan={span} className='h-24 text-center'>
        {children}
      </TableCell>
    </TableRow>
  )
}
