export type VideoStatus = 'draft' | 'rendered' | 'approved' | 'uploaded'

export type ImageMode = 'stock' | 'hybrid' | 'ai'

export type TaskType =
  | 'script'
  | 'hook'
  | 'imagePrompt'
  | 'title'
  | 'stockSearch'
  | 'imageGeneration'
  | 'voiceover'
  | 'render'
  | 'upload'

export interface TokenUsage {
  promptTokens: number
  completionTokens: number
  totalTokens: number
  estimatedCostUSD: number
}

export interface ScriptSegment {
  text: string
  imagePrompt: string
}

export interface StructuredScript {
  hook: string
  segments: ScriptSegment[]
  title: string
  description: string
  hashtags: string[]
}

export interface ScriptInput {
  niche: string
  segmentCount: number
  temperature: number
  maxTokens: number
}

export interface ScriptOutput {
  script: StructuredScript
  usage: TokenUsage
}

export interface ImageResult {
  url: string
  width: number
  height: number
  source: 'stock' | 'ai'
  provider: string
  score?: number
}

export interface AudioResult {
  path: string
  durationSeconds: number
}

export interface TextGenerationProvider {
  name: string
  generate(input: ScriptInput): Promise<ScriptOutput>
  estimateCost?(usage: TokenUsage): number
}

export interface ImageGenerationProvider {
  name: string
  generate(prompt: string): Promise<ImageResult>
}

export interface StockImageProvider {
  name: string
  search(query: string): Promise<ImageResult[]>
}

export interface TTSProvider {
  name: string
  generateVoice(text: string): Promise<AudioResult>
}

export interface ProviderAuthField {
  key: string
  label: string
  placeholder?: string
  secret?: boolean
  required?: boolean
}

export interface ProviderCatalogEntry {
  id: string
  name: string
  models: string[]
  authFields: ProviderAuthField[]
}

export type ProviderCredentials = Record<string, Record<string, string>>

export interface ModelConfig {
  textProvider: string
  textModel: string
  temperature: number
  maxTokens: number
  imageMode: ImageMode
  stockProvider: string
  imageProvider: string
  imageModel: string
  ttsProvider: string
  ttsModel: string
  subtitles: boolean
}

export interface ModelCatalog {
  textProviders: ProviderCatalogEntry[]
  imageProviders: ProviderCatalogEntry[]
  stockProviders: ProviderCatalogEntry[]
  ttsProviders: ProviderCatalogEntry[]
  defaults: ModelConfig
}

export interface SegmentRenderData {
  index: number
  text: string
  imagePrompt: string
  imageUrl: string
  imageSource: 'stock' | 'ai'
  imageProvider: string
  imageWidth: number
  imageHeight: number
  wordCount: number
  durationSeconds: number
}

export interface VideoUsageRow {
  id: string
  videoId: string
  provider: string
  taskType: TaskType
  promptTokens: number
  completionTokens: number
  totalTokens: number
  costUSD: number
  createdAt: string
}

export interface VideoRecord {
  id: string
  niche: string
  structuredScript: StructuredScript
  audioPath: string | null
  segments: SegmentRenderData[]
  videoPath: string | null
  status: VideoStatus
  modelConfig: ModelConfig
  totalCostUSD: number
  createdAt: string
}

export interface VideoDetail extends VideoRecord {
  usage: VideoUsageRow[]
}

export interface GenerateVideoRequest {
  niche?: string
  modelConfig?: Partial<ModelConfig>
  segmentCount?: number
  providerCredentials?: ProviderCredentials
}

export interface RegenerateImageRequest {
  providerCredentials?: ProviderCredentials
}

export interface ApiError {
  error: string
}
