import { useState } from 'react'
import { QueryClientProvider } from '@tanstack/react-query'
import { type ApiClient, type components } from '@/api'
import { apiError, fakeApi, json, testQueryClient } from '@/test-utils/api'
import { describe, expect, it } from 'vitest'
import { render } from 'vitest-browser-react'
import { userEvent } from 'vitest/browser'
import { type NavigateFn } from '@/hooks/use-table-url-state'
import { toAuditRange } from '@/features/audit-log/lib/format'
import { BugReportsTable } from './bug-reports-table'

type Item = components['schemas']['BugReportListItem']

const ID = '0b9c6a2e-3f5d-4c1a-9a7e-1d2f3a4b5c01'
const R1 = '0b9c6a2e-3f5d-4c1a-9a7e-1d2f3a4b5c11'
const R2 = '0b9c6a2e-3f5d-4c1a-9a7e-1d2f3a4b5c12'
const R3 = '0b9c6a2e-3f5d-4c1a-9a7e-1d2f3a4b5c13'
const R4 = '0b9c6a2e-3f5d-4c1a-9a7e-1d2f3a4b5c14'
const REL = '0b9c6a2e-3f5d-4c1a-9a7e-1d2f3a4b5c09'

const release = (version: string): Item['release'] => ({
  id: REL,
  app_key: 'stoktok',
  version,
  environment: 'production',
  status: 'deployed',
  changes_count: 0,
  created_at: '2026-11-01T00:00:00Z',
  updated_at: '2026-11-01T00:00:00Z',
  created_via: 'app',
  deploy_run_url: null,
  deployed_at: null,
  deployment_pr: null,
  git_sha: null,
  has_migrations: null,
})

const item = (over: Partial<Item> & { id: string }): Item => ({
  app_key: 'stoktok',
  app_version: '1.4.0',
  created_at: '2026-11-10T09:00:00Z',
  updated_at: '2026-11-10T09:00:00Z',
  description_preview: 'Button does nothing',
  handled_at: null,
  handler: null,
  org_id: null,
  release: release('1.4.0'),
  release_match: 'reported',
  reporter: { id: ID, display_name: 'Alice', email: 'alice@example.com' },
  status: 'open',
  ...over,
})

const ROWS: Item[] = [
  item({ id: R1 }),
  item({
    id: R2,
    created_at: '2026-11-05T09:00:00Z',
    description_preview: 'Crash on save',
    app_version: null,
    release: release('2.0.0'),
    release_match: 'inferred',
    reporter: { id: ID, display_name: null, email: 'bob@example.com' },
    status: 'done',
  }),
  item({
    id: R3,
    description_preview: 'Slow list',
    release: null,
    release_match: 'none',
  }),
  item({
    id: R4,
    description_preview: 'Old report',
    release: null,
    release_match: 'reported',
  }),
]

const page = (items = ROWS, total = items.length) =>
  json({ items, total, limit: 20, offset: 0 })

function Harness({
  client,
  initial = {},
}: {
  client: ApiClient
  initial?: Record<string, unknown>
}) {
  const [search, setSearch] = useState<Record<string, unknown>>(initial)
  const navigate: NavigateFn = ({ search: next }) => {
    if (next === true) return
    setSearch((prev) => (typeof next === 'function' ? next(prev) : next))
  }
  return (
    <QueryClientProvider client={testQueryClient()}>
      <div data-testid='search'>{JSON.stringify(search)}</div>
      <BugReportsTable search={search} navigate={navigate} api={client} />
    </QueryClientProvider>
  )
}

const renderTable = (client: ApiClient, initial?: Record<string, unknown>) =>
  render(<Harness client={client} initial={initial} />)

const lastUrl = (seen: Request[]) => new URL(seen[seen.length - 1].url)
const searchState = () =>
  JSON.parse(document.querySelector('[data-testid=search]')!.textContent!)

