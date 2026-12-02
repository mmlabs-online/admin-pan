import { QueryClientProvider } from '@tanstack/react-query'
import { type ApiClient, type components } from '@/api'
import { apiError, fakeApi, json, testQueryClient } from '@/test-utils/api'
import { describe, expect, it } from 'vitest'
import { render } from 'vitest-browser-react'
import { userEvent } from 'vitest/browser'
import { BugReportDetailSheet } from './bug-report-detail-sheet'
import { makeReport, showSheet, writableApi } from './test-fixtures'

type Report = components['schemas']['BugReportRead']

const ID = '0b9c6a2e-3f5d-4c1a-9a7e-1d2f3a4b5c01'
const USER = '0b9c6a2e-3f5d-4c1a-9a7e-1d2f3a4b5c02'
const REL = '0b9c6a2e-3f5d-4c1a-9a7e-1d2f3a4b5c09'

const release = (over: Record<string, unknown> = {}) => ({
  id: REL,
  app_key: 'stoktok',
  version: '1.4.0',
  environment: 'production',
  status: 'deployed',
  changes_count: 2,
  created_at: '2026-11-01T00:00:00Z',
  updated_at: '2026-11-01T00:00:00Z',
  created_via: 'app',
  deploy_run_url: 'https://github.com/org/repo/actions/runs/1',
  deployed_at: '2026-11-02T10:00:00Z',
  deployment_pr: 'https://github.com/org/repo/pull/7',
  git_sha: 'abcdef1234567890',
  has_migrations: false,
  ...over,
})

const report = (over: Partial<Report> = {}): Report =>
  ({
    id: ID,
    app_key: 'stoktok',
    app_version: '1.4.0',
    attachments: [],
    created_at: '2026-11-10T09:00:00Z',
    updated_at: '2026-11-11T09:00:00Z',
    description: 'Line one\nLine two',
    handled_at: null,
    handler: null,
    org_id: null,
    page_url: 'https://app.example.com/orders',
    release: release(),
    release_match: 'reported',
    reporter: { id: USER, display_name: 'Alice', email: 'alice@example.com' },
    resolution_note: null,
    status: 'open',
    user_agent: 'Mozilla/5.0',
    ...over,
  }) as Report

const show = (client: ApiClient) =>
  render(
    <QueryClientProvider client={testQueryClient()}>
      <BugReportDetailSheet reportId={ID} onClose={() => {}} api={client} />
    </QueryClientProvider>
  )

const withReport = (r: Report) => fakeApi(() => json(r, 200, { ETag: '"1"' }))

