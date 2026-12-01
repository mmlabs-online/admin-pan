import { useState } from 'react'
import { QueryClientProvider } from '@tanstack/react-query'
import { type ApiClient } from '@/api'
import { apiError, fakeApi, json, testQueryClient } from '@/test-utils/api'
import { WithPermissions } from '@/test-utils/permissions'
import { describe, expect, it } from 'vitest'
import { render } from 'vitest-browser-react'
import { userEvent } from 'vitest/browser'
import { type NavigateFn } from '@/hooks/use-table-url-state'
import { type User } from '../data/schema'
import { UsersDialogs } from './users-dialogs'
import { UsersProvider } from './users-provider'
import { UsersTable } from './users-table'

const USERS: User[] = [
  {
    id: '0b9c6a2e-3f5d-4c1a-9a7e-1d2f3a4b5c01',
    email: 'alice@example.com',
    display_name: 'Alice Nguyen',
    status: 'active',
    email_verified_at: '2026-02-01T10:00:00Z',
    created_at: '2026-01-15T08:30:00Z',
    updated_at: '2026-02-01T10:00:00Z',
  },
  {
    id: '0b9c6a2e-3f5d-4c1a-9a7e-1d2f3a4b5c02',
    email: 'bob@example.com',
    display_name: null,
    status: 'disabled',
    email_verified_at: null,
    created_at: '2026-03-10T12:00:00Z',
    updated_at: '2026-04-01T09:00:00Z',
  },
]

const ACCESS_ROLE = {
  assignment_id: '00000000-0000-4000-8000-000000000001',
  role_id: '10000000-0000-4000-8000-000000000001',
  role_key: 'stoktok:viewer',
  org_id: null,
  expires_at: null,
}
const WITH_ACCESS = [
  {
    ...USERS[0],
    access: [
      { app: 'stoktok', app_status: 'active' as const, roles: [ACCESS_ROLE] },
    ],
    access_truncated: false,
  },
  { ...USERS[1], access: [], access_truncated: false },
]

const usersPage = (items: User[] = USERS, total = items.length) =>
  json({ items, total, limit: 10, offset: 0 })

function Table() {
  const [search, setSearch] = useState<Record<string, unknown>>({})
  const navigate: NavigateFn = ({ search: next }) => {
    if (next === true) return
    setSearch((prev) => (typeof next === 'function' ? next(prev) : next))
  }
  return (
    <>
      <output data-testid='search'>{JSON.stringify(search)}</output>
      <UsersTable search={search} navigate={navigate} />
      <UsersDialogs />
    </>
  )
}

function renderUsers(
  client: ApiClient,
  granted?: Parameters<typeof WithPermissions>[0]['granted'],
  userId?: string
) {
  const tree = (
    <QueryClientProvider client={testQueryClient()}>
      <UsersProvider api={client}>
        <Table />
      </UsersProvider>
    </QueryClientProvider>
  )
  return render(
    granted ? (
      <WithPermissions granted={granted} userId={userId}>
        {tree}
      </WithPermissions>
    ) : (
      tree
    )
  )
}

const isListCall = (r: Request) =>
  r.method === 'POST' && new URL(r.url).pathname === '/api/v1/users/search'
const listCalls = (seen: Request[]) => seen.filter(isListCall)

// fakeApi that also records the parsed JSON body of each list POST.
function listServer(respond: (req: Request) => Response | Promise<Response>) {
  const bodies: Record<string, unknown>[] = []
  const api = fakeApi(async (req) => {
    if (isListCall(req)) bodies.push(await req.clone().json())
    return respond(req)
  })
  return { ...api, bodies }
}

