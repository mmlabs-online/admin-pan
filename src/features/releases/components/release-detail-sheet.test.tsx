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
import { userEvent } from 'vitest/browser'
import { type AdminPermission } from '@/lib/permissions/registry'
import { ReleaseDetailSheet } from './release-detail-sheet'
import { REL, detail } from './test-fixtures'

// The sheet renders router <Link>s, so it needs a router around it.
function show(
  client: ApiClient,
  qc = testQueryClient(),
  opts: {
    granted?: AdminPermission[]
    onClose?: () => void
    onDeleted?: (id: string) => void
  } = {}
) {
  const root = createRootRoute()
  const router = createRouter({
    routeTree: root.addChildren([
      createRoute({
        getParentRoute: () => root,
        path: '/',
        component: () => (
          <ReleaseDetailSheet
            releaseId={REL}
            onClose={opts.onClose ?? (() => {})}
            onDeleted={opts.onDeleted}
            api={client}
          />
        ),
      }),
      createRoute({
        getParentRoute: () => root,
        path: '/bug-reports',
        component: () => null,
      }),
    ]),
    history: createMemoryHistory({ initialEntries: ['/'] }),
  })
  const tree = (
    <QueryClientProvider client={qc}>
      <RouterProvider router={router} />
    </QueryClientProvider>
  )
  return render(
    opts.granted ? (
      <WithPermissions granted={opts.granted}>{tree}</WithPermissions>
    ) : (
      tree
    )
  )
}

const withRelease = (r: ReturnType<typeof detail>) => fakeApi(() => json(r))

const dialogText = () => document.querySelector('[role=dialog]')!.textContent!
const anchors = () =>
  Array.from(document.querySelectorAll<HTMLAnchorElement>('[role=dialog] a'))

