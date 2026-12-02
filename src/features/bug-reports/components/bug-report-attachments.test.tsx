import { QueryClientProvider } from '@tanstack/react-query'
import { type components } from '@/api'
import { apiError, testQueryClient } from '@/test-utils/api'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { render } from 'vitest-browser-react'
import { userEvent } from 'vitest/browser'
import { BugReportAttachments } from './bug-report-attachments'
import {
  ATT_GIF,
  ATT_ID,
  ATT_PNG,
  ID,
  IMAGE_BYTES,
  contentApi,
  imageResponse,
  makeAttachment,
  makeReport,
} from './test-fixtures'

type Att = components['schemas']['BugReportAttachmentRead']

afterEach(() => vi.restoreAllMocks())

function urls() {
  const created: string[] = []
  const revoked: string[] = []
  const create = URL.createObjectURL.bind(URL)
  const revoke = URL.revokeObjectURL.bind(URL)
  vi.spyOn(URL, 'createObjectURL').mockImplementation((b) => {
    const u = create(b)
    created.push(u)
    return u
  })
  vi.spyOn(URL, 'revokeObjectURL').mockImplementation((u) => {
    revoked.push(u)
    revoke(u)
  })
  return { created, revoked }
}

async function show(
  attachments: Att[],
  content?: Parameters<typeof contentApi>[1]
) {
  const api = contentApi(makeReport({ attachments }), content)
  const view = (list: Att[]) => (
    <QueryClientProvider client={testQueryClient()}>
      <BugReportAttachments reportId={ID} attachments={list} api={api.client} />
    </QueryClientProvider>
  )
  const screen = await render(view(attachments))
  return { api, screen, rerender: (l: Att[]) => screen.rerender(view(l)) }
}

const viewBtn = (s: Awaited<ReturnType<typeof show>>['screen'], n = 1) =>
  s.getByRole('button', { name: new RegExp(`^View image ${n} of`) })
const img = (s: Awaited<ReturnType<typeof show>>['screen']) =>
  s.getByRole('img')

