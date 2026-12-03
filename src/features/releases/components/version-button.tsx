import { toPlainLabel } from '@/lib/plain-label'
import { type ReleaseSummary } from '../api/queries'
import { environmentLabel } from '../data/format'

export type OpenRelease = (row: ReleaseSummary, opener: HTMLElement) => void

/** The Version button that opens the detail; shared by both sections. */
export function VersionButton({
  row,
  onOpen,
}: {
  row: ReleaseSummary
  onOpen: OpenRelease
}) {
  const version = toPlainLabel(row.version)
  return (
    <button
      type='button'
      dir='auto'
      aria-label={`Open release ${version} of ${row.app_key} (${environmentLabel(row.environment)})`}
      className='block max-w-60 truncate rounded-sm text-start underline-offset-4 hover:underline focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none'
      onClick={(e) => onOpen(row, e.currentTarget)}
    >
      {version}
    </button>
  )
}
