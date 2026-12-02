import { QueryClientProvider } from '@tanstack/react-query'
import {
  RouterProvider,
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
} from '@tanstack/react-router'
import { type ApiClient } from '@/api'
import { apiError, fakeApi, json, testQueryClient } from '@/test-utils/api'
import { WithPermissions } from '@/test-utils/permissions'
import { describe, expect, it } from 'vitest'
import { render } from 'vitest-browser-react'
import { page, userEvent } from 'vitest/browser'
import { type User } from '../data/schema'
import { UsersDialogs } from './users-dialogs'
import { UsersProvider } from './users-provider'
import { UsersTable } from './users-table'

const ALICE: User = {
  id: '0b9c6a2e-3f5d-4c1a-9a7e-1d2f3a4b5c01',
  email: 'alice@example.com',
  display_name: 'Alice Nguyen',
  status: 'active',
  email_verified_at: '2026-02-01T10:00:00Z',
  created_at: '2026-01-15T08:30:00Z',
  updated_at: '2026-02-01T10:00:00Z',
}
const ACCESS_ROW = {
  ...ALICE,
  access: [
    {
      app: 'calechip',
      app_status: 'active' as const,
      roles: ['member', 'owner', 'guest', 'viewer', 'editor'].map((r, i) => ({
        assignment_id: `00000000-0000-4000-8000-00000000000${i}`,
        role_id: `10000000-0000-4000-8000-00000000000${i}`,
        role_key: `calechip:${r}`,
        org_id: null,
        expires_at: null,
      })),
    },
  ],
  access_truncated: false,
}
type Respond = (path: string) => Response | Promise<Response>

function setup(respond: Respond, row: User = ALICE) {
  const api = fakeApi((req) => {
    const path = new URL(req.url).pathname
    return req.method === 'POST' && path === '/api/v1/users/search'
      ? json({ items: [row], total: 1, limit: 10, offset: 0 })
      : respond(path)
  })
  return api
}

async function openDetails(
  client: ApiClient,
  granted?: Parameters<typeof WithPermissions>[0]['granted'],
  userId?: string,
  via: 'menu' | 'more' = 'menu'
) {
  // The sheet renders router <Link>s, so it needs a router around it.
  const Page = () => {
    const tree = (
      <>
        <UsersTable search={{}} navigate={() => {}} />
        <UsersDialogs />
      </>
    )
    return granted ? (
      <WithPermissions granted={granted} userId={userId}>
        {tree}
      </WithPermissions>
    ) : (
      tree
    )
  }
  const root = createRootRoute()
  const router = createRouter({
    routeTree: root.addChildren([
      createRoute({ getParentRoute: () => root, path: '/', component: Page }),
      createRoute({
        getParentRoute: () => root,
        path: '/audit-log',
        component: () => null,
      }),
    ]),
    history: createMemoryHistory({ initialEntries: ['/'] }),
  })
  const screen = await render(
    <QueryClientProvider client={testQueryClient()}>
      <UsersProvider api={client}>
        <RouterProvider router={router} />
      </UsersProvider>
    </QueryClientProvider>
  )
  if (via === 'more') {
    const more = screen.getByRole('button', { name: /^\+2 more/ })
    await expect.element(more).toBeVisible()
    more.element().focus()
    await userEvent.keyboard('{Enter}')
    return screen
  }
  await userEvent.click(
    screen.getByRole('button', { name: 'Open actions for alice@example.com' })
  )
  await userEvent.click(screen.getByRole('menuitem', { name: /View details/ }))
  return screen.getByRole('dialog')
}

const USER_PATH = `/api/v1/users/${ALICE.id}`
const emptyPage = () => json({ items: [], total: 0, limit: 100, offset: 0 })

