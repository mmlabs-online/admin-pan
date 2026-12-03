import { useState } from 'react'
import { type QueryClient, QueryClientProvider } from '@tanstack/react-query'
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
import { userEvent } from 'vitest/browser'
import { type NavigateFn } from '@/hooks/use-table-url-state'
import { toAuditRange } from '@/features/audit-log/lib/format'
import { ReleasesPage } from '..'
import { REL, detail, page, summary } from './test-fixtures'

const ID = (n: number) => `0b9c6a2e-3f5d-4c1a-9a7e-1d2f3a4b5c${10 + n}`

const ROWS = [
  summary({ id: ID(1), version: '2.0.0', app_key: 'stoktok' }),
  summary({
    id: ID(2),
    version: '1.9.0',
    app_key: 'admin',
    environment: 'staging',
    status: 'pending',
    deployed_at: null,
    has_migrations: null,
  }),
  summary({ id: ID(3), version: '1.8.0', status: 'failed', deployed_at: null }),
]

// The detail sheet renders router <Link>s, so the page needs a router.
function Harness({
  client,
  initial = {},
  qc = testQueryClient(),
}: {
  client: ApiClient
  initial?: Record<string, unknown>
  qc?: QueryClient
}) {
  const Page = () => {
    const [search, setSearch] = useState<Record<string, unknown>>(initial)
    const navigate: NavigateFn = ({ search: next }) => {
      if (next === true) return
      setSearch((prev) => (typeof next === 'function' ? next(prev) : next))
    }
    return (
      <>
        <div data-testid='search'>{JSON.stringify(search)}</div>
        <ReleasesPage search={search} navigate={navigate} api={client} />
      </>
    )
  }
  const root = createRootRoute()
  const router = createRouter({
    routeTree: root.addChildren([
      createRoute({ getParentRoute: () => root, path: '/', component: Page }),
    ]),
    history: createMemoryHistory({ initialEntries: ['/'] }),
  })
  return (
    <WithPermissions granted={['admin:*']}>
      <QueryClientProvider client={qc}>
        <RouterProvider router={router} />
      </QueryClientProvider>
    </WithPermissions>
  )
}

const renderPage = (
  client: ApiClient,
  initial?: Record<string, unknown>,
  qc?: QueryClient
) => render(<Harness client={client} initial={initial} qc={qc} />)

const LIST = '/api/v1/releases'
const listReqs = (seen: Request[]) =>
  seen.filter((r) => new URL(r.url).pathname === LIST)
const lastList = (seen: Request[]) => {
  const l = listReqs(seen)
  return new URL(l[l.length - 1].url)
}
const searchState = () =>
  JSON.parse(document.querySelector('[data-testid=search]')!.textContent!)
const listRows = () =>
  Array.from(
    document.querySelectorAll('table[aria-label="All releases"] tbody tr')
  )

/** Live view is fine; the list answers with `list`. */
const api = (list: (req: Request) => Response | Promise<Response>) =>
  fakeApi((req) => (new URL(req.url).pathname === LIST ? list(req) : page([])))

describe('ReleasesTable states', () => {
  it('loading: table aria-busy and "Loading releases…" status', async () => {
    const { client } = api(() => new Promise<Response>(() => {}))
    const screen = await renderPage(client)
    await expect
      .element(screen.getByRole('table', { name: 'All releases' }))
      .toHaveAttribute('aria-busy', 'true')
    await expect
      .element(
        screen.getByRole('status').filter({ hasText: 'Loading releases…' })
      )
      .toBeInTheDocument()
  })

  it('renders rows in API order with all columns; null deployed_at → "Not deployed", null has_migrations → "Unknown"', async () => {
    const { client } = api(() => page(ROWS))
    const screen = await renderPage(client)
    await expect.element(screen.getByText('1.9.0')).toBeVisible()
    const heads = Array.from(
      document.querySelectorAll('table[aria-label="All releases"] thead th')
    ).map((h) => h.textContent?.trim())
    expect(heads).toEqual([
      'Created',
      'App',
      'Environment',
      'Version',
      'Status',
      'Deployed',
      'Changes',
      'Migrations',
    ])
    const rows = listRows().map((r) => r.textContent!)
    expect(rows).toHaveLength(3)
    expect(rows[0]).toContain('2.0.0')
    expect(rows[0]).toContain('Deployed')
    expect(rows[1]).toContain('Staging')
    expect(rows[1]).toContain('Pending')
    expect(rows[1]).toContain('Not deployed')
    expect(rows[1]).toContain('Unknown')
    expect(rows[2]).toContain('Failed')
  })

  it('empty (no filters) and filtered-empty with Reset', async () => {
    const { client } = api(() => page([]))
    const screen = await renderPage(client)
    await expect
      .element(screen.getByRole('cell', { name: /No releases reported yet/ }))
      .toBeVisible()
    await screen.unmount()
    const again = await renderPage(client, { status: 'failed' })
    await expect
      .element(
        again.getByRole('cell', { name: /No releases match these filters/ })
      )
      .toBeVisible()
    await userEvent.click(
      again.getByRole('cell').getByRole('button', { name: 'Reset' })
    )
    await expect.poll(() => searchState().status).toBeUndefined()
  })

  it('error shows alert and Retry refetches', async () => {
    let fail = true
    const { client, seen } = api(() =>
      fail ? apiError(500, 'internal_error') : page(ROWS)
    )
    const screen = await renderPage(client)
    await expect
      .element(
        screen.getByRole('alert').filter({ hasText: "Couldn't load releases." })
      )
      .toBeVisible()
    fail = false
    await userEvent.click(screen.getByRole('button', { name: 'Retry' }))
    await expect.element(screen.getByText('1.9.0')).toBeVisible()
    expect(listReqs(seen)).toHaveLength(2)
  })

  it('422 shows the rejected-filters message and Reset', async () => {
    const { client } = api(() => apiError(422, 'validation_error', []))
    const screen = await renderPage(client, { status: 'failed' })
    await expect
      .element(screen.getByText('The API rejected these filters.'))
      .toBeVisible()
    await userEvent.click(
      screen.getByRole('alert').getByRole('button', { name: 'Reset' })
    )
    await expect.poll(() => searchState().status).toBeUndefined()
  })

  it('403 renders the page ForbiddenPanel; no rows', async () => {
    const { client } = api(() =>
      apiError(403, 'permission_denied', { required: 'admin:*' })
    )
    const screen = await renderPage(client)
    await expect.element(screen.getByText('admin:*')).toBeVisible()
    expect(listRows()).toHaveLength(0)
    expect(
      screen.getByRole('table', { name: 'All releases' }).elements()
    ).toHaveLength(0)
  })
})

