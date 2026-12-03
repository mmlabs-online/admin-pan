import { useEffect, useId, useRef, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { isApiError, type ApiClient, type components } from '@/api'
import { Check, ChevronsUpDown } from 'lucide-react'
import { SEARCH_DEBOUNCE_MS, SEARCH_MAX, toSearchTerm } from '@/lib/list-search'
import { toPlainLabel } from '@/lib/plain-label'
import { queryView } from '@/lib/query-view'
import { useDebouncedValue } from '@/hooks/use-debounced-value'
import { Button } from '@/components/ui/button'
import {
  Command,
  CommandInput,
  CommandItem,
  CommandList,
} from '@/components/ui/command'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@/components/ui/popover'
import { ForbiddenPanel } from '@/components/forbidden-panel'
import {
  PICKER_EMAIL_MAX_LENGTH,
  orgPickerQueryOptions,
  userPickerQueryOptions,
} from '../api/queries'
import { userLabel } from '../data/data'
import { type User } from '../data/schema'
import { UserStatusBadge } from './user-status-badge'

type Organization = components['schemas']['OrganizationRead']
const USER_SEARCH_REJECTED =
  "This email can't be searched. Enter the full address, up to 254 characters."
type Results<T> = { items: T[]; total: number }

type PickListProps<T extends { id: string }> = {
  label: string
  /** Plural noun for the empty state. */
  noun: string
  maxLength?: number
  /** Empty-state text; defaults to `No {noun} match.` */
  emptyText?: string
  /** Visible hint, linked to the search input. */
  hint?: string
  /** Fixed text for an error that has no Retry (null: generic error). */
  errorText?: (error: unknown) => string | null
  /** The submitted term (null until a search, cleared when the text changes). */
  term: string | null
  onTerm: (term: string | null) => void
  query: {
    data: Results<T> | undefined
    error: unknown
    isPending: boolean
    isPlaceholderData?: boolean
    refetch: () => unknown
  }
  selected: T | null
  onSelect: (row: T | null) => void
  describe: (row: T) => React.ReactNode
  /** Plain-text name for the row's Choose button. */
  rowName: (row: T) => string
  /** The chosen row as one line; defaults to `describe`. */
  summary?: (row: T) => React.ReactNode
  /** Visible reason this picker can't be used (permission denied). */
  unavailable?: string
  /** Visible validation error, linked to the search input. */
  error?: string | null
  inputRef?: React.RefObject<HTMLInputElement | null>
}

// Explicit selection (appsec F1, used by PickList / UserPicker): a search never picks anything. Results show
// only for the submitted term; typing clears the term and the selection, so a
// slow response for an old term can't be shown or chosen.
function PickList<T extends { id: string }>({
  label,
  noun,
  maxLength,
  emptyText,
  hint,
  errorText,
  term,
  onTerm,
  query: q,
  selected,
  onSelect,
  describe,
  rowName,
  summary = describe,
  unavailable,
  error,
  inputRef,
}: PickListProps<T>) {
  const inputId = useId()
  const reasonId = useId()
  const hintId = useId()
  const errorId = useId()
  const [text, setText] = useState('')
  const ownRef = useRef<HTMLInputElement>(null)
  const searchRef = inputRef ?? ownRef
  const changeRef = useRef<HTMLButtonElement>(null)
  const focusNext = useRef<'change' | 'input' | null>(null)
  // Never show data kept from a previous term (placeholder data).
  const view = queryView(
    q.isPlaceholderData ? { ...q, data: undefined, isPending: true } : q
  )
  useEffect(() => {
    if (focusNext.current === 'change') changeRef.current?.focus()
    else if (focusNext.current === 'input') searchRef.current?.focus()
    focusNext.current = null
  }, [selected, searchRef])
  const search = () => {
    const trimmed = text.trim()
    if (trimmed) onTerm(trimmed)
  }

  return (
    <div className='space-y-2'>
      <Label htmlFor={inputId}>{label}</Label>
      <div className='flex gap-2'>
        <Input
          id={inputId}
          ref={searchRef}
          value={text}
          aria-invalid={error ? true : undefined}
          aria-describedby={
            [hint && hintId, error && errorId, unavailable && reasonId]
              .filter(Boolean)
              .join(' ') || undefined
          }
          maxLength={maxLength}
          autoComplete='off'
          disabled={!!unavailable}
          onChange={(e) => {
            setText(e.target.value)
            onTerm(null)
            onSelect(null)
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault()
              search()
            }
          }}
        />
        <Button
          type='button'
          variant='outline'
          aria-disabled={!!unavailable || !text.trim()}
          aria-describedby={unavailable ? reasonId : undefined}
          className='aria-disabled:cursor-not-allowed aria-disabled:opacity-50'
          onClick={() => {
            if (!unavailable) search()
          }}
        >
          Search
        </Button>
      </div>
      {hint && (
        <p id={hintId} className='text-sm text-muted-foreground'>
          {hint}
        </p>
      )}
      {unavailable && (
        <p id={reasonId} className='text-sm text-muted-foreground'>
          {unavailable}
        </p>
      )}
      {error && (
        <p id={errorId} role='alert' className='text-sm text-destructive'>
          {error}
        </p>
      )}
      {selected ? (
        <p className='text-sm'>
          Selected: {summary(selected)}{' '}
          <Button
            type='button'
            variant='link'
            size='sm'
            className='h-auto p-0'
            ref={changeRef}
            onClick={() => {
              focusNext.current = 'input'
              onSelect(null)
            }}
          >
            Change
          </Button>
        </p>
      ) : (
        term !== null &&
        !unavailable &&
        (view.status === 'forbidden' ? (
          <ForbiddenPanel variant='inline' copy={view.copy} />
        ) : view.status === 'error' && errorText?.(q.error) ? (
          <p role='alert' className='text-sm text-destructive'>
            {errorText(q.error)}
          </p>
        ) : view.status === 'error' ? (
          <div role='alert' className='space-y-2 text-sm'>
            <p>Couldn&apos;t search.</p>
            <Button type='button' size='sm' onClick={() => void q.refetch()}>
              Retry
            </Button>
          </div>
        ) : view.status === 'pending' ? (
          <p role='status' className='text-sm text-muted-foreground'>
            Searching…
          </p>
        ) : view.data.items.length === 0 ? (
          <p role='status' className='text-sm text-muted-foreground'>
            {emptyText ?? `No ${noun} match.`}
          </p>
        ) : (
          <>
            <ul
              aria-label={`Matching ${noun}`}
              className='max-h-48 divide-y overflow-y-auto rounded-md border'
            >
              {view.data.items.map((row, index) => (
                <li key={row.id} className='flex items-start gap-2 px-3 py-2'>
                  <Button
                    type='button'
                    variant='outline'
                    size='sm'
                    aria-label={`Choose ${toPlainLabel(rowName(row)) || `${noun.replace(/s$/, '')} ${index + 1}`}`}
                    onClick={() => {
                      focusNext.current = 'change'
                      onSelect(row)
                    }}
                  >
                    Choose
                  </Button>
                  <span className='flex flex-wrap items-center gap-x-2 text-sm'>
                    {describe(row)}
                  </span>
                </li>
              ))}
            </ul>
            {view.data.total > view.data.items.length && (
              <p role='status' className='text-sm text-muted-foreground'>
                More than {view.data.items.length} {noun} match. Refine the
                search.
              </p>
            )}
          </>
        ))
      )}
    </div>
  )
}

