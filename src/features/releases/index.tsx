import { useCallback, useEffect, useRef } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { getRouteApi } from '@tanstack/react-router'
import { type ApiClient } from '@/api'
import { type NavigateFn } from '@/hooks/use-table-url-state'
import { ConfigDrawer } from '@/components/config-drawer'
import { Header } from '@/components/layout/header'
import { Main } from '@/components/layout/main'
import { ProfileDropdown } from '@/components/profile-dropdown'
import { Search } from '@/components/search'
import { ThemeSwitch } from '@/components/theme-switch'
import { releasesKeys } from './api/queries'
import { ReleaseDetailSheet } from './components/release-detail-sheet'
import { ReleasesFilters } from './components/releases-filters'
import { ReleasesLive } from './components/releases-live'
import { ReleasesTable } from './components/releases-table'
import { releasesSearchSchema } from './data/search'

// Route permission: admin:*
const route = getRouteApi('/_authenticated/releases/')

export function Releases() {
  const search = route.useSearch()
  const navigate = route.useNavigate()
  return (
    <>
      <Header fixed>
        <Search className='me-auto' />
        <ThemeSwitch />
        <ConfigDrawer />
        <ProfileDropdown />
      </Header>

      <Main className='flex flex-1 flex-col gap-4 sm:gap-6'>
        <div>
          <h2 className='text-2xl font-bold tracking-tight'>Releases</h2>
          <p className='text-muted-foreground'>
            What is live and what was released, per app and environment.
          </p>
        </div>
        <ReleasesPage search={search} navigate={navigate} />
      </Main>
    </>
  )
}

type PageProps = {
  search: Record<string, unknown>
  navigate: NavigateFn
  /** Injected client (tests only). */
  api?: ApiClient
}

/** Filters, live view, list and the detail sheet, driven by URL search state. */
export function ReleasesPage({ search: rawSearch, navigate, api }: PageProps) {
  const search = releasesSearchSchema.parse(rawSearch)
  // Both sections can show the same release, so one opener is remembered.
  const lastOpener = useRef<HTMLElement | null>(null)
  // A stable callback, so the table columns (and the opener buttons) are not
  // rebuilt when `navigate` changes identity.
  const navigateRef = useRef(navigate)
  useEffect(() => {
    navigateRef.current = navigate
  }, [navigate])
  const queryClient = useQueryClient()
  // After a delete: focus the list heading, and drop the deleted detail query
  // only once the sheet is gone (removing it earlier would refetch a 404).
  const focusHeadingNext = useRef(false)
  const pendingRemoval = useRef<string | null>(null)
  useEffect(() => {
    const id = pendingRemoval.current
    if (id && id !== search.release) {
      queryClient.removeQueries({
        queryKey: releasesKeys.detail(id),
        exact: true,
      })
      pendingRemoval.current = null
    }
  }, [search.release, queryClient])
  const onOpen = useCallback((row: { id: string }, opener: HTMLElement) => {
    lastOpener.current = opener
    navigateRef.current({ search: (prev) => ({ ...prev, release: row.id }) })
  }, [])

  return (
    <div className='flex flex-1 flex-col gap-6'>
      <ReleasesFilters search={search} navigate={navigate} />
      <ReleasesLive search={search} onOpen={onOpen} api={api} />
      <section
        aria-labelledby='releases-all-heading'
        className='flex flex-1 flex-col gap-2'
      >
        <h3
          id='releases-all-heading'
          tabIndex={-1}
          className='text-lg font-semibold'
        >
          All releases
        </h3>
        <ReleasesTable
          search={rawSearch}
          navigate={navigate}
          onOpen={onOpen}
          api={api}
        />
      </section>
      {search.release && (
        <ReleaseDetailSheet
          releaseId={search.release}
          api={api}
          onClose={() =>
            navigate({ search: (prev) => ({ ...prev, release: undefined }) })
          }
          onDeleted={(id) => {
            focusHeadingNext.current = true
            pendingRemoval.current = id
            navigate({ search: (prev) => ({ ...prev, release: undefined }) })
          }}
          onCloseAutoFocus={(e) => {
            if (focusHeadingNext.current) {
              focusHeadingNext.current = false
              e.preventDefault()
              document.getElementById('releases-all-heading')?.focus()
              return
            }
            const opener = lastOpener.current
            if (opener?.isConnected) {
              e.preventDefault()
              opener.focus()
            }
          }}
        />
      )}
    </div>
  )
}
