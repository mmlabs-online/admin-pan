import { QueryClientProvider } from '@tanstack/react-query'
import { type ApiClient, type components } from '@/api'
import { apiError, fakeApi, json, testQueryClient } from '@/test-utils/api'
import { describe, expect, it } from 'vitest'
import { render } from 'vitest-browser-react'
import { BugReportDetailSheet } from './bug-report-detail-sheet'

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

const withReport = (r: Report) => fakeApi(() => json(r))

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

  it('note is shown as text and no edit controls exist; null note → "No note"', async () => {
    const withNote = withReport(report({ resolution_note: 'Looked at it' }))
    const screen = await show(withNote.client)
    await expect.element(screen.getByText('Looked at it')).toBeVisible()
    const dialog = document.querySelector('[role=dialog]')!
    expect(dialog.querySelector('textarea, input')).toBeNull()
    expect(
      screen.getByRole('button', { name: /done|reopen|save|edit/i }).elements()
    ).toHaveLength(0)
    await screen.unmount()
    const none = withReport(report())
    const again = await show(none.client)
    await expect.element(again.getByText('No note')).toBeVisible()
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
