import { useEffect, useId } from 'react'
import { type ApiClient, type components, ALLOWED_IMAGE_TYPES } from '@/api'
import { formatBytes } from '@/lib/format'
import { Button } from '@/components/ui/button'
import { ForbiddenPanel } from '@/components/forbidden-panel'
import { attachmentError } from '../data/errors'
import { useAttachmentViewer } from './use-attachment-viewer'

type Attachment = components['schemas']['BugReportAttachmentRead']

const LABELS: Record<string, string> = {
  'image/png': 'PNG',
  'image/jpeg': 'JPEG',
  'image/webp': 'WebP',
  'image/gif': 'GIF',
}

type Props = { reportId: string; attachments: Attachment[]; api: ApiClient }

/** Images load only on click, through `blob:` in an `<img>` (spec §5.8, Q13). */
export function BugReportAttachments({ reportId, attachments, api }: Props) {
  const { slot, view, hide } = useAttachmentViewer(reportId, api)
  const headingId = useId()
  const panelId = useId()
  const total = attachments.length

  // The open image is gone from the list (report refetched): close it.
  const openId = slot?.id
  const stillListed = attachments.some((a) => a.id === openId)
  useEffect(() => {
    if (openId && !stillListed) hide()
  }, [openId, stillListed, hide])

  return (
    <section aria-labelledby={headingId} className='space-y-2'>
      <h3 id={headingId} className='font-semibold'>
        Images
      </h3>
      <div role='status' className='sr-only'>
        {slot?.status === 'loading'
          ? 'Loading image…'
          : slot?.status === 'ready'
            ? 'Image loaded'
            : ''}
      </div>
      <ul className='space-y-3'>
        {attachments.map((a, i) => {
          const n = i + 1
          const allowed = ALLOWED_IMAGE_TYPES.has(a.content_type)
          const label = allowed ? LABELS[a.content_type] : 'Unsupported type'
          const size = formatBytes(a.size_bytes)
          const open = slot?.id === a.id ? slot : null
          const name = !open
            ? `View image ${n} of ${total} (${label}, ${size})`
            : open.status === 'loading'
              ? `Cancel loading image ${n}`
              : `Hide image ${n}`
          const alert =
            open?.status === 'error' ? attachmentError(open.error) : null
          return (
            <li key={a.id} className='space-y-2 text-sm'>
              <div className='flex flex-wrap items-center justify-between gap-2'>
                <span>
                  {label} · {size}
                </span>
                {allowed ? (
                  <Button
                    size='sm'
                    variant='outline'
                    aria-expanded={!!open}
                    aria-controls={open ? panelId : undefined}
                    onClick={() => (open ? hide() : view(a))}
                  >
                    {name}
                  </Button>
                ) : (
                  <span className='text-muted-foreground'>
                    Can&apos;t be shown (unsupported type)
                  </span>
                )}
              </div>
              {open && (
                <div id={panelId}>
                  {open.status === 'loading' ? (
                    <p aria-hidden='true'>Loading image…</p>
                  ) : open.status === 'ready' ? (
                    <img
                      src={open.url}
                      alt={`Attachment ${n} of ${total}, ${label} image, ${size}`}
                      referrerPolicy='no-referrer'
                      decoding='async'
                      draggable={false}
                      className='max-h-[60vh] max-w-full rounded border object-contain'
                    />
                  ) : alert?.kind === 'forbidden' ? (
                    <ForbiddenPanel
                      variant='inline'
                      copy={alert.copy}
                      onRetry={() => view(a)}
                    />
                  ) : alert && alert.kind !== 'aborted' ? (
                    <div role='alert' className='space-y-2'>
                      <p>{alert.text}</p>
                      {alert.retry && (
                        <Button
                          size='sm'
                          onClick={(e) => {
                            // The Retry button unmounts: keep focus on the row toggle.
                            e.currentTarget
                              .closest('li')
                              ?.querySelector<HTMLElement>('[aria-expanded]')
                              ?.focus()
                            view(a)
                          }}
                        >
                          Retry
                        </Button>
                      )}
                    </div>
                  ) : null}
                </div>
              )}
            </li>
          )
        })}
      </ul>
    </section>
  )
}
