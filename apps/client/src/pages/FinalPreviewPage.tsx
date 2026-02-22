import { useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import type { VideoDetail } from '@studio/shared-types'
import { CostBreakdown } from '../components/CostBreakdown'
import { StatusBadge } from '../components/StatusBadge'
import { approveVideo, fetchVideo, resolveMediaUrl, uploadVideo } from '../lib/api'
import { formatUSD } from '../lib/format'

export function FinalPreviewPage() {
  const { id } = useParams<{ id: string }>()
  const [video, setVideo] = useState<VideoDetail | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [action, setAction] = useState<'approve' | 'upload' | null>(null)
  const [showSubtitles, setShowSubtitles] = useState(true)

  useEffect(() => {
    if (!id) return
    void load(id)
  }, [id])

  async function load(videoId: string): Promise<void> {
    setLoading(true)
    setError(null)
    try {
      setVideo(await fetchVideo(videoId))
    } catch (err) {
      setError((err as Error).message)
    } finally {
      setLoading(false)
    }
  }

  async function handleApprove(): Promise<void> {
    if (!id) return
    setAction('approve')
    try {
      setVideo(await approveVideo(id))
    } catch (err) {
      setError((err as Error).message)
    } finally {
      setAction(null)
    }
  }

  async function handleUpload(): Promise<void> {
    if (!id) return
    setAction('upload')
    try {
      setVideo(await uploadVideo(id))
    } catch (err) {
      setError((err as Error).message)
    } finally {
      setAction(null)
    }
  }

  if (loading) return <div className="text-sm text-slate-300">Loading video...</div>
  if (error) return <div className="rounded-xl border border-rose-500/50 bg-rose-500/10 p-3 text-sm text-rose-200">{error}</div>
  if (!video) return <div className="text-sm text-slate-400">Video not found.</div>

  const renderedVideoUrl = resolveMediaUrl(video.videoPath)
  const canApprove = video.status === 'rendered'
  const canUpload = video.status === 'approved'
  const videoIsMp4 = renderedVideoUrl?.toLowerCase().endsWith('.mp4')

  return (
    <div className="space-y-5">
      <section className="card flex flex-wrap items-start justify-between gap-4 p-5">
        <div>
          <h1 className="text-2xl font-semibold text-slate-100">Final Preview</h1>
          <p className="mt-1 text-sm text-slate-300">Preview output, then complete manual approval and upload.</p>
          <p className="mt-3 text-xs text-slate-400">Total cost: {formatUSD(video.totalCostUSD)}</p>
        </div>
        <StatusBadge status={video.status} />
      </section>

      <section className="card p-4">
        <div className="mb-3 flex items-center justify-between">
          <h3 className="text-sm font-semibold uppercase tracking-wide text-slate-300">Rendered Video</h3>
          <label className="flex items-center gap-2 text-xs text-slate-300">
            <input type="checkbox" checked={showSubtitles} onChange={(event) => setShowSubtitles(event.target.checked)} />
            Subtitle toggle
          </label>
        </div>

        {videoIsMp4 ? (
          <video key={renderedVideoUrl} src={renderedVideoUrl ?? undefined} controls className="aspect-[9/16] w-full max-w-sm rounded-xl border border-border bg-black" />
        ) : renderedVideoUrl ? (
          <div className="rounded-xl border border-amber-400/50 bg-amber-500/10 p-3 text-sm text-amber-100">
            Render fallback was generated instead of mp4. Open the render artifact: <a className="underline" href={renderedVideoUrl}>artifact</a>
          </div>
        ) : (
          <div className="rounded-xl border border-border p-3 text-sm text-slate-400">No rendered video yet. Render from the review page first.</div>
        )}
      </section>

      <section className="card p-4">
        <h3 className="mb-2 text-sm font-semibold uppercase tracking-wide text-slate-300">Metadata Preview</h3>
        <p className="text-sm font-semibold text-slate-100">{video.structuredScript.title}</p>
        <p className="mt-2 text-sm text-slate-300">{video.structuredScript.description}</p>
        <p className="mt-2 text-xs text-slate-400">{video.structuredScript.hashtags.join(' ')}</p>
        <p className="mt-3 text-xs text-slate-400">Subtitles target: {showSubtitles ? 'on' : 'off'} (render setting is stored per video config).</p>
      </section>

      <CostBreakdown usage={video.usage} />

      <section className="flex flex-wrap justify-between gap-2">
        <Link className="btn-secondary" to={`/video/${video.id}/review`}>
          Back to Review
        </Link>
        <div className="flex gap-2">
          <button type="button" className="btn-secondary" disabled={!canApprove || action !== null} onClick={() => void handleApprove()}>
            {action === 'approve' ? 'Approving...' : 'Approve'}
          </button>
          <button type="button" className="btn-primary" disabled={!canUpload || action !== null} onClick={() => void handleUpload()}>
            {action === 'upload' ? 'Uploading...' : 'Upload'}
          </button>
        </div>
      </section>
    </div>
  )
}
