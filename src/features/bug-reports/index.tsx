import { getRouteApi } from '@tanstack/react-router'
import { ConfigDrawer } from '@/components/config-drawer'
import { Header } from '@/components/layout/header'
import { Main } from '@/components/layout/main'
import { ProfileDropdown } from '@/components/profile-dropdown'
import { Search } from '@/components/search'
import { ThemeSwitch } from '@/components/theme-switch'
import { BugReportsTable } from './components/bug-reports-table'

// Route permission: admin:bug-reports:read
const route = getRouteApi('/_authenticated/bug-reports/')

export function BugReports() {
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
          <h2 className='text-2xl font-bold tracking-tight'>Bug reports</h2>
          <p className='text-muted-foreground'>
            Reports sent from mmlabs apps. Newest first.
          </p>
        </div>
        <BugReportsTable search={search} navigate={navigate} />
      </Main>
    </>
  )
}
