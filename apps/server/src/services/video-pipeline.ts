import { randomUUID } from 'node:crypto'
import { basename, join } from 'node:path'
import { createTextProvider, getTextProviderCatalog } from '@studio/ai-core'
import {
  createImageGenerationProvider,
  createStockImageProvider,
  getImageProviderCatalog,
  getStockProviderCatalog,
  selectImageForPrompt,
} from '@studio/image-engine'
import type {
  GenerateVideoRequest,
  ModelCatalog,
  ModelConfig,
  ProviderCatalogEntry,
  ProviderCredentials,
  SegmentRenderData,
  TokenUsage,
  VideoDetail,
  VideoRecord,
  VideoStatus,
} from '@studio/shared-types'
import {
  countWordsBySegment,
  createTTSProvider,
  estimateTTSUsage,
  getTTSProviderCatalog,
} from '@studio/tts-engine'
import {
  buildDurationsFromWords,
  renderVideoTimeline,
  resolvePublicMediaPath,
} from '@studio/video-engine'
import { StudioDatabase } from '../lib/database.js'
import {
  AUDIO_DIR,
  IMAGES_DIR,
  MEDIA_AUDIO_BASE,
  MEDIA_VIDEO_BASE,
  VIDEO_DIR,
} from '../lib/paths.js'

export interface RenderResponse {
  video: VideoDetail
  warnings: string[]
  subtitlesPath: string | null
}

const DEFAULT_MODEL_CONFIG: ModelConfig = {
  textProvider: 'openai',
  textModel: 'gpt-4o-mini',
  temperature: 0.7,
  maxTokens: 900,
  imageMode: 'hybrid',
  stockProvider: 'pexels',
  imageProvider: 'openai-images',
  imageModel: 'gpt-image-1',
  ttsProvider: 'openai-tts',
  ttsModel: 'gpt-4o-mini-tts',
  subtitles: true,
}

function clampTemperature(value: number): number {
  return Number(Math.min(1.5, Math.max(0, value)).toFixed(2))
}

function clampMaxTokens(value: number): number {
  return Math.max(300, Math.min(4000, Math.round(value)))
}

function clampImageMode(value: string): ModelConfig['imageMode'] {
  if (value === 'stock' || value === 'hybrid' || value === 'ai') return value
  return 'hybrid'
}

function byId(entries: ProviderCatalogEntry[], id: string): ProviderCatalogEntry | undefined {
  return entries.find((entry) => entry.id === id)
}

function firstModel(entry: ProviderCatalogEntry): string {
  if (entry.models.length === 0) {
    throw new Error(`Provider ${entry.id} has no models configured`)
  }
  return entry.models[0]
}

function requiredProvidersForConfig(config: ModelConfig): string[] {
  const ids = [config.textProvider, config.ttsProvider]
  if (config.imageMode !== 'ai') ids.push(config.stockProvider)
  if (config.imageMode !== 'stock') ids.push(config.imageProvider)
  return Array.from(new Set(ids))
}

function requiredImageProvidersForConfig(config: ModelConfig): string[] {
  const ids: string[] = []
  if (config.imageMode !== 'ai') ids.push(config.stockProvider)
  if (config.imageMode !== 'stock') ids.push(config.imageProvider)
  return Array.from(new Set(ids))
}

function validateCredentialsForProviders(
  providers: ProviderCatalogEntry[],
  providerIds: string[],
  credentials: ProviderCredentials,
): void {
  providerIds.forEach((providerId) => {
    const provider = providers.find((entry) => entry.id === providerId)
    if (!provider) {
      throw new Error(`Unknown provider: ${providerId}`)
    }

    const requiredFields = provider.authFields.filter((field) => field.required)
    requiredFields.forEach((field) => {
      const value = credentials[providerId]?.[field.key]?.trim()
      if (!value) {
        throw new Error(`Missing required credential: ${field.label}`)
      }
    })
  })
}

function splitUsage(usage: TokenUsage): Array<{ taskType: 'script' | 'hook' | 'title'; usage: TokenUsage }> {
  const makeSlice = (ratio: number): TokenUsage => {
    const promptTokens = Math.max(0, Math.round(usage.promptTokens * ratio))
    const completionTokens = Math.max(0, Math.round(usage.completionTokens * ratio))
    const totalTokens = promptTokens + completionTokens
    return {
      promptTokens,
      completionTokens,
      totalTokens,
      estimatedCostUSD: Number((usage.estimatedCostUSD * ratio).toFixed(6)),
    }
  }

  return [
    { taskType: 'script', usage: makeSlice(0.6) },
    { taskType: 'hook', usage: makeSlice(0.2) },
    { taskType: 'title', usage: makeSlice(0.2) },
  ]
}