describe('ReleasesTable filters, sort, paging and detail', () => {
  it('filters write URL keys, reset the page, and the request carries app/environment/status', async () => {
    const { client, seen } = api(() => page(ROWS, 45))
    const screen = await renderPage(client, { page: 2 })
    await expect.element(screen.getByText('1.9.0')).toBeVisible()

    await userEvent.click(screen.getByLabelText('Status'))
    await userEvent.click(screen.getByRole('option', { name: 'Failed' }))
    await expect.poll(() => searchState().status).toBe('failed')
    expect(searchState().page).toBeUndefined()
    await expect
      .poll(() => lastList(seen).searchParams.get('status'))
      .toBe('failed')

    await userEvent.click(screen.getByLabelText('Environment'))
    await userEvent.click(screen.getByRole('option', { name: 'Staging' }))
    await expect
      .poll(() => lastList(seen).searchParams.get('environment'))
      .toBe('staging')

    await userEvent.fill(screen.getByLabelText('App key'), 'stoktok')
    await expect
      .poll(() => lastList(seen).searchParams.get('app'))
      .toBe('stoktok')
    expect(searchState().app).toBe('stoktok')
  })

  it('from/to days become created_from/created_to local-day instants', async () => {
    const { client, seen } = api(() => page(ROWS))
    await renderPage(client, { from: '2026-11-03', to: '2026-11-05' })
    await expect.poll(() => listReqs(seen).length).toBeGreaterThan(0)
    const { from, to } = toAuditRange('2026-11-03', '2026-11-05')
    expect(lastList(seen).searchParams.get('created_from')).toBe(from)
    expect(lastList(seen).searchParams.get('created_to')).toBe(to)
  })

  it('inverted date range: alert and no list request', async () => {
    const { client, seen } = api(() => page(ROWS))
    const screen = await renderPage(client, {
      from: '2026-11-05',
      to: '2026-11-03',
    })
    await expect
      .element(
        screen.getByText('Start date must be on or before the end date.')
      )
      .toBeVisible()
    await new Promise((r) => setTimeout(r, 200))
    expect(listReqs(seen)).toHaveLength(0)
  })

  it('sort select: Deployed writes sort=deployed_at, aria-sort moves to Deployed and the hint shows; Created removes it', async () => {
    const { client, seen } = api(() => page(ROWS))
    const screen = await renderPage(client)
    await expect.element(screen.getByText('1.9.0')).toBeVisible()
    const head = (name: string) => screen.getByRole('columnheader', { name })
    await expect
      .element(head('Created'))
      .toHaveAttribute('aria-sort', 'descending')
    expect(lastList(seen).searchParams.has('sort')).toBe(false)

    await userEvent.click(screen.getByLabelText('Sort by'))
    await userEvent.click(
      screen.getByRole('option', { name: 'Deployed (latest first)' })
    )
    await expect.poll(() => searchState().sort).toBe('deployed_at')
    await expect
      .poll(() => lastList(seen).searchParams.get('sort'))
      .toBe('deployed_at')
    await expect
      .element(head('Deployed'))
      .toHaveAttribute('aria-sort', 'descending')
    await expect.element(head('Created')).not.toHaveAttribute('aria-sort')
    await expect
      .element(
        screen.getByText('Releases that are not deployed are listed last.')
      )
      .toBeVisible()

    await userEvent.click(screen.getByLabelText('Sort by'))
    await userEvent.click(
      screen.getByRole('option', { name: 'Created (newest first)' })
    )
    await expect.poll(() => searchState().sort).toBeUndefined()
    await expect.poll(() => lastList(seen).searchParams.has('sort')).toBe(false)
  })

  it('Reset clears filters but keeps sort', async () => {
    const { client } = api(() => page(ROWS))
    const screen = await renderPage(client, {
      status: 'failed',
      sort: 'deployed_at',
    })
    await expect.element(screen.getByText('1.9.0')).toBeVisible()
    await userEvent.click(
      screen.getByRole('search').getByRole('button', { name: 'Reset' })
    )
    await expect.poll(() => searchState().status).toBeUndefined()
    expect(searchState().sort).toBe('deployed_at')
  })

  it('invalid URL values (environment=dev, sort=version, release=x) are ignored and not sent', async () => {
    const { client, seen } = api(() => page(ROWS))
    const screen = await renderPage(client, {
      environment: 'dev',
      sort: 'version',
      release: 'x',
    })
    await expect.element(screen.getByText('1.9.0')).toBeVisible()
    const url = lastList(seen)
    expect(url.searchParams.has('environment')).toBe(false)
    expect(url.searchParams.has('sort')).toBe(false)
    expect(screen.getByRole('dialog').elements()).toHaveLength(0)
  })

  it('pagination: next page sends offset 20', async () => {
    const { client, seen } = api(() => page(ROWS, 45))
    const screen = await renderPage(client)
    await expect.element(screen.getByText('1.9.0')).toBeVisible()
    await userEvent.click(
      screen.getByRole('button', { name: 'Go to next page' })
    )
    await expect
      .poll(() => lastList(seen).searchParams.get('offset'))
      .toBe('20')
    expect(searchState().page).toBe(2)
  })

  it('opening a release sets search.release; closing removes it and focus returns to the opener', async () => {
    const { client } = fakeApi((req) => {
      const path = new URL(req.url).pathname
      return path === LIST
        ? page(ROWS)
        : path === '/api/v1/releases/live'
          ? page([])
          : apiError(500, 'internal_error')
    })
    const screen = await renderPage(client)
    await expect.element(screen.getByText('1.9.0')).toBeVisible()
    const opener = screen.getByRole('button', {
      name: 'Open release 1.9.0 of admin (Staging)',
    })
    await userEvent.click(opener)
    await expect.poll(() => searchState().release).toBe(ID(2))
    await userEvent.keyboard('{Escape}')
    await expect.poll(() => searchState().release).toBeUndefined()
    await expect
      .poll(() => document.activeElement?.getAttribute('aria-label'))
      .toBe('Open release 1.9.0 of admin (Staging)')
  })
})