describe('BugReportsTable states', () => {
  it('loading: table aria-busy and "Loading bug reports…" status', async () => {
    const { client } = fakeApi(() => new Promise<Response>(() => {}))
    const screen = await renderTable(client)
    await expect
      .element(screen.getByRole('status'))
      .toHaveTextContent('Loading bug reports…')
    await expect
      .element(screen.getByRole('table', { name: 'Bug reports' }))
      .toHaveAttribute('aria-busy', 'true')
  })

  it('renders rows in API order with all six columns plus Created', async () => {
    const { client } = fakeApi(() => page())
    const screen = await renderTable(client)
    await expect.element(screen.getByText('Crash on save')).toBeVisible()
    const heads = Array.from(document.querySelectorAll('thead th')).map((h) =>
      h.textContent?.trim()
    )
    expect(heads).toEqual([
      'Created',
      'App',
      'Description',
      'Reporter',
      'Status',
      'App version',
      'Release',
    ])
    const rows = Array.from(document.querySelectorAll('tbody tr'))
    expect(rows).toHaveLength(4)
    expect(rows[0].textContent).toContain('Button does nothing')
    expect(rows[0].textContent).toContain('stoktok')
    expect(rows[0].textContent).toContain('Open')
    expect(rows[0].textContent).toContain('1.4.0')
    expect(rows[1].textContent).toContain('Done')
    await expect
      .element(screen.getByRole('status'))
      .toHaveTextContent('4 reports, page 1 of 1')
  })

  it('reporter shows display_name or the short id; no email in the list DOM', async () => {
    const { client } = fakeApi(() => page())
    const screen = await renderTable(client)
    await expect.element(screen.getByText('Crash on save')).toBeVisible()
    const rows = Array.from(document.querySelectorAll('tbody tr'))
    expect(rows[0].textContent).toContain('Alice')
    expect(rows[1].textContent).toContain(ID.slice(0, 8))
    expect(document.body.textContent).not.toContain('@')
  })

  it('release column shows version, "Guess", "No release" and "Linked release deleted"', async () => {
    const { client } = fakeApi(() => page())
    const screen = await renderTable(client)
    await expect.element(screen.getByText('Crash on save')).toBeVisible()
    const rows = Array.from(document.querySelectorAll('tbody tr'))
    expect(rows[0].textContent).toContain('1.4.0 (production)')
    expect(rows[0].textContent).not.toContain('Guess')
    expect(rows[1].textContent).toContain('2.0.0 (production)')
    expect(rows[1].textContent).toContain('Guess')
    expect(rows[2].textContent).toContain('No release')
    expect(rows[3].textContent).toContain('Linked release deleted')
  })

  it('empty (no filters) and filtered-empty with Reset', async () => {
    const { client } = fakeApi(() => page([]))
    const screen = await renderTable(client)
    await expect
      .element(screen.getByRole('cell', { name: 'No bug reports yet.' }))
      .toBeVisible()
    await screen.unmount()
    const again = await renderTable(client, { status: 'done' })
    await expect
      .element(
        again.getByRole('cell', {
          name: /No bug reports match these filters\./,
        })
      )
      .toBeVisible()
    await userEvent.click(
      again.getByRole('cell').getByRole('button', { name: 'Reset' })
    )
    await expect.poll(() => searchState().status).toBeUndefined()
  })

  it('error shows alert and Retry refetches', async () => {
    let fail = true
    const { client, seen } = fakeApi(() =>
      fail ? apiError(500, 'internal_error') : page()
    )
    const screen = await renderTable(client)
    await expect
      .element(screen.getByRole('alert'))
      .toHaveTextContent("Couldn't load bug reports.")
    fail = false
    await userEvent.click(screen.getByRole('button', { name: 'Retry' }))
    await expect.element(screen.getByText('Crash on save')).toBeVisible()
    expect(seen.length).toBe(2)
  })

  it('422 shows the rejected-filters message and Reset clears filter keys', async () => {
    const { client } = fakeApi(() => apiError(422, 'validation_error', []))
    const screen = await renderTable(client, { status: 'done' })
    await expect
      .element(screen.getByRole('alert'))
      .toHaveTextContent('The API rejected these filters.')
    await userEvent.click(
      screen.getByRole('alert').getByRole('button', { name: 'Reset' })
    )
    expect(searchState().status).toBeUndefined()
  })

  it('403 renders the page ForbiddenPanel; no rows, no filters', async () => {
    const { client } = fakeApi(() =>
      apiError(403, 'permission_denied', { required: 'admin:bug-reports:read' })
    )
    const screen = await renderTable(client)
    await expect
      .element(screen.getByText('admin:bug-reports:read'))
      .toBeVisible()
    expect(screen.getByRole('table').elements()).toHaveLength(0)
    expect(screen.getByRole('search').elements()).toHaveLength(0)
  })
})