const describeUser = (u: User) => (
  <>
    <bdi className='font-medium'>{u.email}</bdi>
    <bdi className='text-muted-foreground'>
      {u.display_name ?? 'No display name'}
    </bdi>
    <UserStatusBadge status={u.status} />
    <code className='text-xs text-muted-foreground'>{u.id.slice(0, 8)}</code>
  </>
)

/** Find one user by exact email (0 or 1 result, explicit choice). */
export function UserPicker({
  api,
  selected,
  onSelect,
  unavailable,
  error,
  inputRef,
}: {
  api: ApiClient
  selected: User | null
  onSelect: (user: User | null) => void
  unavailable?: string
  error?: string | null
  inputRef?: React.RefObject<HTMLInputElement | null>
}) {
  const [term, setTerm] = useState<string | null>(null)
  const query = useQuery({
    ...userPickerQueryOptions(term ?? '', api),
    enabled: term !== null && !unavailable,
  })
  return (
    <PickList
      label='Find a user by email'
      noun='users'
      maxLength={PICKER_EMAIL_MAX_LENGTH}
      hint='Enter the full email address.'
      emptyText='No account with this email.'
      errorText={(e) => (isApiError(e, 422) ? USER_SEARCH_REJECTED : null)}
      term={term}
      onTerm={setTerm}
      query={query}
      selected={selected}
      onSelect={onSelect}
      unavailable={unavailable}
      error={error}
      inputRef={inputRef}
      describe={describeUser}
      rowName={(u) => u.email}
      summary={(u) => (
        <>
          <bdi>{userLabel(u)}</bdi> (<bdi>{u.email}</bdi>)
        </>
      )}
    />
  )
}