describe('UsersTable', () => {
  it('loading: a never-resolving fetch shows the loading status', async () => {
    const { client } = fakeApi(() => new Promise<Response>(() => {}))
    const screen = await renderUsers(client)
    await expect.element(screen.getByText('Loading users…')).toBeVisible()
  })

  it('renders rows from the API', async () => {
    const { client } = fakeApi(() => usersPage())
    const screen = await renderUsers(client)
    await expect
      .element(screen.getByText('alice@example.com', { exact: true }))
      .toBeVisible()
    await expect.element(screen.getByText('Alice Nguyen')).toBeVisible()
    await expect.element(screen.getByText('Disabled')).toBeVisible()
    await expect.element(screen.getByText('Not verified')).toBeVisible()
    // header row + 2 data rows
    expect(screen.getByRole('row').elements()).toHaveLength(3)
  })

  it('Access column header and cells render from the list response', async () => {
    const { client } = fakeApi(() => usersPage(WITH_ACCESS))
    const screen = await renderUsers(client)
    await expect
      .element(screen.getByRole('columnheader', { name: 'Access' }))
      .toBeVisible()
    await expect
      .element(screen.getByText('stoktok:viewer · App-wide'))
      .toBeVisible()
    await expect.element(screen.getByText('No roles')).toBeVisible()
  })

  it('one POST /users/search per page and no role-assignments request while the sheet is closed', async () => {
    const { client, seen, bodies } = listServer(() =>
      usersPage(WITH_ACCESS, 25)
    )
    const screen = await renderUsers(client)
    await expect
      .element(screen.getByText('stoktok:viewer · App-wide'))
      .toBeVisible()
    await userEvent.click(
      screen.getByRole('button', { name: 'Go to next page' })
    )
    await expect.poll(() => listCalls(seen).length).toBe(2)
    expect(bodies.map((b) => b.include)).toEqual([['access'], ['access']])
    expect(seen.filter((r) => !isListCall(r))).toHaveLength(0)
    expect(seen.some((r) => r.url.includes('role-assignments'))).toBe(false)
  })

  it('empty (no filters)', async () => {
    const { client } = fakeApi(() => usersPage([]))
    const screen = await renderUsers(client)
    await expect.element(screen.getByText('No users yet.')).toBeVisible()
  })

  it('empty (filtered)', async () => {
    const { client } = fakeApi(() => usersPage([]))
    const screen = await renderUsers(client)
    await userEvent.fill(screen.getByPlaceholder('Filter by email...'), 'zzz')
    await expect
      .element(screen.getByText('No users match these filters.'))
      .toBeVisible()
  })

  it('error shows an alert and Retry refetches', async () => {
    let fail = true
    const { client, seen } = fakeApi(() =>
      fail ? apiError(500, 'internal_error') : usersPage()
    )
    const screen = await renderUsers(client)
    await expect
      .element(screen.getByRole('alert'))
      .toHaveTextContent("Couldn't load users.")
    fail = false
    await userEvent.click(screen.getByRole('button', { name: 'Retry' }))
    await expect
      .element(screen.getByText('alice@example.com', { exact: true }))
      .toBeVisible()
    expect(listCalls(seen)).toHaveLength(2)
  })

  it('403 renders ForbiddenPanel and hides the table', async () => {
    const { client } = fakeApi(() =>
      apiError(403, 'permission_denied', { required: 'admin:users:read' })
    )
    const screen = await renderUsers(client)
    await expect
      .element(screen.getByText('admin:users:read', { exact: true }))
      .toBeVisible()
    await expect.element(screen.getByRole('table')).not.toBeInTheDocument()
    await expect
      .element(screen.getByPlaceholder('Filter by email...'))
      .not.toBeInTheDocument()
  })

  it('403 on refetch replaces stale rows', async () => {
    let forbid = false
    const { client } = fakeApi(() =>
      forbid ? apiError(403, 'permission_denied') : usersPage()
    )
    const screen = await renderUsers(client)
    await expect
      .element(screen.getByText('alice@example.com', { exact: true }))
      .toBeVisible()
    forbid = true
    // Changing the status filter issues a new request that is now forbidden.
    await userEvent.click(screen.getByRole('button', { name: /Status/ }))
    await userEvent.click(screen.getByRole('option', { name: /Disabled/ }))
    await expect
      .element(screen.getByText("You don't have permission to do this"))
      .toBeVisible()
    await expect
      .element(screen.getByText('alice@example.com', { exact: true }))
      .not.toBeInTheDocument()
  })

  it('next page sends offset 10 in the POST body and updates ?page', async () => {
    const { client, bodies } = listServer(() => usersPage(USERS, 25))
    const screen = await renderUsers(client)
    await expect
      .element(screen.getByText('alice@example.com', { exact: true }))
      .toBeVisible()
    await userEvent.click(
      screen.getByRole('button', { name: 'Go to next page' })
    )
    await expect
      .element(screen.getByTestId('search'))
      .toHaveTextContent('"page":2')
    await expect.poll(() => bodies.map((b) => b.offset)).toContain(10)
  })

  it('typed email is debounced, trimmed and sent in the body with email_match contains, and resets the page', async () => {
    const { client, bodies } = listServer(() => usersPage())
    const screen = await renderUsers(client)
    await expect
      .element(screen.getByText('alice@example.com', { exact: true }))
      .toBeVisible()
    await userEvent.fill(screen.getByPlaceholder('Filter by email...'), ' bob ')
    await expect
      .poll(() => bodies.map((b) => [b.email, b.email_match]))
      .toEqual([
        [undefined, undefined],
        ['bob', 'contains'],
      ])
  })

  it('no email in any request URL or in the router search (probe email, then status and page change)', async () => {
    const probe = 'zq-probe@leak.test'
    const { client, seen, bodies } = listServer(() => usersPage(USERS, 25))
    const screen = await renderUsers(client)
    await userEvent.fill(screen.getByPlaceholder('Filter by email...'), probe)
    await expect.poll(() => bodies.some((b) => b.email === probe)).toBe(true)
    await userEvent.click(screen.getByRole('button', { name: /Status/ }))
    await userEvent.click(screen.getByRole('option', { name: /Disabled/ }))
    await expect
      .poll(() => bodies.some((b) => b.status === 'disabled'))
      .toBe(true)
    await userEvent.click(
      screen.getByRole('button', { name: 'Go to next page' })
    )
    await expect.poll(() => bodies.some((b) => b.offset === 10)).toBe(true)
    for (const r of seen) {
      for (const u of [r.url, decodeURIComponent(r.url)]) {
        expect(u).not.toContain('zq-probe')
        expect(u).not.toContain('@')
        expect(u).not.toContain('%40')
      }
    }
    const search = screen.getByTestId('search').element().textContent ?? ''
    expect(search).not.toContain('zq-probe')
    expect(search).not.toContain('email')
    expect(window.location.href).not.toContain('zq-probe')
  })

  it('the list never sends GET /api/v1/users', async () => {
    const { client, seen } = fakeApi(() => usersPage())
    const screen = await renderUsers(client)
    await expect
      .element(screen.getByText('alice@example.com', { exact: true }))
      .toBeVisible()
    await userEvent.fill(screen.getByPlaceholder('Filter by email...'), 'bob')
    await expect.poll(() => listCalls(seen).length).toBe(2)
    expect(
      seen.filter(
        (r) => r.method === 'GET' && new URL(r.url).pathname === '/api/v1/users'
      )
    ).toHaveLength(0)
    expect(listCalls(seen)).toHaveLength(seen.length)
  })

  it('422 email_required shows the fixed error alert, never the server text or details', async () => {
    const { client } = fakeApi(() =>
      apiError(422, 'unprocessable', [
        {
          field: 'email_match',
          reason: 'email_required',
          value: 'zq-probe@leak.test',
        },
      ])
    )
    const screen = await renderUsers(client)
    await expect
      .element(screen.getByRole('alert'))
      .toHaveTextContent("Couldn't load users.")
    const text = document.body.textContent ?? ''
    expect(text).not.toContain('server text')
    expect(text).not.toContain('zq-probe')
  })

  it('422 validation_error shows the fixed error alert', async () => {
    const { client } = fakeApi(() => apiError(422, 'validation_error'))
    const screen = await renderUsers(client)
    await expect
      .element(screen.getByRole('alert'))
      .toHaveTextContent("Couldn't load users.")
  })

  it('network failure shows the error alert and Retry recovers', async () => {
    let fail = true
    const { client } = fakeApi(() => {
      if (fail) throw new TypeError('Failed to fetch')
      return usersPage()
    })
    const screen = await renderUsers(client)
    await expect
      .element(screen.getByRole('alert'))
      .toHaveTextContent("Couldn't load users.")
    fail = false
    await userEvent.click(screen.getByRole('button', { name: 'Retry' }))
    await expect
      .element(screen.getByText('alice@example.com', { exact: true }))
      .toBeVisible()
  })

  it('one status sends status disabled in the body; both statuses send none', async () => {
    const { client, bodies } = listServer(() => usersPage())
    const screen = await renderUsers(client)
    await userEvent.click(screen.getByRole('button', { name: /Status/ }))
    await userEvent.click(screen.getByRole('option', { name: /Disabled/ }))
    await expect
      .element(screen.getByTestId('search'))
      .toHaveTextContent('"status":["disabled"]')
    await expect.poll(() => bodies[bodies.length - 1]?.status).toBe('disabled')
    await userEvent.click(screen.getByRole('option', { name: /Active/ }))
    await expect.poll(() => bodies.length).toBe(3)
    expect(bodies[bodies.length - 1]).not.toHaveProperty('status')
  })

  it('column headers have no sort buttons', async () => {
    const { client } = fakeApi(() => usersPage())
    const screen = await renderUsers(client)
    await expect
      .element(screen.getByRole('columnheader', { name: 'Email', exact: true }))
      .toBeVisible()
    await expect
      .element(screen.getByRole('columnheader').getByRole('button'))
      .not.toBeInTheDocument()
  })

  it('has no row-selection checkboxes and no bulk toolbar', async () => {
    const { client } = fakeApi(() => usersPage())
    const screen = await renderUsers(client)
    await expect
      .element(screen.getByText('alice@example.com', { exact: true }))
      .toBeVisible()
    await expect.element(screen.getByRole('checkbox')).not.toBeInTheDocument()
    await expect
      .element(screen.getByRole('button', { name: 'Disable selected users' }))
      .not.toBeInTheDocument()
  })

  it('without admin:users:write Enable/Disable are hidden and View details shows', async () => {
    const { client } = fakeApi(() => usersPage())
    const screen = await renderUsers(client, ['admin:users:read'])
    await userEvent.click(
      screen.getByRole('button', { name: 'Open actions for alice@example.com' })
    )
    await expect
      .element(screen.getByRole('menuitem', { name: /View details/ }))
      .toBeInTheDocument()
    await expect
      .element(screen.getByRole('menuitem', { name: /Disable/ }))
      .not.toBeInTheDocument()
  })

  describe('own row (PAN-011b)', () => {
    const WRITE = ['admin:users:read', 'admin:users:write'] as const

    it('own row: Disable is a disabled item with a visible reason and the trigger names it as your account', async () => {
      const { client } = fakeApi(() => usersPage())
      const screen = await renderUsers(
        client,
        [...WRITE],
        USERS[0].id.toUpperCase()
      )
      await userEvent.click(
        screen.getByRole('button', {
          name: 'Open actions for alice@example.com (your account)',
        })
      )
      const item = screen.getByRole('menuitem', { name: /Disable/ })
      await expect.element(item).toHaveAttribute('aria-disabled', 'true')
      await expect
        .element(screen.getByText("You can't change your own status"))
        .toBeVisible()
    })

    it('own row stays enabled while user_id is unknown', async () => {
      const { client } = fakeApi(() => usersPage())
      const screen = await renderUsers(client, [...WRITE])
      await userEvent.click(
        screen.getByRole('button', {
          name: 'Open actions for alice@example.com',
        })
      )
      await expect
        .element(screen.getByRole('menuitem', { name: /Disable/ }))
        .not.toHaveAttribute('aria-disabled', 'true')
    })

    it('other rows stay enabled; Disable still opens the confirm naming the target', async () => {
      const { client } = fakeApi(() => usersPage())
      const screen = await renderUsers(client, [...WRITE], USERS[1].id)
      await userEvent.click(
        screen.getByRole('button', {
          name: 'Open actions for alice@example.com',
        })
      )
      await userEvent.click(screen.getByRole('menuitem', { name: /Disable/ }))
      await expect
        .element(screen.getByRole('alertdialog'))
        .toHaveTextContent('alice@example.com')
    })
  })
})
