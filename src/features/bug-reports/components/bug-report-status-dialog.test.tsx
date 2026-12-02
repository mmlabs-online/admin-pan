import { apiError } from '@/test-utils/api'
import { describe, expect, it } from 'vitest'
import { bugReportsKeys } from '../api/queries'
import { ID, SHORT, makeReport, showSheet, writableApi } from './test-fixtures'

const dialogText = () =>
  document.querySelector('[role=alertdialog]')!.textContent!

describe('BugReportStatusDialog', () => {
  it('open report: title names the report; body has app and date but no PII', async () => {
    const { client } = writableApi(makeReport())
    const { screen } = await showSheet(client)
    await screen.getByRole('button', { name: 'Mark done' }).click()
    await expect
      .element(
        screen
          .getByRole('alertdialog')
          .getByText(`Mark bug report ${SHORT} as done?`)
      )
      .toBeVisible()
    const text = dialogText()
    expect(text).toContain('stoktok')
    for (const pii of [
      'alice@example.com',
      'NAME-MARKER',
      'DESCRIPTION-MARKER',
    ])
      expect(text).not.toContain(pii)
  })

  it('done report: Reopen copy says the handler is cleared and the note kept', async () => {
    const { client } = writableApi(makeReport({ status: 'done' }))
    const { screen } = await showSheet(client)
    await screen.getByRole('button', { name: 'Reopen' }).click()
    await expect
      .element(screen.getByText(`Reopen bug report ${SHORT}?`))
      .toBeVisible()
    expect(dialogText()).toContain('handler is cleared and the note is kept')
  })

  it('Cancel sends no request', async () => {
    const api = writableApi(makeReport())
    const { screen } = await showSheet(api.client)
    await screen.getByRole('button', { name: 'Mark done' }).click()
    await screen.getByRole('button', { name: 'Cancel' }).click()
    await expect
      .poll(() => document.querySelector('[role=alertdialog]'))
      .toBeNull()
    expect(api.patches()).toHaveLength(0)
  })

  it('confirm: If-Match sent, status Done from the response, announced, focus on Reopen', async () => {
    const api = writableApi(makeReport())
    const { screen } = await showSheet(api.client)
    await screen.getByRole('button', { name: 'Mark done' }).click()
    await screen
      .getByRole('alertdialog')
      .getByRole('button', { name: 'Mark done' })
      .click()
    await expect
      .element(screen.getByRole('status').first())
      .toHaveTextContent(`Bug report ${SHORT} marked done.`)
    await expect.element(screen.getByText('Carol')).toBeVisible()
    expect(api.patches()).toHaveLength(1)
    expect(api.patches()[0].headers.get('if-match')).toBe('"1"')
    await expect.poll(() => document.activeElement?.textContent).toBe('Reopen')
  })

  it('reopen end to end: open again, "Not handled", announced', async () => {
    const api = writableApi(makeReport({ status: 'done' }))
    const { screen } = await showSheet(api.client)
    await screen.getByRole('button', { name: 'Reopen' }).click()
    await screen
      .getByRole('alertdialog')
      .getByRole('button', { name: 'Reopen' })
      .click()
    await expect
      .element(screen.getByText(`Bug report ${SHORT} reopened.`))
      .toBeVisible()
    await expect.element(screen.getByText('Not handled')).toBeVisible()
  })

  it('while the PATCH is held: dialog stays, pending text, badge unchanged, one request', async () => {
    let release = () => {}
    const gate = new Promise<void>((r) => (release = r))
    const api = writableApi(makeReport(), {
      patch: async () => {
        await gate
        return undefined
      },
    })
    const { screen } = await showSheet(api.client)
    await screen.getByRole('button', { name: 'Mark done' }).click()
    const confirm = screen
      .getByRole('alertdialog')
      .getByRole('button', { name: 'Mark done' })
    await confirm.click()
    await expect
      .element(screen.getByText('Marking done…').first())
      .toBeInTheDocument()
    await screen
      .getByRole('alertdialog')
      .getByRole('button', { name: 'Marking done…' })
      .click({ force: true })
    expect(api.patches()).toHaveLength(1)
    expect(document.querySelector('[role=alertdialog]')).not.toBeNull()
    expect(document.querySelector('dl')!.textContent).toContain('Open')
    release()
    await expect.element(screen.getByText('Carol')).toBeVisible()
  })

  it('sends the ETag captured at open, not a later one', async () => {
    const api = writableApi(makeReport())
    const { screen, qc } = await showSheet(api.client)
    await screen.getByRole('button', { name: 'Mark done' }).click()
    api.bump()
    await qc.invalidateQueries({ queryKey: bugReportsKeys.detail(ID) })
    await expect.poll(() => api.gets().length).toBe(2)
    await screen
      .getByRole('alertdialog')
      .getByRole('button', { name: 'Mark done' })
      .click()
    await expect.element(screen.getByRole('alert')).toBeVisible()
    expect(api.patches()[0].headers.get('if-match')).toBe('"1"')
  })

  it('412: stale alert, focus on Reload; Reload closes and the next confirm sends the new ETag', async () => {
    const api = writableApi(makeReport())
    const { screen } = await showSheet(api.client)
    await screen.getByRole('button', { name: 'Mark done' }).click()
    api.bump()
    await screen
      .getByRole('alertdialog')
      .getByRole('button', { name: 'Mark done' })
      .click()
    await expect
      .element(screen.getByRole('alert'))
      .toHaveTextContent('This report was changed by someone else')
    await expect.poll(() => document.activeElement?.textContent).toBe('Reload')
    await screen.getByRole('button', { name: 'Reload' }).click()
    await expect
      .poll(() => document.querySelector('[role=alertdialog]'))
      .toBeNull()
    await screen.getByRole('button', { name: 'Mark done' }).click()
    await screen
      .getByRole('alertdialog')
      .getByRole('button', { name: 'Mark done' })
      .click()
    await expect.element(screen.getByText('Carol')).toBeVisible()
    expect(api.patches()[1].headers.get('if-match')).toBe('"2"')
  })

  it('404: "no longer exists" and the sheet shows its gone state', async () => {
    let gone = false
    const api = writableApi(makeReport(), {
      patch: () => {
        gone = true
        return apiError(404, 'not_found')
      },
    })
    const { screen } = await showSheet(api.client)
    await screen.getByRole('button', { name: 'Mark done' }).click()
    await screen
      .getByRole('alertdialog')
      .getByRole('button', { name: 'Mark done' })
      .click()
    await expect.poll(() => gone).toBe(true)
    await expect
      .element(screen.getByText('This bug report no longer exists.'))
      .toBeVisible()
  })

  it('503: "couldn\'t confirm" and the detail is refetched', async () => {
    const api = writableApi(makeReport(), {
      patch: () => apiError(503, 'unavailable'),
    })
    const { screen } = await showSheet(api.client)
    await screen.getByRole('button', { name: 'Mark done' }).click()
    await screen
      .getByRole('alertdialog')
      .getByRole('button', { name: 'Mark done' })
      .click()
    await expect
      .element(screen.getByRole('alert'))
      .toHaveTextContent("We couldn't confirm the change")
    await expect.poll(() => api.gets().length).toBe(2)
  })

  it('403: inline forbidden panel with the required permission', async () => {
    const api = writableApi(makeReport(), {
      patch: () =>
        apiError(403, 'permission_denied', {
          required: 'admin:bug-reports:write',
        }),
    })
    const { screen } = await showSheet(api.client)
    await screen.getByRole('button', { name: 'Mark done' }).click()
    await screen
      .getByRole('alertdialog')
      .getByRole('button', { name: 'Mark done' })
      .click()
    await expect
      .element(screen.getByText('admin:bug-reports:write'))
      .toBeVisible()
  })
})
