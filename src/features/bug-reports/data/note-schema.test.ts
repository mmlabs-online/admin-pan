import { describe, expect, it } from 'vitest'
import { countChars, noteSchema } from './note-schema'

describe('noteSchema', () => {
  it.each([
    ['a', 'a'],
    ['\tline\nline\r\n', 'line\nline'],
    ['a'.repeat(5000), 'a'.repeat(5000)],
    ['😀'.repeat(5000), '😀'.repeat(5000)],
    ['<img src=x onerror=alert(1)>', '<img src=x onerror=alert(1)>'],
    ['a‮b', 'a‮b'],
    ['  padded  ', 'padded'],
  ])('accepts %j', (input, out) => {
    expect(noteSchema.parse(input)).toBe(out)
  })

  it.each([
    '',
    '   \n ',
    'a'.repeat(5001),
    '😀'.repeat(5001),
    'a\u0000b',
    'a\u001bb',
    'a\u007fb',
    'a\u0085b',
    'a\uD800b',
  ])('rejects %j', (input) => {
    expect(noteSchema.safeParse(input).success).toBe(false)
  })

  it('countChars counts code points', () => {
    expect(countChars('😀a')).toBe(2)
  })
})