/**
 * Pick one organization: searchable select, first active organization
 * pre-selected. Owner decision 2026-12-03 (PAN-049, option b): the F1
 * explicit-selection rule no longer applies to this picker. Mitigations: visible
 * default note, name+slug on the trigger and summary, active-only default, no
 * default after the user opened the list or after unknown_org.
 */
export function OrgPicker({
  api,
  selected,
  selectedIsDefault,
  autoSelectDefault,
  onSelect,
  unavailable,
  error,
  triggerRef,
}: {
  api: ApiClient
  selected: Organization | null
  selectedIsDefault: boolean
  /** Apply the default once, when nothing is selected yet. */
  autoSelectDefault: boolean
  onSelect: (org: Organization, how: 'default' | 'user') => void
  unavailable?: string
  error?: string | null
  triggerRef?: React.RefObject<HTMLButtonElement | null>
}) {
  const triggerId = useId()
  const labelId = useId()
  const valueId = useId()
  const noteId = useId()
  const errorId = useId()
  const reasonId = useId()
  const [open, setOpen] = useState(false)
  const [text, setText] = useState('')
  const touched = useRef(false)
  const applied = useRef(false)
  const term = toSearchTerm(useDebouncedValue(text, SEARCH_DEBOUNCE_MS))
  const query = useQuery({
    ...orgPickerQueryOptions(term, api),
    enabled: !unavailable,
  })
  // Never show data kept from a previous term (placeholder data).
  const view = queryView({
    data: query.isPlaceholderData ? undefined : query.data,
    error: query.error,
    isPending: query.isPending || query.isPlaceholderData,
  })
  const searching = toSearchTerm(text) !== term

  const stateMessage =
    !open || unavailable
      ? view.status === 'pending' && !selected && !unavailable
        ? 'Loading organizations'
        : ''
      : view.status === 'pending'
        ? searching
          ? 'Searching organizations'
          : 'Loading organizations'
        : view.status !== 'success'
          ? ''
          : searching
            ? 'Searching organizations'
            : view.data.items.length === 0
              ? 'No organizations match'
              : `${view.data.items.length} organizations. Use arrow keys.`
  const announcement =
    stateMessage ||
    (selected
      ? selectedIsDefault
        ? `${toPlainLabel(selected.name)} (${toPlainLabel(selected.slug)}) selected by default. Check it before granting.`
        : `Selected ${toPlainLabel(selected.name)} (${toPlainLabel(selected.slug)})`
      : '')

  const data = term === undefined ? query.data : undefined
  useEffect(() => {
    if (
      !autoSelectDefault ||
      selected !== null ||
      touched.current ||
      applied.current ||
      !data
    )
      return
    const first = data.items.find((o) => o.status === 'active')
    if (!first) return
    applied.current = true
    onSelect(first, 'default')
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoSelectDefault, selected, data])

  const loadFailed = !selected && !open && view.status !== 'success'
  const showInline = !unavailable && loadFailed
  const describedBy =
    [selectedIsDefault && noteId, error && errorId, unavailable && reasonId]
      .filter(Boolean)
      .join(' ') || undefined

  const retry = (
    <div role='alert' className='space-y-2 p-3 text-sm'>
      <p>Couldn&apos;t load organizations.</p>
      <Button type='button' size='sm' onClick={() => void query.refetch()}>
        Retry
      </Button>
    </div>
  )

  return (
    <div className='space-y-2'>
      <Label id={labelId} htmlFor={triggerId}>
        Organization
      </Label>
      <Popover
        modal
        open={open}
        onOpenChange={(next) => {
          setOpen(next)
          if (next) touched.current = true
          else setText('')
        }}
      >
        <PopoverTrigger asChild>
          <Button
            id={triggerId}
            ref={triggerRef}
            type='button'
            variant='outline'
            role='combobox'
            aria-expanded={open}
            aria-haspopup='listbox'
            aria-labelledby={`${labelId} ${valueId}`}
            aria-invalid={error ? true : undefined}
            aria-describedby={describedBy}
            disabled={!!unavailable}
            className='h-auto w-full justify-between text-left whitespace-normal'
          >
            <span id={valueId} className='flex flex-wrap gap-x-2'>
              {selected ? (
                <>
                  <bdi className='font-medium'>{selected.name}</bdi>
                  <bdi className='text-muted-foreground'>{selected.slug}</bdi>
                </>
              ) : (
                'Choose an organization'
              )}
            </span>
            <ChevronsUpDown className='size-4 shrink-0 opacity-50' />
          </Button>
        </PopoverTrigger>
        <PopoverContent
          align='start'
          className='w-(--radix-popover-trigger-width) min-w-72 p-0'
        >
          <Command shouldFilter={false} label='Search organizations'>
            <CommandInput
              aria-label='Search organizations'
              value={text}
              onValueChange={setText}
              maxLength={SEARCH_MAX}
            />
            {view.status === 'forbidden' ? (
              <div className='p-3'>
                <ForbiddenPanel variant='inline' copy={view.copy} />
              </div>
            ) : view.status === 'error' ? (
              retry
            ) : view.status === 'pending' ? (
              <p className='p-3 text-sm text-muted-foreground'>
                {searching ? 'Searching…' : 'Loading organizations…'}
              </p>
            ) : searching ? (
              <p className='p-3 text-sm text-muted-foreground'>Searching…</p>
            ) : view.data.items.length === 0 ? (
              <p className='p-3 text-sm text-muted-foreground'>
                No organizations match.
              </p>
            ) : (
              <>
                <CommandList label='Organizations' className='max-h-64'>
                  {view.data.items.map((org) => (
                    <CommandItem
                      key={org.id}
                      value={org.id}
                      onSelect={() => {
                        onSelect(org, 'user')
                        setOpen(false)
                        setText('')
                      }}
                    >
                      <span className='flex flex-1 flex-wrap gap-x-2'>
                        <bdi className='font-medium'>{org.name}</bdi>
                        <bdi className='text-muted-foreground'>{org.slug}</bdi>
                        {org.status === 'suspended' && (
                          <span className='text-muted-foreground'>
                            Suspended
                          </span>
                        )}
                      </span>
                      {selected?.id === org.id && (
                        <>
                          <Check aria-hidden='true' className='size-4' />
                          <span className='sr-only'>, selected</span>
                        </>
                      )}
                    </CommandItem>
                  ))}
                </CommandList>
                {view.data.total > view.data.items.length && (
                  <p className='p-3 text-sm text-muted-foreground'>
                    More than {view.data.items.length} organizations match. Keep
                    typing to narrow.
                  </p>
                )}
              </>
            )}
          </Command>
        </PopoverContent>
      </Popover>
      {selectedIsDefault && (
        <p id={noteId} className='text-sm text-muted-foreground'>
          Selected by default (first active organization by name). Check it
          before granting.
        </p>
      )}
      {unavailable && (
        <p id={reasonId} className='text-sm text-muted-foreground'>
          {unavailable}
        </p>
      )}
      {error && (
        <p id={errorId} role='alert' className='text-sm text-destructive'>
          {error}
        </p>
      )}
      {showInline &&
        (view.status === 'forbidden' ? (
          <ForbiddenPanel variant='inline' copy={view.copy} />
        ) : view.status === 'error' ? (
          retry
        ) : null)}
      <p role='status' aria-live='polite' className='sr-only'>
        {announcement}
      </p>
    </div>
  )
}