describe('UsersDetailSheet', () => {
  it('"+N more" opens the sheet with focus on Apps & roles; keyboard Enter; Escape returns focus to the button; View details afterwards does not move focus there', async () => {
    const { client } = setup(
      (path) => (path === USER_PATH ? json(ACCESS_ROW) : emptyPage()),
      ACCESS_ROW
    )
    const screen = await openDetails(client, undefined, undefined, 'more')
    const heading = screen.getByRole('heading', { name: 'Apps & roles' })
    await expect.element(heading).toHaveFocus()
    await userEvent.keyboard('{Escape}')
    await expect
      .element(screen.getByRole('button', { name: /^\+2 more/ }))
      .toHaveFocus()
    await userEvent.click(
      screen.getByRole('button', { name: 'Open actions for alice@example.com' })
    )
    await userEvent.click(
      screen.getByRole('menuitem', { name: /View details/ })
    )
    await expect.element(screen.getByRole('dialog')).toBeVisible()
    await expect.element(heading).not.toHaveFocus()
  })

  it('shows the list row immediately, then the fetched user', async () => {
    let release: (r: Response) => void = () => {}
    const { client } = setup((path) =>
      path === USER_PATH
        ? new Promise<Response>((resolve) => (release = resolve))
        : emptyPage()
    )
    const sheet = await openDetails(client)
    await expect
      .element(sheet.getByRole('heading', { name: 'Alice Nguyen' }))
      .toBeVisible()
    release(json({ ...ALICE, display_name: 'Alice Fetched' }))
    await expect
      .element(sheet.getByRole('heading', { name: 'Alice Fetched' }))
      .toBeVisible()
  })

  it('detail 404 shows "This user no longer exists."', async () => {
    const { client } = setup((path) =>
      path === USER_PATH ? apiError(404, 'not_found') : emptyPage()
    )
    const sheet = await openDetails(client)
    await expect
      .element(sheet.getByText('This user no longer exists.'))
      .toBeVisible()
  })

  it('Apps & roles section renders inside Details', async () => {
    const { client } = setup((path) =>
      path === USER_PATH ? json(ALICE) : emptyPage()
    )
    const sheet = await openDetails(client)
    await expect
      .element(sheet.getByRole('heading', { name: 'Apps & roles' }))
      .toBeVisible()
    await expect.element(sheet.getByText('No role assignments.')).toBeVisible()
  })

  it('has no Preview badge or sample data', async () => {
    const { client } = setup((path) =>
      path === USER_PATH ? json(ALICE) : emptyPage()
    )
    const sheet = await openDetails(client)
    await expect.element(sheet.getByText('No role assignments.')).toBeVisible()
    await expect.element(sheet.getByText('Preview')).not.toBeInTheDocument()
    await expect.element(sheet.getByText('Sample data')).not.toBeInTheDocument()
  })

  it('with admin:audit:read shows "Events about this user" and "Actions by this user" links', async () => {
    const { client } = setup((path) =>
      path === USER_PATH ? json(ALICE) : emptyPage()
    )
    const sheet = await openDetails(client, [
      'admin:users:read',
      'admin:audit:read',
    ])
    const about = sheet.getByRole('link', { name: 'Events about this user' })
    await expect.element(about).toBeVisible()
    const aboutHref = new URL(
      (await about.element()).getAttribute('href')!,
      'http://x'
    )
    expect(aboutHref.pathname).toBe('/audit-log')
    expect(aboutHref.searchParams.get('targetType')).toBe('user')
    expect(aboutHref.searchParams.get('target')).toBe(ALICE.id)
    const by = await sheet
      .getByRole('link', { name: 'Actions by this user' })
      .element()
    const byHref = new URL(by.getAttribute('href')!, 'http://x')
    expect(byHref.searchParams.get('actor')).toBe(ALICE.id)
    expect(byHref.searchParams.has('target')).toBe(false)
  })

  it('without admin:audit:read the links are hidden', async () => {
    const { client } = setup((path) =>
      path === USER_PATH ? json(ALICE) : emptyPage()
    )
    const sheet = await openDetails(client, ['admin:users:read'])
    await expect
      .element(sheet.getByRole('heading', { name: 'Alice Nguyen' }))
      .toBeVisible()
    await expect
      .element(sheet.getByRole('link', { name: 'Events about this user' }))
      .not.toBeInTheDocument()
    await expect
      .element(sheet.getByRole('heading', { name: 'Audit history' }))
      .not.toBeInTheDocument()
  })

  const sessionsCalls = (seen: Request[]) =>
    seen.filter((r) => new URL(r.url).pathname.endsWith('/sessions'))

  it('Details is the default tab; existing fields, roles and audit links are inside it', async () => {
    const { client } = setup((path) =>
      path === USER_PATH ? json(ALICE) : emptyPage()
    )
    const sheet = await openDetails(client)
    await expect
      .element(sheet.getByRole('tab', { name: 'Details' }))
      .toHaveAttribute('aria-selected', 'true')
    await expect.element(sheet.getByText(ALICE.id)).toBeVisible()
    await expect.element(sheet.getByText('No role assignments.')).toBeVisible()
    await expect
      .element(sheet.getByRole('heading', { name: 'Audit history' }))
      .toBeVisible()
  })

  it('Sessions tab hidden when users.viewSessions is denied (granted admin:users:read + admin:users:write)', async () => {
    const { client } = setup((path) =>
      path === USER_PATH ? json(ALICE) : emptyPage()
    )
    const sheet = await openDetails(client, [
      'admin:users:read',
      'admin:users:write',
    ])
    await expect
      .element(sheet.getByRole('tab', { name: 'Details' }))
      .toBeVisible()
    await expect
      .element(sheet.getByRole('tab', { name: 'Sessions' }))
      .not.toBeInTheDocument()
  })

  it('Sessions tab shown with admin:*; no …/sessions request until it is selected', async () => {
    const { client, seen } = setup((path) =>
      path === USER_PATH
        ? json(ALICE)
        : path.endsWith('/sessions')
          ? json({ items: [], total: 0, limit: 20, offset: 0 })
          : emptyPage()
    )
    const sheet = await openDetails(client, ['admin:users:read', 'admin:*'])
    await expect.element(sheet.getByText('No role assignments.')).toBeVisible()
    expect(sessionsCalls(seen)).toHaveLength(0)
    await userEvent.click(sheet.getByRole('tab', { name: 'Sessions' }))
    await expect.element(sheet.getByText('No active sessions.')).toBeVisible()
    expect(sessionsCalls(seen)).toHaveLength(1)
    expect(new URL(sessionsCalls(seen)[0].url).search).toBe(
      '?limit=20&offset=0'
    )
  })

  it('self: Sessions tab shows the note and sends no …/sessions request', async () => {
    const { client, seen } = setup((path) =>
      path === USER_PATH ? json(ALICE) : emptyPage()
    )
    const sheet = await openDetails(
      client,
      ['admin:users:read', 'admin:*'],
      ALICE.id.toUpperCase()
    )
    await userEvent.click(sheet.getByRole('tab', { name: 'Sessions' }))
    await expect
      .element(sheet.getByText(/You can't manage your own sessions here/))
      .toBeVisible()
    expect(sessionsCalls(seen)).toHaveLength(0)
  })

  it('closing the sheet resets the tab: reopen the same user -> Details selected, no new …/sessions request', async () => {
    const { client, seen } = setup((path) =>
      path === USER_PATH
        ? json(ALICE)
        : path.endsWith('/sessions')
          ? json({ items: [], total: 0, limit: 20, offset: 0 })
          : emptyPage()
    )
    const sheet = await openDetails(client, ['admin:users:read', 'admin:*'])
    await userEvent.click(sheet.getByRole('tab', { name: 'Sessions' }))
    await expect.element(sheet.getByText('No active sessions.')).toBeVisible()
    await userEvent.keyboard('{Escape}')
    await expect
      .element(sheet.getByRole('tab', { name: 'Sessions' }))
      .not.toBeInTheDocument()
    await userEvent.click(
      page.getByRole('button', { name: 'Open actions for alice@example.com' })
    )
    await userEvent.click(page.getByRole('menuitem', { name: /View details/ }))
    const again = page.getByRole('dialog')
    await expect
      .element(again.getByRole('tab', { name: 'Details' }))
      .toHaveAttribute('aria-selected', 'true')
    expect(sessionsCalls(seen)).toHaveLength(1)
  })
})
