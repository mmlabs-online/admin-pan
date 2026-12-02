import { apiError } from '@/test-utils/api'
import { describe, expect, it } from 'vitest'
import { bugReportsKeys } from '../api/queries'
import { ID, SHORT, makeReport, showSheet, writableApi } from './test-fixtures'

const box = (screen: Awaited<ReturnType<typeof showSheet>>['screen']) =>
  screen.getByRole('textbox', { name: 'Resolution note' })

describe('BugReportNote', () => {
  it('Add note: labelled textarea with counter; Save sends the trimmed note only; announced', async () => {
    const api = writableApi(makeReport())
    const { screen } = await showSheet(api.client)
    await screen.getByRole('button', { name: 'Add note' }).click()
    await expect.element(box(screen)).toHaveValue('')
    await expect.element(screen.getByText('0 / 5000')).toBeVisible()
    await box(screen).fill('  Fixed it  ')
    await expect.element(screen.getByText('8 / 5000')).toBeVisible()
    await screen.getByRole('button', { name: 'Save note' }).click()
    await expect
      .element(screen.getByRole('status').first())
      .toHaveTextContent('Note saved.')
    await expect.element(screen.getByText('Fixed it')).toBeVisible()
    expect(api.patches()).toHaveLength(1)
    expect(await api.patches()[0].clone().json()).toEqual({
      resolution_note: 'Fixed it',
    })
    expect(api.patches()[0].headers.get('if-match')).toBe('"1"')
    await expect
      .poll(() => document.activeElement?.textContent)
      .toBe('Edit note')
  })

  it('Save is disabled while unchanged; a blank draft shows the field error and sends nothing', async () => {
    const api = writableApi(makeReport({ resolution_note: 'Old' }))
    const { screen } = await showSheet(api.client)
    await screen.getByRole('button', { name: 'Edit note' }).click()
    await expect
      .element(screen.getByRole('button', { name: 'Save note' }))
      .toBeDisabled()
    await box(screen).fill('   ')
    await screen.getByRole('button', { name: 'Save note' }).click()
    await expect
      .element(
        screen.getByText('Enter a note. To remove the note, use Clear note.')
      )
      .toBeVisible()
    await expect.element(box(screen)).toHaveAttribute('aria-invalid', 'true')
    await expect
      .element(screen.getByRole('alert'))
      .toHaveTextContent('Enter a note.')
    expect(document.activeElement).toBe(box(screen).element())
    expect(api.patches()).toHaveLength(0)
  })

  it('5001 emoji is rejected locally, 5000 is sent', async () => {
    const api = writableApi(makeReport())
    const { screen } = await showSheet(api.client)
    await screen.getByRole('button', { name: 'Add note' }).click()
    await box(screen).fill('😀'.repeat(5001))
    await screen.getByRole('button', { name: 'Save note' }).click()
    await expect
      .element(screen.getByText('Use at most 5000 characters.'))
      .toBeVisible()
    expect(api.patches()).toHaveLength(0)
    await box(screen).fill('😀'.repeat(5000))
    await screen.getByRole('button', { name: 'Save note' }).click()
    await expect.poll(() => api.patches().length).toBe(1)
  })

  it('Clear note: confirmation names the report; Cancel sends nothing; confirm sends null', async () => {
    const api = writableApi(makeReport({ resolution_note: 'Old' }))
    const { screen } = await showSheet(api.client)
    await screen.getByRole('button', { name: 'Clear note' }).click()
    await expect
      .element(
        screen.getByText(`Clear the resolution note of bug report ${SHORT}?`)
      )
      .toBeVisible()
    await screen.getByRole('button', { name: 'Cancel' }).click()
    await expect
      .poll(() => document.querySelector('[role=alertdialog]'))
      .toBeNull()
    expect(api.patches()).toHaveLength(0)
    await screen.getByRole('button', { name: 'Clear note' }).click()
    await screen
      .getByRole('alertdialog')
      .getByRole('button', { name: 'Clear note' })
      .click()
    await expect.element(screen.getByText('No note')).toBeVisible()
    await expect
      .element(screen.getByRole('status').first())
      .toHaveTextContent('Note cleared.')
    expect(await api.patches()[0].clone().json()).toEqual({
      resolution_note: null,
    })
    await expect
      .poll(() => document.activeElement?.textContent)
      .toBe('Add note')
  })

  it('412 on Save keeps the draft; Reload shows the latest note; Save then sends the new ETag', async () => {
    const api = writableApi(makeReport({ resolution_note: 'Old' }))
    const { screen } = await showSheet(api.client)
    await screen.getByRole('button', { name: 'Edit note' }).click()
    await box(screen).fill('My draft')
    api.bump({ resolution_note: 'Theirs' })
    await screen.getByRole('button', { name: 'Save note' }).click()
    await expect
      .element(screen.getByRole('alert'))
      .toHaveTextContent('changed by someone else')
    await expect.element(box(screen)).toHaveValue('My draft')
    await screen.getByRole('button', { name: 'Reload' }).click()
    await expect.element(screen.getByText('Latest saved note')).toBeVisible()
    await expect.element(screen.getByText('Theirs')).toBeVisible()
    await expect.element(box(screen)).toHaveValue('My draft')
    await screen.getByRole('button', { name: 'Save note' }).click()
    await expect.element(screen.getByText('Note saved.')).toBeVisible()
    expect(api.patches()[1].headers.get('if-match')).toBe('"2"')
  })

  it('a background change while editing shows the banner at once and blocks Save', async () => {
    const api = writableApi(makeReport({ resolution_note: 'Old' }))
    const { screen, qc } = await showSheet(api.client)
    await screen.getByRole('button', { name: 'Edit note' }).click()
    await box(screen).fill('My draft')
    api.bump({ resolution_note: 'Theirs' })
    await qc.invalidateQueries({ queryKey: bugReportsKeys.detail(ID) })
    await expect
      .element(screen.getByRole('alert'))
      .toHaveTextContent('changed since you started editing')
    await expect
      .element(screen.getByRole('button', { name: 'Save note' }))
      .toBeDisabled()
    await expect.element(box(screen)).toHaveValue('My draft')
    expect(api.patches()).toHaveLength(0)
  })

  it('422: fixed field error, draft kept, server details never rendered', async () => {
    const api = writableApi(makeReport(), {
      patch: () =>
        apiError(422, 'validation_error', [
          { input: 'SECRET-ECHO', msg: 'bad' },
        ]),
    })
    const { screen } = await showSheet(api.client)
    await screen.getByRole('button', { name: 'Add note' }).click()
    await box(screen).fill('SECRET-ECHO')
    await screen.getByRole('button', { name: 'Save note' }).click()
    await expect
      .element(
        screen.getByText('The API rejected this note.', { exact: false })
      )
      .toBeVisible()
    await expect.element(box(screen)).toHaveValue('SECRET-ECHO')
    await expect
      .element(screen.getByRole('alert'))
      .toHaveTextContent('The API rejected this note.')
    expect(document.activeElement).toBe(box(screen).element())
    expect(document.body.textContent).not.toContain('server text')
    expect(
      document.querySelector('[role=alert]')?.textContent ?? ''
    ).not.toContain('SECRET-ECHO')
  })

  it('403 on Save: inline forbidden panel, draft kept', async () => {
    const api = writableApi(makeReport(), {
      patch: () =>
        apiError(403, 'permission_denied', {
          required: 'admin:bug-reports:write',
        }),
    })
    const { screen } = await showSheet(api.client)
    await screen.getByRole('button', { name: 'Add note' }).click()
    await box(screen).fill('draft')
    await screen.getByRole('button', { name: 'Save note' }).click()
    await expect
      .element(screen.getByText('admin:bug-reports:write'))
      .toBeVisible()
    await expect.element(box(screen)).toHaveValue('draft')
  })

  it('note HTML and bidi characters render as plain text', async () => {
    const api = writableApi(makeReport({ resolution_note: '<b>x</b> a‮b' }))
    const { screen } = await showSheet(api.client)
    await expect.element(screen.getByText('<b>x</b> ab')).toBeVisible()
    expect(document.querySelector('[role=dialog] b')).toBeNull()
  })
})
