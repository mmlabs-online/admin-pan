import { useId, useState } from 'react'
import { Cross2Icon } from '@radix-ui/react-icons'
import { type NavigateFn } from '@/hooks/use-table-url-state'
import { Button } from '@/components/ui/button'
import { Label } from '@/components/ui/label'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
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
import { FILTER_KEYS, type ReleasesSearch } from '../data/search'

type Props = {
  search: Partial<ReleasesSearch>
  navigate: NavigateFn
}

const RANGE_ERROR = 'Start date must be on or before the end date.'

const environmentOptions = [
  { label: 'Production', value: 'production' },
  { label: 'Staging', value: 'staging' },
]
const statusOptions = [
  { label: 'Pending', value: 'pending' },
  { label: 'Deployed', value: 'deployed' },
  { label: 'Failed', value: 'failed' },
]

export function ReleasesFilters({ search, navigate }: Props) {
  // Bumped by Reset so the text input drops any invalid text it still holds.
  const [resetCount, setResetCount] = useState(0)
  const rangeErrorId = useId()
  const sortId = useId()
  const inverted = isRangeInverted(search.from, search.to)

  // Every filter or sort change goes back to page 1.
  const setKey = (key: keyof ReleasesSearch, value: string | undefined) =>
    navigate({
      search: (prev) => ({ ...prev, page: undefined, [key]: value }),
    })

  const isFiltered = FILTER_KEYS.some((k) => search[k] !== undefined)

  // Reset keeps the sort.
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
      aria-label='Filter releases'
      className='flex flex-wrap items-start gap-3'
    >
      <TextFilter
        key={`app-${resetCount}`}
        label='App key'
        value={search.app}
        valid={(v) => APP_KEY_PATTERN.test(v)}
        error='Use a lowercase app key such as "admin".'
        onCommit={(v) => setKey('app', v)}
      />
      <EnumFilter
        label='Environment'
        value={search.environment}
        options={environmentOptions}
        onChange={(v) => setKey('environment', v)}
      />
      <EnumFilter
        label='Status'
        value={search.status}
        options={statusOptions}
        onChange={(v) => setKey('status', v)}
      />
      <div className='flex flex-col gap-1'>
        <div className='flex flex-wrap items-end gap-2'>
          <DateFilter
            label='From'
            value={search.from}
            describedBy={inverted ? rangeErrorId : undefined}
            onChange={(d) => setKey('from', d && formatDay(d))}
          />
          <DateFilter
            label='To'
            value={search.to}
            describedBy={inverted ? rangeErrorId : undefined}
            onChange={(d) => setKey('to', d && formatDay(d))}
          />
        </div>
        <p className='text-xs text-muted-foreground'>
          Created date. Dates use your time zone: {localZoneLabel()}. The end
          date is included.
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
      <div className='flex flex-col gap-1'>
        <Label htmlFor={sortId} className='text-xs'>
          Sort by
        </Label>
        <Select
          value={search.sort ?? 'created_at'}
          onValueChange={(v) =>
            setKey('sort', v === 'deployed_at' ? v : undefined)
          }
        >
          <SelectTrigger id={sortId} size='sm' className='w-48'>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value='created_at'>Created (newest first)</SelectItem>
            <SelectItem value='deployed_at'>Deployed (latest first)</SelectItem>
          </SelectContent>
        </Select>
        {search.sort === 'deployed_at' && (
          <p className='text-xs text-muted-foreground'>
            Releases that are not deployed are listed last.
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