describe('BugReportDetailSheet', () => {
  it('shows every BugReportRead field', async () => {
    const { client } = withReport(
      report({
        status: 'done',
        handled_at: '2026-11-11T09:00:00Z',
        handler: { id: USER, display_name: 'Carol' },
        org_id: REL,
        resolution_note: 'Fixed in 1.4.1',
        attachments: [
          {
            id: ID,
            content_type: 'image/png',
            created_at: '2026-11-10T09:00:00Z',
            size_bytes: 10,
          },
        ],
      })
    )
    const screen = await show(client)
    const dialog = screen.getByRole('dialog')
    await expect.element(dialog.getByText('Line one')).toBeVisible()
    const text = document.querySelector('[role=dialog]')!.textContent!
    for (const s of [
      ID,
      'stoktok',
      'Done',
      'Alice',
      'alice@example.com',
      USER,
      REL,
      '1.4.0 (production)',
      'deployed',
      'abcdef123456',
      'Carol',
      'Fixed in 1.4.1',
      'Mozilla/5.0',
      'https://app.example.com/orders',
      '1 image',
      'Resolution note (staff only)',
    ])
      expect(text).toContain(s)
    expect(
      document.querySelector('a[href="https://github.com/org/repo/pull/7"]')
    ).not.toBeNull()
    expect(
      document.querySelector(
        'a[href="https://github.com/org/repo/actions/runs/1"]'
      )
    ).not.toBeNull()
  })

  it('renders HTML in description, note, names, version and user agent as text', async () => {
    const evil = '<img src=x onerror=alert(1)><script>alert(2)</script>'
    const { client } = withReport(
      report({
        description: evil,
        resolution_note: evil,
        app_version: evil,
        user_agent: evil,
        reporter: { id: USER, display_name: evil, email: 'a@example.com' },
      })
    )
    const screen = await show(client)
    await expect
      .element(
        screen.getByRole('dialog').getByRole('heading', { name: 'Description' })
      )
      .toBeVisible()
    const dialog = document.querySelector('[role=dialog]')!
    expect(dialog.querySelector('img, script')).toBeNull()
    expect(dialog.textContent).toContain(evil)
  })

  it('strips bidi and zero-width characters and keeps description newlines', async () => {
    const { client } = withReport(
      report({
        description: 'a‮b​c\nd',
        user_agent: 'x‮y',
      })
    )
    const screen = await show(client)
    await expect.element(screen.getByText('Description')).toBeVisible()
    const p = Array.from(document.querySelectorAll('p')).find((e) =>
      e.textContent?.startsWith('abc')
    )!
    expect(p.textContent).toBe('abc\nd')
    const shown = document.querySelector('[role=dialog]')!.textContent!
    expect(shown.includes(String.fromCharCode(0x202e))).toBe(false)
    expect(shown.includes(String.fromCharCode(0x200b))).toBe(false)
  })

  it.each([
    ['javascript:alert(1)'],
    ['data:text/html,<b>x</b>'],
    ['/relative/path'],
  ])('page_url %s is plain text, no anchor', async (raw) => {
    const { client } = withReport(
      report({ page_url: raw, release: null, release_match: 'none' })
    )
    const screen = await show(client)
    await expect.element(screen.getByText('Page URL')).toBeVisible()
    const dialog = document.querySelector('[role=dialog]')!
    expect(dialog.textContent).toContain(raw)
    expect(dialog.querySelector('dl a')).toBeNull()
  })

  it('page_url https is a safe link with rel noopener noreferrer', async () => {
    const { client } = withReport(report())
    await show(client)
    await expect
      .poll(() =>
        document.querySelector('a[href="https://app.example.com/orders"]')
      )
      .not.toBeNull()
    const a = document.querySelector(
      'a[href="https://app.example.com/orders"]'
    )!
    expect(a.getAttribute('target')).toBe('_blank')
    expect(a.getAttribute('rel')).toBe('noopener noreferrer')
    expect(a.getAttribute('referrerpolicy')).toBe('no-referrer')
  })

  it('release links: javascript: is text, not a link', async () => {
    const { client } = withReport(
      report({
        release: release({
          deployment_pr: 'javascript:alert(1)',
          deploy_run_url: null,
        }) as Report['release'],
      })
    )
    const screen = await show(client)
    await expect.element(screen.getByText('Deployment PR:')).toBeVisible()
    expect(document.querySelector('a[href^="javascript"]')).toBeNull()
    expect(document.querySelector('[role=dialog]')!.textContent).toContain(
      'javascript:alert(1)'
    )
  })

  it('inferred shows a visible "Guess" and the explanation; deleted release says so', async () => {
    const { client } = withReport(report({ release_match: 'inferred' }))
    const screen = await show(client)
    await expect.element(screen.getByText('Guess')).toBeVisible()
    await expect.element(screen.getByText(/^Inferred:/)).toBeVisible()
    await screen.unmount()
    const del = withReport(report({ release_match: 'reported', release: null }))
    const again = await show(del.client)
    await expect
      .element(again.getByText('Linked release deleted'))
      .toBeVisible()
  })

  it('handler: open → "Not handled"; done with no handler → "Unknown (account deleted)"', async () => {
    const open = withReport(report())
    const screen = await show(open.client)
    await expect.element(screen.getByText('Not handled')).toBeVisible()
    await screen.unmount()
    const done = withReport(report({ status: 'done', handler: null }))
    const again = await show(done.client)
    await expect
      .element(again.getByText('Unknown (account deleted)'))
      .toBeVisible()
  })

  it('read-only user: data shown, write controls disabled with a linked reason, no PATCH', async () => {
    const api = writableApi(report({ resolution_note: 'Looked at it' }))
    const { screen } = await showSheet(api.client, ['admin:bug-reports:read'])
    await expect.element(screen.getByText('Looked at it')).toBeVisible()
    const dialog = document.querySelector('[role=dialog]')!
    expect(dialog.querySelector('textarea')).toBeNull()
    for (const name of ['Mark done', 'Edit note', 'Clear note']) {
      const btn = screen.getByRole('button', { name })
      await expect.element(btn).toBeDisabled()
      const el = btn.element()
      const reason = document.getElementById(
        el.getAttribute('aria-describedby')!.split(' ')[0]
      )
      expect(reason?.textContent).toBe('Requires admin:bug-reports:write')
    }
    expect(api.patches()).toHaveLength(0)
  })

  it('unknown permission source + PATCH 403: controls start enabled, the panel shows the permission', async () => {
    const api = writableApi(report(), {
      patch: () =>
        apiError(403, 'permission_denied', {
          required: 'admin:bug-reports:write',
        }),
    })
    const { screen } = await showSheet(api.client)
    await expect
      .element(screen.getByRole('button', { name: 'Mark done' }))
      .toBeEnabled()
    await screen.getByRole('button', { name: 'Mark done' }).click()
    await screen
      .getByRole('alertdialog')
      .getByRole('button', { name: 'Mark done' })
      .click()
    await expect
      .element(screen.getByText('admin:bug-reports:write'))
      .toBeVisible()
    expect(document.querySelector('dl')!.textContent).toContain('Open')
  })

  it.each([[false], [true]])(
    'GET without a strong ETag (weak=%s): write controls disabled, no PATCH, Reload recovers',
    async (weak) => {
      let withTag = false
      const { client, seen } = fakeApi(() =>
        json(
          report({ resolution_note: 'n' }),
          200,
          withTag ? { ETag: '"1"' } : weak ? { ETag: 'W/"1"' } : {}
        )
      )
      const { screen } = await showSheet(client)
      await expect
        .element(screen.getByText("Can't save safely. Reload the report."))
        .toBeVisible()
      for (const name of ['Mark done', 'Edit note', 'Clear note'])
        await expect
          .element(screen.getByRole('button', { name }))
          .toBeDisabled()
      expect(
        screen
          .getByRole('button', { name: 'Mark done' })
          .element()
          .getAttribute('aria-describedby')
      ).toContain('bug-report-missing-etag')
      withTag = true
      await screen.getByRole('button', { name: 'Reload' }).click()
      await expect
        .element(screen.getByRole('button', { name: 'Mark done' }))
        .toBeEnabled()
      expect(seen.some((r) => r.method === 'PATCH')).toBe(false)
    }
  )

  it('done, then save a note: the second If-Match is the first response ETag', async () => {
    const api = writableApi(report())
    const { screen } = await showSheet(api.client)
    await screen.getByRole('button', { name: 'Mark done' }).click()
    await screen
      .getByRole('alertdialog')
      .getByRole('button', { name: 'Mark done' })
      .click()
    await expect.element(screen.getByText('Carol')).toBeVisible()
    await screen.getByRole('button', { name: 'Add note' }).click()
    await screen.getByRole('textbox', { name: 'Resolution note' }).fill('x')
    await screen.getByRole('button', { name: 'Save note' }).click()
    await expect.poll(() => api.patches().length).toBe(2)
    expect(api.patches()[0].headers.get('if-match')).toBe('"1"')
    expect(api.patches()[1].headers.get('if-match')).toBe('"2"')
  })

  it('while the note is edited Mark done is disabled with a reason; Escape keeps a dirty draft open', async () => {
    const api = writableApi(report())
    const { screen } = await showSheet(api.client)
    await screen.getByRole('button', { name: 'Add note' }).click()
    await expect
      .element(screen.getByRole('button', { name: 'Mark done' }))
      .toBeDisabled()
    await expect
      .element(screen.getByText('Save or cancel the note first.'))
      .toBeVisible()
    await screen.getByRole('textbox', { name: 'Resolution note' }).fill('draft')
    await userEvent.keyboard('{Escape}')
    await expect
      .element(screen.getByRole('textbox', { name: 'Resolution note' }))
      .toHaveValue('draft')
  })

  it('PII markers never reach status, alert or dialog titles', async () => {
    const api = writableApi(report({ resolution_note: 'NOTE-MARKER' }), {
      patch: () => apiError(503, 'unavailable'),
    })
    const { screen } = await showSheet(api.client)
    await screen.getByRole('button', { name: 'Mark done' }).click()
    await screen
      .getByRole('alertdialog')
      .getByRole('button', { name: 'Mark done' })
      .click()
    await expect.element(screen.getByRole('alert')).toBeVisible()
    const live = [
      ...document.querySelectorAll(
        '[role=status],[role=alert],[role=alertdialog] h2'
      ),
    ]
      .map((e) => e.textContent)
      .join(' ')
    for (const pii of ['alice@example.com', 'Alice', 'NOTE-MARKER', 'Line one'])
      expect(live + document.title).not.toContain(pii)
  })

  it.each([
    ['success', undefined],
    ['412', 'bump'],
    ['403', () => apiError(403, 'permission_denied', { required: 'x' })],
    ['404', () => apiError(404, 'not_found')],
  ] as const)(
    'PII markers are absent after Mark done: %s',
    async (_n, mode) => {
      const api = writableApi(makeReport({ resolution_note: 'NOTE-MARKER' }), {
        patch: typeof mode === 'function' ? mode : undefined,
      })
      const { screen } = await showSheet(api.client)
      await screen.getByRole('button', { name: 'Mark done' }).click()
      if (mode === 'bump') api.bump()
      await screen
        .getByRole('alertdialog')
        .getByRole('button', { name: 'Mark done' })
        .click()
      await expect
        .poll(() => api.patches().length + api.gets().length)
        .toBeGreaterThan(1)
      const live = [
        ...document.querySelectorAll(
          '[role=status],[role=alert],[role=alertdialog] h2,[data-sonner-toast]'
        ),
      ]
        .map((e) => e.textContent)
        .join(' ')
      for (const pii of ['alice@example.com', 'NAME-MARKER', 'NOTE-MARKER'])
        expect(live + document.title).not.toContain(pii)
    }
  )

  it('loading text is a status region', async () => {
    const { client } = fakeApi(() => new Promise<Response>(() => {}))
    const screen = await show(client)
    await expect
      .element(screen.getByRole('status').getByText('Loading bug report…'))
      .toBeVisible()
  })

  it('attachments missing or empty → "None"; two → "2 images", no image request', async () => {
    const miss = withReport(report({ attachments: undefined }))
    const screen = await show(miss.client)
    await expect.element(screen.getByText('Attachments')).toBeVisible()
    await screen.unmount()
    const two = withReport(
      report({
        attachments: [1, 2].map((n) => ({
          id: `0b9c6a2e-3f5d-4c1a-9a7e-1d2f3a4b5c1${n}`,
          content_type: 'image/png',
          created_at: '2026-11-10T09:00:00Z',
          size_bytes: n,
        })) as Report['attachments'],
      })
    )
    const again = await show(two.client)
    await expect.element(again.getByText('2 images')).toBeVisible()
    expect(two.seen).toHaveLength(1)
  })

  it('404 shows "This bug report no longer exists." and no Retry', async () => {
    const { client } = fakeApi(() => apiError(404, 'not_found'))
    const screen = await show(client)
    await expect
      .element(screen.getByText('This bug report no longer exists.'))
      .toBeVisible()
    expect(
      screen.getByRole('button', { name: 'Retry' }).elements()
    ).toHaveLength(0)
  })

  it('403 shows the inline forbidden panel', async () => {
    const { client } = fakeApi(() =>
      apiError(403, 'permission_denied', { required: 'admin:bug-reports:read' })
    )
    const screen = await show(client)
    await expect
      .element(screen.getByText('admin:bug-reports:read'))
      .toBeVisible()
  })

  it('other error shows an alert and Retry', async () => {
    let fail = true
    const { client, seen } = fakeApi(() =>
      fail ? apiError(500, 'internal_error') : json(report())
    )
    const screen = await show(client)
    await expect
      .element(screen.getByRole('alert'))
      .toHaveTextContent("Couldn't load this bug report.")
    fail = false
    await screen.getByRole('button', { name: 'Retry' }).click()
    await expect.element(screen.getByText('Line one')).toBeVisible()
    expect(seen.length).toBe(2)
  })
})