function withVariance(seed: number): number {
  return Number((Math.sin(seed * 999) % 1).toFixed(2))
}

function assertStatus(status: VideoStatus, allowed: VideoStatus[], message: string): void {
  if (!allowed.includes(status)) {
    throw new Error(message)
  }
}

export class VideoPipeline {
  constructor(private readonly db: StudioDatabase) {}

  getModelCatalog(): ModelCatalog {
    return {
      textProviders: getTextProviderCatalog(),
      imageProviders: getImageProviderCatalog(),
      stockProviders: getStockProviderCatalog(),
      ttsProviders: getTTSProviderCatalog(),
      defaults: DEFAULT_MODEL_CONFIG,
    }
  }

  private normalizeConfig(input?: Partial<ModelConfig>): ModelConfig {
    const catalog = this.getModelCatalog()
    const merged: ModelConfig = {
      ...DEFAULT_MODEL_CONFIG,
      ...input,
    }

    merged.temperature = clampTemperature(merged.temperature)
    merged.maxTokens = clampMaxTokens(merged.maxTokens)
    merged.imageMode = clampImageMode(merged.imageMode)

    const textProvider = byId(catalog.textProviders, merged.textProvider) ?? byId(catalog.textProviders, DEFAULT_MODEL_CONFIG.textProvider)
    const imageProvider = byId(catalog.imageProviders, merged.imageProvider) ?? byId(catalog.imageProviders, DEFAULT_MODEL_CONFIG.imageProvider)
    const stockProvider = byId(catalog.stockProviders, merged.stockProvider) ?? byId(catalog.stockProviders, DEFAULT_MODEL_CONFIG.stockProvider)
    const ttsProvider = byId(catalog.ttsProviders, merged.ttsProvider) ?? byId(catalog.ttsProviders, DEFAULT_MODEL_CONFIG.ttsProvider)

    if (!textProvider || !imageProvider || !stockProvider || !ttsProvider) {
      throw new Error('Provider catalog is invalid')
    }

    merged.textProvider = textProvider.id
    merged.imageProvider = imageProvider.id
    merged.stockProvider = stockProvider.id
    merged.ttsProvider = ttsProvider.id

    if (!textProvider.models.includes(merged.textModel)) {
      merged.textModel = firstModel(textProvider)
    }
    if (!imageProvider.models.includes(merged.imageModel)) {
      merged.imageModel = firstModel(imageProvider)
    }
    if (!ttsProvider.models.includes(merged.ttsModel)) {
      merged.ttsModel = firstModel(ttsProvider)
    }

    return merged
  }

  listVideos(): VideoRecord[] {
    return this.db.listVideos()
  }

  getVideo(videoId: string): VideoDetail {
    const video = this.db.getVideoDetail(videoId)
    if (!video) throw new Error('Video not found')
    return video
  }

  deleteVideo(videoId: string): void {
    this.db.deleteVideo(videoId)
  }