describe('ReleasesTable delete', () => {
  it('the page has no Delete button outside the detail sheet', async () => {
    const { client } = api(() => page(ROWS))
    const screen = await renderPage(client)
    await expect.element(screen.getByText('1.9.0')).toBeVisible()
    expect(
      screen.getByRole('button', { name: /delete/i }).elements()
    ).toHaveLength(0)
  })

  it('delete from the sheet: the sheet closes, the list refetches, "This release no longer exists" never renders, the detail query is removed, and focus lands on the "All releases" heading', async () => {
    let deleted = false
    const qc = testQueryClient()
    const { client, seen } = fakeApi((req) => {
      const path = new URL(req.url).pathname
      if (req.method === 'DELETE') {
        deleted = true
        return new Response(null, { status: 204 })
      }
      if (path === `/api/v1/releases/${REL}`)
        return deleted ? apiError(404, 'not_found') : json(detail())
      if (path === LIST) return page(deleted ? [] : [summary({ id: REL })])
      return page([])
    })
    const screen = await renderPage(client, { release: REL }, qc)
    await userEvent.click(
      screen.getByRole('button', { name: 'Delete release', exact: true })
    )
    await userEvent.click(
      screen
        .getByRole('alertdialog')
        .getByRole('button', { name: 'Delete release' })
    )
    await expect.poll(() => searchState().release).toBeUndefined()
    await expect
      .poll(() => document.activeElement?.id)
      .toBe('releases-all-heading')
    await expect.poll(() => listReqs(seen).length).toBe(2)
    await expect
      .poll(() => qc.getQueryState(['releases', 'detail', REL]))
      .toBeUndefined()
    expect(document.body.textContent).not.toContain(
      'This release no longer exists'
    )
    expect(
      seen.filter(
        (r) =>
          r.method === 'GET' &&
          new URL(r.url).pathname === `/api/v1/releases/${REL}`
      )
    ).toHaveLength(1)
    expect(listRows().some((r) => r.textContent!.includes('1.4.0'))).toBe(false)
  })
})
