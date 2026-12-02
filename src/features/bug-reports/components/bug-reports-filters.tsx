import { useId, useState } from 'react'
import { z } from 'zod'
import { Cross2Icon } from '@radix-ui/react-icons'
import { type NavigateFn } from '@/hooks/use-table-url-state'
import { Button } from '@/components/ui/button'
import { APP_KEY_PATTERN } from '@/features/apps/data/app-schema'
import {
  DateFilter,
  EnumFilter,
  TextFilter,
} from '@/features/audit-log/components/audit-log-filters'
import {
  formatDay,
  isRangeInverted,
  localZoneLabel,
} from '@/features/audit-log/lib/format'
import { FILTER_KEYS, type BugReportsSearch } from '../data/search'

type Props = {
  search: Partial<BugReportsSearch>
  navigate: NavigateFn
  /** Version of the filtered release when a loaded row shows it. */
  releaseHint?: string
}

const RANGE_ERROR = 'Start date must be on or before the end date.'
const isUuid = (v: string) => z.guid().safeParse(v).success

const statusOptions = [
  { label: 'Open', value: 'open' },
  { label: 'Done', value: 'done' },
]

export function BugReportsFilters({ search, navigate, releaseHint }: Props) {
  // Bumped by Reset so the text inputs drop any invalid text they still hold.
  const [resetCount, setResetCount] = useState(0)
  const rangeErrorId = useId()
  const inverted = isRangeInverted(search.from, search.to)

  // Every filter change goes back to page 1.
  const setFilter = (key: keyof BugReportsSearch, value: string | undefined) =>
    navigate({
      search: (prev) => ({ ...prev, page: undefined, [key]: value }),
    })

  const isFiltered = FILTER_KEYS.some((k) => search[k] !== undefined)

  const reset = () => {
    setResetCount((n) => n + 1)
    navigate({
      search: (prev) => ({
        ...prev,
        page: undefined,
        ...Object.fromEntries(FILTER_KEYS.map((k) => [k, undefined])),
      }),
    })
  }

  return (
    <div
      role='search'
      aria-label='Filter bug reports'
      className='flex flex-wrap items-start gap-3'
    >
      <TextFilter
        key={`app-${resetCount}`}
        label='App key'
        value={search.app}
        valid={(v) => APP_KEY_PATTERN.test(v)}
        error='Use a lowercase app key such as "admin".'
        onCommit={(v) => setFilter('app', v)}
      />
      <EnumFilter
        label='Status'
        value={search.status}
        options={statusOptions}
        onChange={(v) => setFilter('status', v)}
      />
      <div className='flex flex-col gap-1'>
        <TextFilter
          key={`release-${resetCount}`}
          label='Release ID'
          value={search.release}
          valid={isUuid}
          error='Enter a release ID (UUID).'
          onCommit={(v) => setFilter('release', v)}
        />
        {releaseHint && (
          <p className='text-xs text-muted-foreground'>
            Release <bdi>{releaseHint}</bdi>
          </p>
        )}
      </div>
      <div className='flex flex-col gap-1'>
        <div className='flex flex-wrap items-end gap-2'>
          <DateFilter
            label='From'
            value={search.from}
            describedBy={inverted ? rangeErrorId : undefined}
            onChange={(d) => setFilter('from', d && formatDay(d))}
          />
          <DateFilter
            label='To'
            value={search.to}
            describedBy={inverted ? rangeErrorId : undefined}
            onChange={(d) => setFilter('to', d && formatDay(d))}
          />
        </div>
        <p className='text-xs text-muted-foreground'>
          Dates use your time zone: {localZoneLabel()}. The end date is
          included.
        </p>
        {inverted && (
          <p
            id={rangeErrorId}
            role='alert'
            className='text-xs text-destructive'
          >
            {RANGE_ERROR}
          </p>
        )}
      </div>
      {isFiltered && (
        <Button
          variant='ghost'
          onClick={reset}
          className='mt-5 h-8 px-2 lg:px-3'
        >
          Reset
          <Cross2Icon className='ms-2 h-4 w-4' aria-hidden='true' />
        </Button>
      )}
    </div>
  )
}
