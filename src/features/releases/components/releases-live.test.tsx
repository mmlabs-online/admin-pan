import { QueryClientProvider } from '@tanstack/react-query'
import { type ApiClient } from '@/api'
import { apiError, fakeApi, testQueryClient } from '@/test-utils/api'
import { describe, expect, it } from 'vitest'
import { render } from 'vitest-browser-react'
import { userEvent } from 'vitest/browser'
import { type ReleasesSearch } from '../data/search'
import { ReleasesLive } from './releases-live'
import { page, summary } from './test-fixtures'

const ID = (n: number) => `0b9c6a2e-3f5d-4c1a-9a7e-1d2f3a4b5c${10 + n}`

const show = (
  client: ApiClient,
  search: Partial<ReleasesSearch> = {},
  onOpen: (id: string) => void = () => {}
) =>
  render(
    <QueryClientProvider client={testQueryClient()}>
      <ReleasesLive
        search={search}
        api={client}
        onOpen={(row) => onOpen(row.id)}
      />
    </QueryClientProvider>
  )

describe('ReleasesLive', () => {
  it('loading: section aria-busy and "Loading live releases…"', async () => {
    const { client } = fakeApi(() => new Promise<Response>(() => {}))
    const screen = await show(client)
    await expect
      .element(screen.getByRole('status'))
      .toHaveTextContent('Loading live releases…')
    expect(document.querySelector('section')!.getAttribute('aria-busy')).toBe(
      'true'
    )
  })

  it('rows render in API order (not re-sorted)', async () => {
    const { client } = fakeApi(() =>
      page([
        summary({ id: ID(1), app_key: 'zeta' }),
        summary({ id: ID(2), app_key: 'alpha', environment: 'staging' }),
        summary({ id: ID(3), app_key: 'alpha', git_sha: null }),
      ])
    )
    const screen = await show(client)
    await expect.element(screen.getByText('zeta')).toBeVisible()
    const rows = Array.from(document.querySelectorAll('tbody tr')).map(
      (r) => r.textContent
    )
    expect(rows).toHaveLength(3)
    expect(rows[0]).toContain('zeta')
    expect(rows[1]).toContain('alphaStaging')
    expect(rows[2]).toContain('alphaProduction')
    expect(rows[2]).toContain('Unknown')
    expect(rows[0]).toContain('abcdef123456')
  })

  it('request is GET /releases/live with limit=100 and offset=0', async () => {
    const { client, seen } = fakeApi(() => page([summary()]))
    const screen = await show(client)
    await expect.element(screen.getByText('stoktok')).toBeVisible()
    const url = new URL(seen[0].url)
    expect(seen[0].method).toBe('GET')
    expect(url.pathname).toBe('/api/v1/releases/live')
    expect(url.searchParams.get('limit')).toBe('100')
    expect(url.searchParams.get('offset')).toBe('0')
  })

  it('follows the app and environment filters, never status or dates', async () => {
    const { client, seen } = fakeApi(() => page([summary()]))
    const screen = await show(client, {
      app: 'stoktok',
      environment: 'staging',
      status: 'failed',
      from: '2026-11-01',
      to: '2026-11-02',
      sort: 'deployed_at',
    })
    await expect.element(screen.getByText('stoktok')).toBeVisible()
    const url = new URL(seen[0].url)
    expect([...url.searchParams.keys()].sort()).toEqual([
      'app',
      'environment',
      'limit',
      'offset',
    ])
  })

  it('empty, and filtered-empty copy', async () => {
    const { client } = fakeApi(() => page([]))
    const screen = await show(client)
    await expect.element(screen.getByText(/Nothing is live yet/)).toBeVisible()
    await screen.unmount()
    const again = await show(client, { app: 'admin' })
    await expect
      .element(
        again.getByText(
          'No live release matches the app and environment filters.'
        )
      )
      .toBeVisible()
  })

  it('total > items shows "Showing the first N of M"', async () => {
    const { client } = fakeApi(() => page([summary()], 130))
    const screen = await show(client)
    await expect
      .element(
        screen.getByText(
          'Showing the first 1 of 130 live releases. Filter by app to see the rest.'
        )
      )
      .toBeVisible()
  })

  it('error shows alert and Retry refetches', async () => {
    let fail = true
    const { client, seen } = fakeApi(() =>
      fail ? apiError(500, 'internal_error') : page([summary()])
    )
    const screen = await show(client)
    await expect.element(screen.getByRole('alert')).toBeVisible()
    fail = false
    await userEvent.click(screen.getByRole('button', { name: 'Retry' }))
    await expect.element(screen.getByText('stoktok')).toBeVisible()
    expect(seen).toHaveLength(2)
  })

  it('403 shows the inline ForbiddenPanel', async () => {
    const { client } = fakeApi(() => apiError(403, 'permission_denied'))
    const screen = await show(client)
    await expect
      .element(screen.getByRole('alert'))
      .toHaveTextContent(/permission/i)
  })

  it('the Version button opens the detail', async () => {
    const opened: string[] = []
    const { client } = fakeApi(() => page([summary()]))
    const screen = await show(client, {}, (id) => opened.push(id))
    await userEvent.click(
      screen.getByRole('button', {
        name: 'Open release 1.4.0 of stoktok (Production)',
      })
    )
    expect(opened).toEqual([summary().id])
  })
})
