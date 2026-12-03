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
import { toast } from 'sonner'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { render } from 'vitest-browser-react'
import { userEvent } from 'vitest/browser'
import { type AdminPermission } from '@/lib/permissions/registry'
import { ReleaseDetailSheet } from './release-detail-sheet'
import { REL, detail } from './test-fixtures'

vi.mock('sonner', async (orig) => ({
  ...(await orig()),
  toast: { success: vi.fn() },
}))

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

const isDelete = (r: Request) => r.method === 'DELETE'
const noContent = () => new Response(null, { status: 204 })
const LABEL = 'stoktok · Production · 1.4.0'

function server(del: (req: Request) => Response | Promise<Response>) {
  return fakeApi((req) => (isDelete(req) ? del(req) : json(detail())))
}

async function openDialog(
  client: ReturnType<typeof server>['client'],
  qc: QueryClient = testQueryClient(),
  opts: Parameters<typeof show>[2] = {}
) {
  const screen = await show(client, qc, { granted: ['admin:*'], ...opts })
  await userEvent.click(
    screen.getByRole('button', { name: 'Delete release', exact: true })
  )
  return { screen, dialog: screen.getByRole('alertdialog') }
}

describe('ReleaseDeleteDialog', () => {
  beforeEach(() => vi.clearAllMocks())

  it('confirmation names app, environment and version and states the recreate and bug-report sentences', async () => {
    const { client } = server(noContent)
    const { dialog } = await openDialog(client)
    await expect.element(dialog.getByText(LABEL)).toBeVisible()
    const t = document.querySelector('[role=alertdialog]')!.textContent!
    expect(t).toContain('A retried CI write may recreate this record.')
    expect(t).toContain('Linked bug reports lose their release link.')
  })

  it('Cancel sends no request and returns focus to the Delete button', async () => {
    const { client, seen } = server(noContent)
    const { screen, dialog } = await openDialog(client)
    await userEvent.click(dialog.getByRole('button', { name: 'Cancel' }))
    await expect.element(dialog).not.toBeInTheDocument()
    expect(seen.filter(isDelete)).toHaveLength(0)
    await expect
      .element(screen.getByRole('button', { name: 'Delete release' }))
      .toHaveFocus()
  })

  it('double click on Delete sends exactly one DELETE to /api/v1/releases/{REL}, without If-Match', async () => {
    const { client, seen } = server(noContent)
    const onDeleted = vi.fn()
    const { dialog } = await openDialog(client, testQueryClient(), {
      onDeleted,
    })
    await userEvent.dblClick(
      dialog.getByRole('button', { name: 'Delete release' })
    )
    await expect.poll(() => onDeleted.mock.calls.length).toBe(1)
    const dels = seen.filter(isDelete)
    expect(dels).toHaveLength(1)
    expect(new URL(dels[0].url).pathname).toBe(`/api/v1/releases/${REL}`)
    expect(dels[0].headers.has('if-match')).toBe(false)
  })

  it('not optimistic: while DELETE is held the dialog stays open with "Deleting…", Escape and Cancel do not close it, onDeleted not called', async () => {
    let release: () => void = () => {}
    const held = new Promise<Response>((res) => {
      release = () => res(noContent())
    })
    const { client } = server(() => held)
    const onDeleted = vi.fn()
    const { dialog } = await openDialog(client, testQueryClient(), {
      onDeleted,
    })
    await userEvent.click(
      dialog.getByRole('button', { name: 'Delete release' })
    )
    await expect
      .element(dialog.getByRole('button', { name: 'Deleting…' }))
      .toBeVisible()
    await userEvent.keyboard('{Escape}')
    await userEvent
      .click(dialog.getByRole('button', { name: 'Cancel' }), {
        force: true,
      })
      .catch(() => {})
    await expect.element(dialog).toBeVisible()
    expect(onDeleted).not.toHaveBeenCalled()
    release()
    await expect.poll(() => onDeleted.mock.calls.length).toBe(1)
  })

  it('success: invalidates releases list and live and bug-reports, never releases detail; toasts "Release … deleted."; calls onDeleted', async () => {
    const { client } = server(noContent)
    const qc = testQueryClient()
    const spy = vi.spyOn(qc, 'invalidateQueries')
    const onDeleted = vi.fn()
    const { dialog } = await openDialog(client, qc, { onDeleted })
    await userEvent.click(
      dialog.getByRole('button', { name: 'Delete release' })
    )
    await expect.poll(() => onDeleted.mock.calls.length).toBe(1)
    expect(onDeleted).toHaveBeenCalledWith(REL)
    const keys = spy.mock.calls.map((c) => JSON.stringify(c[0]?.queryKey))
    expect(keys).toContain(JSON.stringify(['releases', 'list']))
    expect(keys).toContain(JSON.stringify(['releases', 'live']))
    expect(keys).toContain(JSON.stringify(['bug-reports']))
    expect(keys).not.toContain(JSON.stringify(['releases']))
    expect(keys).not.toContain(JSON.stringify(['releases', 'detail']))
    expect(toast.success).toHaveBeenCalledWith(`Release ${LABEL} deleted.`)
  })

  it('404: treated as deleted, toast "This release was already deleted.", same invalidations, onDeleted called', async () => {
    const { client } = server(() => apiError(404, 'not_found'))
    const qc = testQueryClient()
    const spy = vi.spyOn(qc, 'invalidateQueries')
    const onDeleted = vi.fn()
    const { dialog } = await openDialog(client, qc, { onDeleted })
    await userEvent.click(
      dialog.getByRole('button', { name: 'Delete release' })
    )
    await expect.poll(() => onDeleted.mock.calls.length).toBe(1)
    expect(toast.success).toHaveBeenCalledWith(
      'This release was already deleted.'
    )
    const keys = spy.mock.calls.map((c) => JSON.stringify(c[0]?.queryKey))
    expect(keys).toContain(JSON.stringify(['releases', 'list']))
    expect(keys).toContain(JSON.stringify(['releases', 'live']))
    expect(keys).toContain(JSON.stringify(['bug-reports']))
  })

  it('403 on DELETE shows the inline forbidden panel in the dialog; dialog and sheet stay open', async () => {
    const { client } = server(() => apiError(403, 'admin_wildcard_required'))
    const onDeleted = vi.fn()
    const { dialog } = await openDialog(client, testQueryClient(), {
      onDeleted,
    })
    await userEvent.click(
      dialog.getByRole('button', { name: 'Delete release' })
    )
    await expect
      .element(dialog.getByText('Only super admins can do this'))
      .toBeVisible()
    expect(onDeleted).not.toHaveBeenCalled()
    expect(document.querySelector('[role=dialog]')).not.toBeNull()
  })

  it('500 with markup in message: fixed unknown-outcome copy only, no API text, no img element; list, live and bug-reports invalidated; dialog stays open', async () => {
    const { client } = server(() =>
      json(
        {
          error: {
            code: 'internal_error',
            message: '<img src=x onerror=alert(1)>',
            details: null,
          },
        },
        500
      )
    )
    const qc = testQueryClient()
    const spy = vi.spyOn(qc, 'invalidateQueries')
    const { dialog } = await openDialog(client, qc)
    await userEvent.click(
      dialog.getByRole('button', { name: 'Delete release' })
    )
    await expect
      .element(dialog.getByRole('alert'))
      .toHaveTextContent("We couldn't confirm the delete.")
    const el = document.querySelector('[role=alertdialog]')!
    expect(el.textContent).not.toContain('onerror')
    expect(el.querySelector('img')).toBeNull()
    const keys = spy.mock.calls.map((c) => JSON.stringify(c[0]?.queryKey))
    expect(keys).toContain(JSON.stringify(['releases', 'list']))
    expect(keys).toContain(JSON.stringify(['releases', 'live']))
    expect(keys).toContain(JSON.stringify(['bug-reports']))
  })

  it('422: fixed "refused" copy, no API text', async () => {
    const { client } = server(() => apiError(422, 'validation_error', []))
    const { dialog } = await openDialog(client)
    await userEvent.click(
      dialog.getByRole('button', { name: 'Delete release' })
    )
    await expect
      .element(dialog.getByRole('alert'))
      .toHaveTextContent(
        'The API refused to delete this release. Reload and try again.'
      )
    expect(
      document.querySelector('[role=alertdialog]')!.textContent
    ).not.toContain('server text')
  })

  it('the label is the value at open, even if the detail refetches with a new version', async () => {
    let version = '1.4.0'
    const { client } = fakeApi((req) =>
      isDelete(req) ? noContent() : json(detail({ version }))
    )
    const qc = testQueryClient()
    const { dialog } = await openDialog(client, qc)
    version = '9.9.9'
    await qc.invalidateQueries({ queryKey: ['releases', 'detail'] })
    await expect
      .poll(
        () =>
          qc.getQueryData<{ version: string }>(['releases', 'detail', REL])
            ?.version
      )
      .toBe('9.9.9')
    await expect.element(dialog.getByText(LABEL)).toBeVisible()
  })
})
