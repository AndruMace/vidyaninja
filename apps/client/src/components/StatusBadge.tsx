import type { VideoStatus } from '@studio/shared-types'

const STATUS_STYLES: Record<VideoStatus, string> = {
  draft: 'border-slate-500/60 bg-slate-700/30 text-slate-200',
  rendered: 'border-blue-500/60 bg-blue-500/20 text-blue-100',
  approved: 'border-violet-500/60 bg-violet-500/20 text-violet-100',
  uploaded: 'border-emerald-500/60 bg-emerald-500/20 text-emerald-100',
}

export function StatusBadge({ status }: { status: VideoStatus }) {
  return <span className={`rounded-lg border px-2 py-1 text-xs font-semibold uppercase tracking-wide ${STATUS_STYLES[status]}`}>{status}</span>
}