describe('BugReportAttachments', () => {
  it('lists type and size for each attachment and sends no content request before a click', async () => {
    const { api, screen } = await show([ATT_PNG, ATT_GIF])
    await expect.element(screen.getByText(/^PNG · \d+ B$/)).toBeVisible()
    await expect.element(screen.getByText(/^GIF · \d+ B$/)).toBeVisible()
    expect(api.seen).toHaveLength(0)
  })

  it('click: one content GET to the right path; shows an <img> whose src starts with blob: and has the alt text', async () => {
    const { api, screen } = await show([ATT_PNG])
    await viewBtn(screen).click()
    const el = img(screen)
    await expect
      .element(el)
      .toHaveAttribute('src', expect.stringMatching(/^blob:/))
    await expect
      .element(el)
      .toHaveAttribute(
        'alt',
        expect.stringMatching(/^Attachment 1 of 1, PNG image, /)
      )
    expect(api.contentGets()).toHaveLength(1)
    expect(new URL(api.contentGets()[0].url).pathname).toBe(
      `/api/v1/bug-reports/${ID}/attachments/${ATT_ID}/content`
    )
  })

  it.each(['image/png', 'image/jpeg', 'image/webp', 'image/gif'] as const)(
    '%s renders',
    async (type) => {
      const { screen } = await show([makeAttachment(type)])
      await viewBtn(screen).click()
      await expect
        .element(img(screen))
        .toHaveAttribute('src', expect.stringMatching(/^blob:/))
    }
  )

  it('unsupported metadata type shows "Can\'t be shown" and no View button, no request', async () => {
    const { api, screen } = await show([
      { ...ATT_PNG, content_type: 'image/svg+xml' } as unknown as Att,
    ])
    await expect
      .element(screen.getByText("Can't be shown (unsupported type)"))
      .toBeVisible()
    expect(screen.getByRole('button').elements()).toHaveLength(0)
    expect(api.seen).toHaveLength(0)
  })

  it('refused response shows the refusal text, no <img>, createObjectURL not called', async () => {
    const u = urls()
    const { screen } = await show([ATT_PNG], () =>
      imageResponse(IMAGE_BYTES['image/jpeg'], 'image/png')
    )
    await viewBtn(screen).click()
    await expect
      .element(screen.getByRole('alert'))
      .toHaveTextContent(/can't be shown/)
    expect(img(screen).elements()).toHaveLength(0)
    expect(u.created).toHaveLength(0)
  })

  it('revokes on Hide', async () => {
    const u = urls()
    const { screen } = await show([ATT_PNG])
    await viewBtn(screen).click()
    await expect.element(img(screen)).toBeInTheDocument()
    await screen.getByRole('button', { name: 'Hide image 1' }).click()
    expect(img(screen).elements()).toHaveLength(0)
    await vi.waitFor(() => expect(u.revoked).toEqual(u.created))
    expect(u.created).toHaveLength(1)
  })

  it('revokes on unmount (sheet close)', async () => {
    const u = urls()
    const { screen } = await show([ATT_PNG])
    await viewBtn(screen).click()
    await expect.element(img(screen)).toBeInTheDocument()
    await screen.unmount()
    expect(u.revoked).toEqual(u.created)
    expect(u.created).toHaveLength(1)
  })

  it('revokes the previous URL when another attachment is opened', async () => {
    const u = urls()
    const { screen } = await show([ATT_PNG, ATT_GIF])
    await viewBtn(screen, 1).click()
    await expect.element(img(screen)).toBeInTheDocument()
    await viewBtn(screen, 2).click()
    await vi.waitFor(() => expect(u.created).toHaveLength(2))
    await vi.waitFor(() => expect(u.revoked).toEqual([u.created[0]]))
    await screen.unmount()
    expect(u.revoked.sort()).toEqual([...u.created].sort())
  })

  it('revokes when the open attachment disappears from the list (rerender)', async () => {
    const u = urls()
    const { screen, rerender } = await show([ATT_PNG, ATT_GIF])
    await viewBtn(screen, 1).click()
    await expect.element(img(screen)).toBeInTheDocument()
    await rerender([ATT_GIF])
    await vi.waitFor(() => expect(u.revoked).toEqual(u.created))
    expect(img(screen).elements()).toHaveLength(0)
  })

  it.each(['cancel', 'unmount'])(
    'a response that arrives after %s creates no URL',
    async (how) => {
      const u = urls()
      let release!: () => void
      const held = new Promise<void>((r) => (release = r))
      const { screen, api } = await show([ATT_PNG], async () => {
        await held
        return imageResponse(IMAGE_BYTES['image/png'], 'image/png')
      })
      await viewBtn(screen).click()
      if (how === 'cancel') {
        await screen
          .getByRole('button', { name: 'Cancel loading image 1' })
          .click()
      } else {
        await screen.unmount()
      }
      release()
      await vi.waitFor(() => expect(api.contentGets()).toHaveLength(1))
      await new Promise((r) => setTimeout(r, 50))
      expect(u.created).toHaveLength(0)
      if (how === 'cancel') expect(img(screen).elements()).toHaveLength(0)
    }
  )

  it.each(['attachment_unavailable', 'not_found'])(
    '404 %s shows "Attachment unavailable" with no Retry',
    async (code) => {
      const { screen } = await show([ATT_PNG], () => apiError(404, code))
      await viewBtn(screen).click()
      await expect
        .element(screen.getByRole('alert'))
        .toHaveTextContent('Attachment unavailable')
      expect(
        screen.getByRole('button', { name: 'Retry' }).elements()
      ).toHaveLength(0)
    }
  )

  it('503 attachment_storage_unavailable offers Retry; Retry sends a second request and shows the image', async () => {
    let n = 0
    const { screen, api } = await show([ATT_PNG], () =>
      ++n === 1
        ? apiError(503, 'attachment_storage_unavailable', { retryable: true })
        : imageResponse(IMAGE_BYTES['image/png'], 'image/png')
    )
    await viewBtn(screen).click()
    await expect
      .element(screen.getByRole('alert'))
      .toHaveTextContent(/storage is unavailable right now/)
    await screen.getByRole('button', { name: 'Retry' }).click()
    await expect
      .element(screen.getByRole('button', { name: /image 1/ }))
      .toHaveFocus()
    await expect
      .element(img(screen))
      .toHaveAttribute('src', expect.stringMatching(/^blob:/))
    expect(api.contentGets()).toHaveLength(2)
  })

  it('503 retryable:false still offers Retry with the administrator hint', async () => {
    const { screen } = await show([ATT_PNG], () =>
      apiError(503, 'attachment_storage_unavailable', { retryable: false })
    )
    await viewBtn(screen).click()
    await expect
      .element(screen.getByRole('alert'))
      .toHaveTextContent(/tell an administrator/)
    await expect
      .element(screen.getByRole('button', { name: 'Retry' }))
      .toBeVisible()
  })

  it('403 shows the inline forbidden panel', async () => {
    const { screen } = await show([ATT_PNG], () =>
      apiError(403, 'permission_denied')
    )
    await viewBtn(screen).click()
    await expect
      .element(screen.getByRole('alert'))
      .toHaveTextContent("You don't have permission")
  })

  it('network error shows "Couldn\'t load this image." with Retry', async () => {
    const { screen } = await show([ATT_PNG], () => {
      throw new TypeError('Failed to fetch')
    })
    await viewBtn(screen).click()
    await expect
      .element(screen.getByRole('alert'))
      .toHaveTextContent("Couldn't load this image.")
    await expect
      .element(screen.getByRole('button', { name: 'Retry' }))
      .toBeVisible()
  })

  it('keyboard: Tab reaches the toggle, Enter opens, toggle name changes to Hide, Space hides; focus stays on the toggle', async () => {
    const { screen } = await show([ATT_PNG])
    await userEvent.tab()
    const toggle = viewBtn(screen)
    await expect.element(toggle).toHaveFocus()
    await userEvent.keyboard('{Enter}')
    const hide = screen.getByRole('button', { name: 'Hide image 1' })
    await expect.element(hide).toHaveFocus()
    await expect.element(hide).toHaveAttribute('aria-expanded', 'true')
    await expect
      .element(img(screen))
      .toHaveAttribute('alt', expect.stringMatching(/^Attachment 1 of 1/))
    await userEvent.keyboard(' ')
    await expect.element(viewBtn(screen)).toHaveFocus()
    expect(img(screen).elements()).toHaveLength(0)
  })

  it('loading is role=status', async () => {
    const { screen } = await show(
      [ATT_PNG],
      () => new Promise<Response>(() => {})
    )
    await viewBtn(screen).click()
    await expect
      .element(screen.getByRole('status'))
      .toHaveTextContent('Loading image…')
  })
})