  async generateDraft(input: GenerateVideoRequest): Promise<VideoDetail> {
    const niche = input.niche?.trim() || 'happy stories'
    const segmentCount = Math.max(4, Math.min(6, input.segmentCount ?? 5))
    const modelConfig = this.normalizeConfig(input.modelConfig)
    const credentials = input.providerCredentials ?? {}

    const catalog = this.getModelCatalog()
    const allProviders = [
      ...catalog.textProviders,
      ...catalog.imageProviders,
      ...catalog.stockProviders,
      ...catalog.ttsProviders,
    ]
    validateCredentialsForProviders(allProviders, requiredProvidersForConfig(modelConfig), credentials)

    const textProvider = createTextProvider({
      providerId: modelConfig.textProvider,
      model: modelConfig.textModel,
      credentials,
    })

    const scriptOutput = await textProvider.generate({
      niche,
      segmentCount,
      temperature: modelConfig.temperature,
      maxTokens: modelConfig.maxTokens,
    })

    const videoId = randomUUID()

    const stockProvider =
      modelConfig.imageMode === 'ai'
        ? undefined
        : createStockImageProvider({
            providerId: modelConfig.stockProvider,
            credentials,
          })

    const aiProvider =
      modelConfig.imageMode === 'stock'
        ? undefined
        : createImageGenerationProvider({
            providerId: modelConfig.imageProvider,
            model: modelConfig.imageModel,
            credentials,
          })

    const segments: SegmentRenderData[] = []
    const seed = Date.now() / 1000

    for (let index = 0; index < scriptOutput.script.segments.length; index += 1) {
      const segment = scriptOutput.script.segments[index]
      const selection = await selectImageForPrompt({
        prompt: segment.imagePrompt,
        mode: modelConfig.imageMode,
        threshold: 7,
        stockProvider,
        aiProvider,
      })

      const wordCount = segment.text.trim().split(/\s+/).filter(Boolean).length
      segments.push({
        index,
        text: segment.text,
        imagePrompt: segment.imagePrompt,
        imageUrl: selection.image.url,
        imageSource: selection.image.source,
        imageProvider: selection.image.provider,
        imageWidth: selection.image.width,
        imageHeight: selection.image.height,
        wordCount,
        durationSeconds: 0,
      })

      this.db.insertUsage({
        videoId,
        provider: selection.image.provider,
        taskType: 'imagePrompt',
        promptTokens: selection.usage.promptTokens,
        completionTokens: selection.usage.completionTokens,
        totalTokens: selection.usage.totalTokens,
        costUSD: selection.usage.estimatedCostUSD,
      })
    }

    const narration = [scriptOutput.script.hook, ...segments.map((segment) => segment.text)].join(' ')

    const ttsProvider = createTTSProvider({
      providerId: modelConfig.ttsProvider,
      model: modelConfig.ttsModel,
      credentials,
      context: {
        outputDir: AUDIO_DIR,
        mediaBasePath: MEDIA_AUDIO_BASE,
      },
    })

    const audio = await ttsProvider.generateVoice(narration)
    const wordsPerSegment = countWordsBySegment(segments.map((segment) => segment.text))
    const durations = buildDurationsFromWords(wordsPerSegment, audio.durationSeconds, withVariance(seed))

    durations.forEach((duration, index) => {
      segments[index] = {
        ...segments[index],
        durationSeconds: Math.max(1.5, duration),
      }
    })

    const video: VideoRecord = {
      id: videoId,
      niche,
      structuredScript: scriptOutput.script,
      audioPath: audio.path,
      segments,
      videoPath: null,
      status: 'draft',
      modelConfig,
      totalCostUSD: 0,
      createdAt: new Date().toISOString(),
    }

    this.db.insertVideo(video)

    splitUsage(scriptOutput.usage).forEach((entry) => {
      this.db.insertUsage({
        videoId,
        provider: textProvider.name,
        taskType: entry.taskType,
        promptTokens: entry.usage.promptTokens,
        completionTokens: entry.usage.completionTokens,
        totalTokens: entry.usage.totalTokens,
        costUSD: entry.usage.estimatedCostUSD,
      })
    })

    const ttsUsage = estimateTTSUsage(narration, modelConfig.ttsProvider)
    this.db.insertUsage({
      videoId,
      provider: ttsProvider.name,
      taskType: 'voiceover',
      promptTokens: ttsUsage.promptTokens,
      completionTokens: ttsUsage.completionTokens,
      totalTokens: ttsUsage.totalTokens,
      costUSD: ttsUsage.estimatedCostUSD,
    })

    this.db.recalculateVideoCost(videoId)

    const detail = this.db.getVideoDetail(videoId)
    if (!detail) throw new Error('Failed to load generated video')
    return detail
  }