describe('ReleaseDetailSheet', () => {
  it('loading state while GET /releases/{id} is held', async () => {
    const { client } = fakeApi(() => new Promise<Response>(() => {}))
    const screen = await show(client)
    await expect
      .element(screen.getByRole('status'))
      .toHaveTextContent('Loading release…')
  })

  it('full record shows every field', async () => {
    const { client, seen } = withRelease(detail())
    const screen = await show(client)
    await expect.element(screen.getByText('Fix the save button')).toBeVisible()
    expect(new URL(seen[0].url).pathname).toBe(`/api/v1/releases/${REL}`)
    for (const s of [
      'Release 1.4.0',
      'stoktok',
      'Production',
      'Deployed',
      'abcdef1234567890abcdef1234567890abcdef12',
      'App release report',
      'ghcr.io/org/stoktok',
      `sha256:${'a'.repeat(64)}`,
      'STK-12',
      'Low risk',
      REL,
    ])
      expect(dialogText()).toContain(s)
    for (const href of [
      'https://github.com/org/repo/pull/5',
      'https://github.com/org/repo/pull/7',
      'https://github.com/org/repo/actions/runs/1',
    ]) {
      const a = document.querySelector(`a[href="${href}"]`)
      expect(a).not.toBeNull()
      expect(a!.getAttribute('rel')).toBe('noopener noreferrer')
    }
  })

  it('empty record: unknowns, none and empty lists', async () => {
    const { client } = withRelease(
      detail({
        git_sha: null,
        has_migrations: null,
        deployed_at: null,
        status: 'pending',
        deploy_run_url: null,
        deployment_pr: null,
        images: [],
        changes: [],
        bug_reports: { open: 0, done: 0 },
      })
    )
    const screen = await show(client)
    await expect.element(screen.getByText('No images reported')).toBeVisible()
    const t = dialogText()
    for (const s of [
      'Unknown (record created from a deploy report)',
      'Unknown',
      'Not deployed',
      'None',
      'No changes reported',
    ])
      expect(t).toContain(s)
    expect(anchors()).toHaveLength(0)
  })

  it('http:, javascript: and data: URLs are plain text, not links', async () => {
    const { client } = withRelease(
      detail({
        deployment_pr: 'http://example.com/pr',
        deploy_run_url: 'javascript:alert(1)',
        changes: [
          {
            title: 'x',
            pr_url: 'data:text/html,hi',
            ticket_id: null,
            risk: null,
          },
        ],
      })
    )
    const screen = await show(client)
    await expect
      .element(screen.getByText('http://example.com/pr'))
      .toBeVisible()
    expect(dialogText().match(/not linked: not an https URL/g)).toHaveLength(3)
    const hrefs = anchors().map((a) => a.getAttribute('href'))
    expect(hrefs.every((h) => h!.startsWith('/bug-reports'))).toBe(true)
  })

  it('an HTML title renders as text (no img element)', async () => {
    const { client } = withRelease(
      detail({
        changes: [
          {
            title: '<img src=x onerror=alert(1)>',
            pr_url: 'https://github.com/org/repo/pull/5',
            ticket_id: null,
            risk: null,
          },
        ],
      })
    )
    const screen = await show(client)
    await expect
      .element(screen.getByText('<img src=x onerror=alert(1)>'))
      .toBeVisible()
    expect(document.querySelector('[role=dialog] img')).toBeNull()
  })

  it('counts link to /bug-reports filtered by release; a zero count is plain text', async () => {
    const { client } = withRelease(
      detail({ bug_reports: { open: 2, done: 0 } })
    )
    const screen = await show(client)
    await expect
      .element(screen.getByRole('link', { name: '2 open' }))
      .toHaveAttribute('href', `/bug-reports?release=${REL}&status=open`)
    await expect
      .element(screen.getByRole('link', { name: 'All linked bug reports' }))
      .toHaveAttribute('href', `/bug-reports?release=${REL}`)
    expect(
      screen.getByRole('link', { name: '0 done' }).elements()
    ).toHaveLength(0)
    expect(dialogText()).toContain('0 done')
  })

  it('done count links with status=done; 0/0 shows no link', async () => {
    const { client } = withRelease(
      detail({ bug_reports: { open: 0, done: 3 } })
    )
    const screen = await show(client)
    await expect
      .element(screen.getByRole('link', { name: '3 done' }))
      .toHaveAttribute('href', `/bug-reports?release=${REL}&status=done`)
  })

  it('0/0 shows no link', async () => {
    const none = await show(
      withRelease(detail({ bug_reports: { open: 0, done: 0 } })).client
    )
    await expect.element(none.getByText('0 open')).toBeVisible()
    expect(
      anchors().filter((a) =>
        a.getAttribute('href')!.startsWith('/bug-reports')
      )
    ).toHaveLength(0)
  })

  it('404 shows "This release no longer exists." and invalidates list and live', async () => {
    const qc = testQueryClient()
    qc.setQueryData(['releases', 'list', {}], { items: [] })
    qc.setQueryData(['releases', 'live', {}], { items: [] })
    const { client } = fakeApi(() => apiError(404, 'not_found'))
    const screen = await show(client, qc)
    await expect
      .element(screen.getByText('This release no longer exists.'))
      .toBeVisible()
    await expect
      .poll(() => [
        qc.getQueryState(['releases', 'list', {}])?.isInvalidated,
        qc.getQueryState(['releases', 'live', {}])?.isInvalidated,
      ])
      .toEqual([true, true])
  })

  it('403 shows the inline ForbiddenPanel; 500 shows alert and Retry', async () => {
    const forbidden = fakeApi(() => apiError(403, 'permission_denied'))
    const a = await show(forbidden.client)
    await expect.element(a.getByRole('alert')).toHaveTextContent(/permission/i)
    await a.unmount()

    let fail = true
    const { client } = fakeApi(() =>
      fail ? apiError(500, 'internal_error') : json(detail())
    )
    const b = await show(client)
    await expect
      .element(b.getByRole('alert'))
      .toHaveTextContent("Couldn't load this release.")
    fail = false
    await userEvent.click(b.getByRole('button', { name: 'Retry' }))
    await expect.element(b.getByText('Fix the save button')).toBeVisible()
  })

  it('Delete button: shown with admin:*, hidden without it', async () => {
    const { client } = withRelease(detail())
    const yes = await show(client, testQueryClient(), { granted: ['admin:*'] })
    await expect
      .element(yes.getByRole('button', { name: 'Delete release' }))
      .toBeVisible()
    await yes.unmount()
    const no = await show(client, testQueryClient(), {
      granted: ['admin:audit:read'],
    })
    await expect.element(no.getByText('Fix the save button')).toBeVisible()
    expect(
      no.getByRole('button', { name: 'Delete release' }).elements()
    ).toHaveLength(0)
  })

  it('no Delete button while the detail is loading or failed', async () => {
    const loading = fakeApi(() => new Promise<Response>(() => {}))
    const a = await show(loading.client)
    await expect.element(a.getByRole('status')).toBeVisible()
    expect(a.getByRole('button', { name: /delete/i }).elements()).toHaveLength(
      0
    )
    await a.unmount()
    const failed = fakeApi(() => apiError(500, 'internal_error'))
    const b = await show(failed.client)
    await expect.element(b.getByRole('alert')).toBeVisible()
    expect(b.getByRole('button', { name: /delete/i }).elements()).toHaveLength(
      0
    )
  })
})
