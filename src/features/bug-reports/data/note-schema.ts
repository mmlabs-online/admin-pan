import { z } from 'zod'

export const NOTE_MAX = 5000

/** Length in code points, as the API counts (Python `len`). */
export const countChars = (s: string) => [...s].length

// Mirrors org-admin-api's description rule: control characters other than
// tab, line feed and carriage return, DEL, C1 and lone surrogates.
// eslint-disable-next-line no-control-regex -- matching controls is the point
const CONTROL = /[\x00-\x08\x0b\x0c\x0e-\x1f\x7f-\x9f]/
const LONE_SURROGATE = /[\uD800-\uDFFF]/u

/** Resolution note: trimmed, 1-5000 characters, no control characters. */
export const noteSchema = z
  .string()
  .transform((s) => s.trim())
  .pipe(
    z
      .string()
      .min(1, 'Enter a note. To remove the note, use Clear note.')
      .refine((s) => countChars(s) <= NOTE_MAX, {
        message: `Use at most ${NOTE_MAX} characters.`,
      })
      .refine((s) => !CONTROL.test(s) && !LONE_SURROGATE.test(s), {
        message: 'Remove control characters from the note.',
      })
  )
