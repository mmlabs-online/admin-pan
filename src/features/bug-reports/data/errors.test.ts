import { ApiError } from '@/api'
import { describe, expect, it } from 'vitest'
import { attachmentError, bugReportActionError } from './errors'

const err = (status: number, code: string, kind: ApiError['kind'] = 'http') =>
  new ApiError({
    kind,
    status,
    code,
    message: 'SECRET server text',
    details: [{ input: 'SECRET note' }],
  })

describe('bugReportActionError', () => {
  it.each([
    [err(412, 'precondition_failed'), 'status', 'stale'],
    [err(404, 'not_found'), 'status', 'gone'],
    [err(422, 'validation_error'), 'note', 'invalid'],
    [err(422, 'validation_error'), 'status', 'invalid'],
    [err(0, 'network_error', 'network'), 'status', 'unconfirmed'],
    [err(0, 'timeout', 'timeout'), 'note', 'unconfirmed'],
    [err(503, 'unavailable'), 'note', 'unconfirmed'],
    [err(200, 'invalid_response', 'invalid_response'), 'note', 'unconfirmed'],
    [err(0, 'precondition_missing', 'config'), 'status', 'missing_etag'],
    [err(400, 'weird'), 'status', 'other'],
    [new Error('boom'), 'status', 'other'],
  ] as const)('%# maps to %s', (error, target, kind) => {
    const a = bugReportActionError(error, target)
    expect(a.kind).toBe(kind)
    expect(JSON.stringify(a)).not.toContain('SECRET')
    expect(JSON.stringify(a)).not.toContain('boom')
  })

  it('403 permission_denied gives forbidden copy with the required permission', () => {
    const e = new ApiError({
      kind: 'http',
      status: 403,
      code: 'permission_denied',
      message: 'x',
      details: { required: 'admin:bug-reports:write' },
    })
    const a = bugReportActionError(e, 'status')
    expect(a.kind).toBe('forbidden')
    expect(a.kind === 'forbidden' && a.copy.required).toBe(
      'admin:bug-reports:write'
    )
  })

  it('note 422 copy mentions the note', () => {
    const a = bugReportActionError(err(422, 'validation_error'), 'note')
    expect(a.kind === 'invalid' && a.text).toContain('note')
  })
})

describe('attachmentError', () => {
  const e = (
    status: number,
    code: string,
    kind: ApiError['kind'] = 'http',
    details: unknown = { retryable: true }
  ) =>
    new ApiError({ kind, status, code, message: 'SECRET server text', details })

  it.each([
    [e(403, 'permission_denied'), 'forbidden'],
    [e(404, 'not_found'), 'unavailable'],
    [e(404, 'attachment_unavailable'), 'unavailable'],
    [e(503, 'attachment_storage_unavailable'), 'storage'],
    [
      e(503, 'attachment_storage_unavailable', 'http', { retryable: false }),
      'storage',
    ],
    [e(0, 'attachment_refused', 'invalid_response'), 'refused'],
    [e(0, 'network_error', 'network'), 'other'],
    [e(0, 'timeout', 'timeout'), 'other'],
    [e(0, 'aborted', 'aborted'), 'aborted'],
    [new Error('boom'), 'other'],
  ] as const)('%# maps to %s and never shows server text', (error, kind) => {
    const a = attachmentError(error)
    expect(a.kind).toBe(kind)
    expect(JSON.stringify(a)).not.toContain('SECRET')
  })

  it('503 offers Retry in both cases, 404 and refusal do not', () => {
    const s = (d: unknown) =>
      attachmentError(e(503, 'attachment_storage_unavailable', 'http', d))
    expect(s({ retryable: true })).toMatchObject({ retry: true })
    expect(s({ retryable: false })).toMatchObject({ retry: true })
    expect(attachmentError(e(404, 'not_found'))).toMatchObject({ retry: false })
  })
})
