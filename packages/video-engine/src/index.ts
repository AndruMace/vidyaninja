import { existsSync, mkdirSync, writeFileSync } from 'node:fs'
import { basename, join } from 'node:path'
import { spawnSync } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import type { SegmentRenderData, TokenUsage } from '@studio/shared-types'

export interface RenderRequest {
  videoId: string
  segments: SegmentRenderData[]
  audioAbsolutePath: string
  mediaRootDir: string
  outputDir: string
  subtitlesEnabled: boolean
  subtitleStyleSeed: number
}

export interface RenderResult {
  videoPath: string | null
  subtitlesPath: string | null
  usage: TokenUsage
  warnings: string[]
}

function formatSrtTimestamp(totalSeconds: number): string {
  const millis = Math.floor((totalSeconds % 1) * 1000)
  const seconds = Math.floor(totalSeconds) % 60
  const minutes = Math.floor(totalSeconds / 60) % 60
  const hours = Math.floor(totalSeconds / 3600)
  const pad = (value: number, size = 2) => String(value).padStart(size, '0')
  return `${pad(hours)}:${pad(minutes)}:${pad(seconds)},${pad(millis, 3)}`
}

function subtleVariance(index: number, seed: number): number {
  const base = Math.sin((index + 1) * (seed + 0.17))
  return (base % 1) * 0.15
}

function ffmpegAvailable(): boolean {
  const probe = spawnSync('ffmpeg', ['-version'], { encoding: 'utf8' })
  return probe.status === 0
}

function toAbsoluteMediaPath(mediaRootDir: string, mediaUrl: string): string {
  if (mediaUrl.startsWith('http://') || mediaUrl.startsWith('https://') || mediaUrl.startsWith('data:')) {
    return mediaUrl
  }
  return join(mediaRootDir, basename(mediaUrl))
}

export function buildDurationsFromWords(wordsBySegment: number[], totalSeconds: number, seed: number): number[] {
  const safeTotal = Math.max(8, totalSeconds)
  const totalWords = wordsBySegment.reduce((sum, current) => sum + Math.max(1, current), 0)

  return wordsBySegment.map((words, index) => {
    const proportional = (Math.max(1, words) / Math.max(1, totalWords)) * safeTotal
    return Number((proportional + subtleVariance(index, seed)).toFixed(2))
  })
}

export function buildSrt(segments: SegmentRenderData[]): string {
  let cursor = 0
  return segments
    .map((segment, index) => {
      const start = cursor
      const end = start + segment.durationSeconds
      cursor = end
      return `${index + 1}\n${formatSrtTimestamp(start)} --> ${formatSrtTimestamp(end)}\n${segment.text}\n`
    })
    .join('\n')
}

function renderFallbackManifest(request: RenderRequest, subtitlesPath: string | null): string {
  mkdirSync(request.outputDir, { recursive: true })
  const manifestName = `render-manifest-${request.videoId}.json`
  const manifestPath = join(request.outputDir, manifestName)

  writeFileSync(
    manifestPath,
    JSON.stringify(
      {
        createdAt: new Date().toISOString(),
        reason: 'ffmpeg not available, produced render manifest fallback',
        subtitlesPath,
        segments: request.segments,
      },
      null,
      2,
    ),
  )

  return manifestPath
}

function renderWithFfmpeg(request: RenderRequest, subtitlesPath: string | null): string {
  mkdirSync(request.outputDir, { recursive: true })
  const outputName = `video-${request.videoId}-${randomUUID().slice(0, 8)}.mp4`
  const outputAbsolute = join(request.outputDir, outputName)

  const args: string[] = ['-y']
  request.segments.forEach((segment) => {
    const inputPath = toAbsoluteMediaPath(request.mediaRootDir, segment.imageUrl)
    args.push('-loop', '1', '-t', segment.durationSeconds.toString(), '-i', inputPath)
  })
  args.push('-i', request.audioAbsolutePath)

  const videoStreams = request.segments
    .map((segment, index) => {
      const frames = Math.max(1, Math.floor(segment.durationSeconds * 30))
      return `[${index}:v]scale=1080:1920,zoompan=z='min(zoom+0.0005,1.08)':d=${frames}:s=1080x1920:fps=30,setsar=1[v${index}]`
    })
    .join(';')

  const concatRefs = request.segments.map((_, index) => `[v${index}]`).join('')
  const concatFilter = `${concatRefs}concat=n=${request.segments.length}:v=1:a=0[vcat]`

  const subtitlePalette = request.subtitleStyleSeed % 2 === 0 ? '&H00DEE9FF&' : '&H00F4E7FF&'
  const subtitleFilter =
    request.subtitlesEnabled && subtitlesPath
      ? `;[vcat]subtitles='${subtitlesPath}':force_style='Fontsize=19,PrimaryColour=${subtitlePalette},OutlineColour=&H00131313&,BorderStyle=3'[vout]`
      : ''

  const outputLabel = request.subtitlesEnabled && subtitlesPath ? '[vout]' : '[vcat]'

  args.push(
    '-filter_complex',
    `${videoStreams};${concatFilter}${subtitleFilter}`,
    '-map',
    outputLabel,
    '-map',
    `${request.segments.length}:a`,
    '-c:v',
    'libx264',
    '-preset',
    'veryfast',
    '-pix_fmt',
    'yuv420p',
    '-c:a',
    'aac',
    '-shortest',
    outputAbsolute,
  )

  const run = spawnSync('ffmpeg', args, { encoding: 'utf8' })
  if (run.status !== 0) {
    throw new Error(run.stderr || 'ffmpeg render failed')
  }

  return outputAbsolute
}

export async function renderVideoTimeline(request: RenderRequest): Promise<RenderResult> {
  mkdirSync(request.outputDir, { recursive: true })

  let subtitlesPath: string | null = null
  if (request.subtitlesEnabled) {
    subtitlesPath = join(request.outputDir, `subtitles-${request.videoId}.srt`)
    writeFileSync(subtitlesPath, buildSrt(request.segments), 'utf8')
  }

  const warnings: string[] = []
  let renderedAbsolute: string | null = null

  if (!ffmpegAvailable()) {
    warnings.push('ffmpeg was not found; generated a render manifest fallback instead of mp4 output')
    renderedAbsolute = renderFallbackManifest(request, subtitlesPath)
  } else {
    try {
      renderedAbsolute = renderWithFfmpeg(request, subtitlesPath)
    } catch (error) {
      warnings.push(`ffmpeg failed: ${(error as Error).message}`)
      renderedAbsolute = renderFallbackManifest(request, subtitlesPath)
    }
  }

  const usage: TokenUsage = {
    promptTokens: 0,
    completionTokens: 0,
    totalTokens: 0,
    estimatedCostUSD: Number((request.segments.length * 0.0025).toFixed(6)),
  }

  return {
    videoPath: renderedAbsolute,
    subtitlesPath,
    usage,
    warnings,
  }
}

export function resolvePublicMediaPath(absolutePath: string, mediaRootDir: string, mediaBasePath: string): string {
  if (!absolutePath.startsWith(mediaRootDir)) return absolutePath
  return `${mediaBasePath}/${basename(absolutePath)}`
}

export function mediaExists(mediaPath: string): boolean {
  return existsSync(mediaPath)
}