  async regenerateImage(videoId: string, segmentIndex: number, providerCredentials?: ProviderCredentials): Promise<VideoDetail> {
    const video = this.db.getVideo(videoId)
    if (!video) throw new Error('Video not found')

    if (segmentIndex < 0 || segmentIndex >= video.segments.length) {
      throw new Error('Segment index is out of range')
    }

    const modelConfig = this.normalizeConfig(video.modelConfig)
    const credentials = providerCredentials ?? {}

    const catalog = this.getModelCatalog()
    const allProviders = [
      ...catalog.textProviders,
      ...catalog.imageProviders,
      ...catalog.stockProviders,
      ...catalog.ttsProviders,
    ]

    validateCredentialsForProviders(allProviders, requiredImageProvidersForConfig(modelConfig), credentials)

    const segment = video.segments[segmentIndex]

    const stockProvider =
      modelConfig.imageMode === 'ai'
        ? undefined
        : createStockImageProvider({
            providerId: modelConfig.stockProvider,
            credentials,
          })

    const aiProvider =
      modelConfig.imageMode === 'stock'
        ? undefined
        : createImageGenerationProvider({
            providerId: modelConfig.imageProvider,
            model: modelConfig.imageModel,
            credentials,
          })

    const selection = await selectImageForPrompt({
      prompt: segment.imagePrompt,
      mode: modelConfig.imageMode,
      threshold: 7,
      stockProvider,
      aiProvider,
    })

    const updatedSegments = [...video.segments]
    updatedSegments[segmentIndex] = {
      ...segment,
      imageUrl: selection.image.url,
      imageSource: selection.image.source,
      imageProvider: selection.image.provider,
      imageWidth: selection.image.width,
      imageHeight: selection.image.height,
    }

    this.db.updateVideo(videoId, {
      segments: updatedSegments,
      status: 'draft',
      videoPath: null,
      modelConfig,
    })

    this.db.insertUsage({
      videoId,
      provider: selection.image.provider,
      taskType: 'imagePrompt',
      promptTokens: selection.usage.promptTokens,
      completionTokens: selection.usage.completionTokens,
      totalTokens: selection.usage.totalTokens,
      costUSD: selection.usage.estimatedCostUSD,
    })

    this.db.recalculateVideoCost(videoId)

    const detail = this.db.getVideoDetail(videoId)
    if (!detail) throw new Error('Video not found after image regeneration')
    return detail
  }

  async renderVideo(videoId: string): Promise<RenderResponse> {
    const video = this.db.getVideo(videoId)
    if (!video) throw new Error('Video not found')

    assertStatus(video.status, ['draft', 'rendered'], 'Only draft or rendered videos can be rendered')

    if (!video.audioPath) {
      throw new Error('Audio is missing; cannot render video')
    }

    const audioAbsolutePath = join(AUDIO_DIR, basename(video.audioPath))

    const render = await renderVideoTimeline({
      videoId,
      segments: video.segments,
      audioAbsolutePath,
      mediaRootDir: IMAGES_DIR,
      outputDir: VIDEO_DIR,
      subtitlesEnabled: video.modelConfig.subtitles,
      subtitleStyleSeed: Date.now(),
    })

    const publicVideoPath = render.videoPath
      ? resolvePublicMediaPath(render.videoPath, VIDEO_DIR, MEDIA_VIDEO_BASE)
      : null

    const publicSubtitlesPath = render.subtitlesPath
      ? resolvePublicMediaPath(render.subtitlesPath, VIDEO_DIR, MEDIA_VIDEO_BASE)
      : null

    this.db.updateVideo(videoId, {
      videoPath: publicVideoPath,
      status: 'rendered',
    })

    this.db.insertUsage({
      videoId,
      provider: 'video-engine',
      taskType: 'render',
      promptTokens: render.usage.promptTokens,
      completionTokens: render.usage.completionTokens,
      totalTokens: render.usage.totalTokens,
      costUSD: render.usage.estimatedCostUSD,
    })

    this.db.recalculateVideoCost(videoId)

    const detail = this.db.getVideoDetail(videoId)
    if (!detail) throw new Error('Video not found after rendering')

    return {
      video: detail,
      warnings: render.warnings,
      subtitlesPath: publicSubtitlesPath,
    }
  }

  approveVideo(videoId: string): VideoDetail {
    const video = this.db.getVideo(videoId)
    if (!video) throw new Error('Video not found')

    assertStatus(video.status, ['rendered'], 'Video must be rendered before approval')

    this.db.updateVideo(videoId, { status: 'approved' })
    const detail = this.db.getVideoDetail(videoId)
    if (!detail) throw new Error('Video not found after approval')
    return detail
  }

  uploadVideo(videoId: string): VideoDetail {
    const video = this.db.getVideo(videoId)
    if (!video) throw new Error('Video not found')

    assertStatus(video.status, ['approved'], 'Video must be approved before upload')

    this.db.updateVideo(videoId, { status: 'uploaded' })
    this.db.insertUsage({
      videoId,
      provider: 'manual-upload',
      taskType: 'upload',
      promptTokens: 0,
      completionTokens: 0,
      totalTokens: 0,
      costUSD: 0,
    })
    this.db.recalculateVideoCost(videoId)

    const detail = this.db.getVideoDetail(videoId)
    if (!detail) throw new Error('Video not found after upload')
    return detail
  }
}
