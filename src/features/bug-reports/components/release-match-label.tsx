import { type components } from '@/api'
import { Badge } from '@/components/ui/badge'
import { describeRelease } from '../data/release-match'

type Props = {
  releaseMatch: string
  release: components['schemas']['ReleaseSummary'] | null
  /** Adds the explanation line (detail sheet). */
  full?: boolean
}

export function ReleaseMatchLabel({ releaseMatch, release, full }: Props) {
  const v = describeRelease(releaseMatch, release)
  const muted =
    v.kind === 'none' || v.kind === 'deleted' || v.kind === 'unknown'
  return (
    <span className='inline-flex flex-col gap-1'>
      <span className='inline-flex flex-wrap items-center gap-1.5'>
        <bdi className={muted ? 'text-muted-foreground' : undefined}>
          {v.label}
        </bdi>
        {v.kind === 'inferred' && <Badge variant='outline'>Guess</Badge>}
      </span>
      {full && (
        <span className='text-xs text-muted-foreground'>{v.explanation}</span>
      )}
    </span>
  )
}