describe('BugReportsTable filters, paging and detail', () => {
  it('filters write URL keys, reset the page, and the request carries them', async () => {
    const { client, seen } = fakeApi(() => page(ROWS, 45))
    const screen = await renderTable(client, { page: 2 })
    await expect.element(screen.getByText('Crash on save')).toBeVisible()

    await userEvent.click(screen.getByLabelText('Status'))
    await userEvent.click(screen.getByRole('option', { name: 'Done' }))
    await expect.poll(() => searchState().status).toBe('done')
    expect(searchState().page).toBeUndefined()
    await expect
      .poll(() => lastUrl(seen).searchParams.get('status'))
      .toBe('done')

    await userEvent.fill(screen.getByLabelText('App key'), 'stoktok')
    await expect
      .poll(() => lastUrl(seen).searchParams.get('app_key'))
      .toBe('stoktok')
    expect(searchState().app).toBe('stoktok')

    await userEvent.fill(screen.getByLabelText('Release ID'), REL)
    await expect
      .poll(() => lastUrl(seen).searchParams.get('release_id'))
      .toBe(REL)
    expect(searchState().release).toBe(REL)
  })

  it('from and to days become local-day instants in the request and URL keys', async () => {
    const { client, seen } = fakeApi(() => page())
    await renderTable(client, { from: '2026-11-03', to: '2026-11-05' })
    await expect.poll(() => seen.length).toBeGreaterThan(0)
    const { from, to } = toAuditRange('2026-11-03', '2026-11-05')
    expect(lastUrl(seen).searchParams.get('from')).toBe(from)
    expect(lastUrl(seen).searchParams.get('to')).toBe(to)
  })

  it('invalid app key or release ID shows a linked field error and is not sent', async () => {
    const { client, seen } = fakeApi(() => page())
    const screen = await renderTable(client)
    await expect.element(screen.getByText('Crash on save')).toBeVisible()
    const rel = screen.getByLabelText('Release ID')
    await userEvent.fill(rel, 'alice@example.com')
    await expect.element(rel).toHaveAttribute('aria-invalid', 'true')
    await expect
      .element(screen.getByText('Enter a release ID (UUID).'))
      .toBeVisible()
    await userEvent.fill(screen.getByLabelText('App key'), 'Bad Key')
    await expect
      .element(screen.getByLabelText('App key'))
      .toHaveAttribute('aria-invalid', 'true')
    await new Promise((r) => setTimeout(r, 500))
    expect(seen).toHaveLength(1)
    expect(JSON.stringify(searchState())).not.toContain('@')
  })

  it('inverted date range: alert and no request', async () => {
    const { client, seen } = fakeApi(() => page())
    const screen = await renderTable(client, {
      from: '2026-11-05',
      to: '2026-11-03',
    })
    await expect
      .element(
        screen.getByText('Start date must be on or before the end date.')
      )
      .toBeVisible()
    await new Promise((r) => setTimeout(r, 200))
    expect(seen).toHaveLength(0)
  })

  it('pagination: next page sends offset 20', async () => {
    const { client, seen } = fakeApi(() => page(ROWS, 45))
    const screen = await renderTable(client)
    await expect.element(screen.getByText('Crash on save')).toBeVisible()
    await userEvent.click(
      screen.getByRole('button', { name: 'Go to next page' })
    )
    await expect.poll(() => lastUrl(seen).searchParams.get('offset')).toBe('20')
    expect(searchState().page).toBe(2)
  })

  it('opening a report sets search.report; closing removes it and focus returns to the row button', async () => {
    const { client } = fakeApi((req) =>
      new URL(req.url).pathname === '/api/v1/bug-reports'
        ? page()
        : apiError(500, 'internal_error')
    )
    const screen = await renderTable(client)
    await expect.element(screen.getByText('Crash on save')).toBeVisible()
    const opener = screen.getByRole('button', { name: 'Crash on save' })
    await userEvent.click(opener)
    await expect.poll(() => searchState().report).toBe(R2)
    await userEvent.keyboard('{Escape}')
    await expect.poll(() => searchState().report).toBeUndefined()
    await expect
      .poll(() => document.activeElement?.textContent)
      .toBe('Crash on save')
  })

  it("after filtering and opening a report, the search state and request URLs hold no '@'", async () => {
    const { client, seen } = fakeApi((req) =>
      new URL(req.url).pathname === '/api/v1/bug-reports'
        ? page()
        : apiError(500, 'internal_error')
    )
    const screen = await renderTable(client)
    await expect.element(screen.getByText('Crash on save')).toBeVisible()
    await userEvent.click(screen.getByLabelText('Status'))
    await userEvent.click(screen.getByRole('option', { name: 'Open' }))
    await userEvent.click(screen.getByRole('button', { name: 'Slow list' }))
    await expect.poll(() => searchState().report).toBe(R3)
    expect(JSON.stringify(searchState())).not.toContain('@')
    expect(
      seen.every((r) => !r.url.includes('@') && !r.url.includes('%40'))
    ).toBe(true)
  })
})
