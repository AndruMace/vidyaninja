import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import type { VideoRecord, VideoStatus } from '@studio/shared-types'
import { fetchVideos, removeVideo } from '../lib/api'
import { formatShortDate, formatUSD } from '../lib/format'
import { StatusBadge } from '../components/StatusBadge'

const STATUS_ORDER: VideoStatus[] = ['draft', 'rendered', 'approved', 'uploaded']

export function DashboardPage() {
  const [videos, setVideos] = useState<VideoRecord[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    void loadVideos()
  }, [])

  async function loadVideos(): Promise<void> {
    setLoading(true)
    setError(null)
    try {
      setVideos(await fetchVideos())
    } catch (err) {
      setError((err as Error).message)
    } finally {
      setLoading(false)
    }
  }

  async function onDelete(videoId: string): Promise<void> {
    if (!window.confirm('Delete this video and usage history?')) return

    try {
      await removeVideo(videoId)
      setVideos((previous) => previous.filter((video) => video.id !== videoId))
    } catch (err) {
      window.alert((err as Error).message)
    }
  }

  const grouped = useMemo(() => {
    const groups = new Map<VideoStatus, VideoRecord[]>()
    STATUS_ORDER.forEach((status) => groups.set(status, []))
    videos.forEach((video) => {
      groups.get(video.status)?.push(video)
    })
    return groups
  }, [videos])

  return (
    <div className="space-y-5">
      <section className="card flex flex-wrap items-center justify-between gap-4 p-5">
        <div>
          <h1 className="text-2xl font-semibold text-slate-100">Shorts Production Dashboard</h1>
          <p className="mt-1 text-sm text-slate-300">Track drafts, rendered videos, approval state, and token cost per production.</p>
        </div>
        <Link to="/create" className="btn-primary">
          Create Video
        </Link>
      </section>

      {loading ? <div className="text-sm text-slate-300">Loading videos...</div> : null}
      {error ? <div className="rounded-xl border border-rose-500/50 bg-rose-500/10 p-3 text-sm text-rose-200">{error}</div> : null}

      {STATUS_ORDER.map((status) => (
        <section key={status} className="space-y-3">
          <h2 className="text-sm font-semibold uppercase tracking-wide text-slate-300">{status}</h2>
          <div className="grid gap-3 md:grid-cols-2">
            {(grouped.get(status) ?? []).map((video) => (
              <article key={video.id} className="card p-4">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <p className="text-sm font-semibold text-slate-100">{video.structuredScript.title}</p>
                    <p className="mt-1 text-xs text-slate-400">{video.niche}</p>
                  </div>
                  <StatusBadge status={video.status} />
                </div>
                <div className="mt-3 space-y-1 text-xs text-slate-300">
                  <p>Total cost: {formatUSD(video.totalCostUSD)}</p>
                  <p>
                    Text model: {video.modelConfig.textProvider}/{video.modelConfig.textModel}
                  </p>
                  <p>Created: {formatShortDate(video.createdAt)}</p>
                </div>
                <div className="mt-4 flex flex-wrap gap-2">
                  <Link to={`/video/${video.id}/review`} className="btn-secondary">
                    Review
                  </Link>
                  <Link to={`/video/${video.id}/final`} className="btn-secondary">
                    Final Preview
                  </Link>
                  <button type="button" className="btn-secondary" onClick={() => void onDelete(video.id)}>
                    Delete
                  </button>
                </div>
              </article>
            ))}
            {(grouped.get(status) ?? []).length === 0 ? (
              <div className="rounded-xl border border-dashed border-border p-4 text-sm text-slate-400">No videos in this state.</div>
            ) : null}
          </div>
        </section>
      ))}
    </div>
  )
}
