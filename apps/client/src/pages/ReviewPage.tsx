import { useEffect, useMemo, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import type { VideoDetail } from '@studio/shared-types'
import { CostBreakdown } from '../components/CostBreakdown'
import { StatusBadge } from '../components/StatusBadge'
import { fetchVideo, regenerateSegmentImage, renderVideo, resolveMediaUrl } from '../lib/api'
import { loadProviderCredentials, pickCredentialsForProviders } from '../lib/credentials'
import { formatUSD } from '../lib/format'

export function ReviewPage() {
  const { id } = useParams<{ id: string }>()
  const navigate = useNavigate()
  const [video, setVideo] = useState<VideoDetail | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  const [action, setAction] = useState<string | null>(null)
  const [warnings, setWarnings] = useState<string[]>([])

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

  async function handleRegenerate(index: number): Promise<void> {
    if (!id) return
    setAction(`regen-${index}`)
    setWarnings([])
    try {
      const allCredentials = loadProviderCredentials()
      const providerIds: string[] = []
      if (video?.modelConfig.imageMode !== 'ai') providerIds.push(video?.modelConfig.stockProvider ?? '')
      if (video?.modelConfig.imageMode !== 'stock') providerIds.push(video?.modelConfig.imageProvider ?? '')
      const credentials = pickCredentialsForProviders(
        allCredentials,
        providerIds.filter(Boolean),
      )

      setVideo(await regenerateSegmentImage(id, index, credentials))
    } catch (err) {
      setError((err as Error).message)
    } finally {
      setAction(null)
    }
  }

  async function handleRender(): Promise<void> {
    if (!id) return
    setAction('render')
    setWarnings([])

    try {
      const response = await renderVideo(id)
      setVideo(response.video)
      setWarnings(response.warnings)
      navigate(`/video/${id}/final`)
    } catch (err) {
      setError((err as Error).message)
    } finally {
      setAction(null)
    }
  }

  const totalWords = useMemo(() => video?.segments.reduce((sum, segment) => sum + segment.wordCount, 0) ?? 0, [video])

  if (loading) return <div className="text-sm text-slate-300">Loading video...</div>
  if (error) return <div className="rounded-xl border border-rose-500/50 bg-rose-500/10 p-3 text-sm text-rose-200">{error}</div>
  if (!video) return <div className="text-sm text-slate-400">Video not found.</div>

  return (
    <div className="space-y-5">
      <section className="card p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h1 className="text-2xl font-semibold text-slate-100">Review Draft</h1>
            <p className="mt-1 text-sm text-slate-300">Validate script, regenerate images per segment, then render final output.</p>
          </div>
          <StatusBadge status={video.status} />
        </div>
        <div className="mt-4 space-y-1 text-sm text-slate-200">
          <p className="font-semibold">Hook</p>
          <p className="text-slate-300">{video.structuredScript.hook}</p>
        </div>
        <div className="mt-4 grid gap-3 text-xs text-slate-300 md:grid-cols-3">
          <p>Segments: {video.segments.length}</p>
          <p>Total words: {totalWords}</p>
          <p>Total cost: {formatUSD(video.totalCostUSD)}</p>
        </div>
      </section>

      <section className="grid gap-4">
        {video.segments.map((segment) => (
          <article key={segment.index} className="card overflow-hidden">
            <div className="grid md:grid-cols-[220px_1fr]">
              <img
                className="h-56 w-full object-cover md:h-full"
                src={resolveMediaUrl(segment.imageUrl) ?? ''}
                alt={`Segment ${segment.index + 1}`}
              />
              <div className="space-y-3 p-4">
                <p className="text-xs uppercase tracking-wide text-slate-400">Segment {segment.index + 1}</p>
                <p className="text-sm text-slate-200">{segment.text}</p>
                <p className="text-xs text-slate-400">Image prompt: {segment.imagePrompt}</p>
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-300">
                  <span>
                    {segment.imageSource} via {segment.imageProvider}
                  </span>
                  <button
                    type="button"
                    className="btn-secondary"
                    disabled={action === `regen-${segment.index}`}
                    onClick={() => void handleRegenerate(segment.index)}
                  >
                    {action === `regen-${segment.index}` ? 'Regenerating...' : 'Regenerate Image'}
                  </button>
                </div>
              </div>
            </div>
          </article>
        ))}
      </section>

      {video.audioPath ? (
        <section className="card p-4">
          <h3 className="mb-2 text-sm font-semibold uppercase tracking-wide text-slate-300">Audio Preview</h3>
          <audio controls className="w-full" src={resolveMediaUrl(video.audioPath) ?? undefined} />
        </section>
      ) : null}

      <CostBreakdown usage={video.usage} />

      {warnings.length > 0 ? (
        <section className="rounded-xl border border-amber-400/60 bg-amber-500/10 p-3 text-sm text-amber-100">
          {warnings.join(' ')}
        </section>
      ) : null}

      <section className="flex flex-wrap justify-between gap-2">
        <Link className="btn-secondary" to="/">
          Back to Dashboard
        </Link>
        <button type="button" className="btn-primary" onClick={() => void handleRender()} disabled={action === 'render'}>
          {action === 'render' ? 'Rendering...' : 'Render Final Video'}
        </button>
      </section>
    </div>
  )
}
