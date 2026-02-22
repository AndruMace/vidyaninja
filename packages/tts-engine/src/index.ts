import { mkdirSync, writeFileSync } from 'node:fs'
import { basename, extname, join } from 'node:path'
import { randomUUID } from 'node:crypto'
import type { AudioResult, ProviderCatalogEntry, ProviderCredentials, TTSProvider, TokenUsage } from '@studio/shared-types'

export interface TTSContext {
  outputDir: string
  mediaBasePath: string
}

const TTS_PROVIDER_CATALOG: ProviderCatalogEntry[] = [
  {
    id: 'openai-tts',
    name: 'OpenAI TTS',
    models: ['gpt-4o-mini-tts', 'tts-1-hd'],
    authFields: [
      {
        key: 'apiKey',
        label: 'OpenAI API Key',
        placeholder: 'sk-...',
        secret: true,
        required: true,
      },
      {
        key: 'voice',
        label: 'OpenAI Voice',
        placeholder: 'alloy',
      },
    ],
  },
  {
    id: 'elevenlabs',
    name: 'ElevenLabs',
    models: ['eleven_multilingual_v2', 'eleven_turbo_v2_5'],
    authFields: [
      {
        key: 'apiKey',
        label: 'ElevenLabs API Key',
        placeholder: 'elevenlabs-api-key',
        secret: true,
        required: true,
      },
      {
        key: 'voiceId',
        label: 'ElevenLabs Voice ID',
        placeholder: 'pNInz6obpgDQGcFmaJgB',
        required: true,
      },
    ],
  },
]

function estimateWords(text: string): number {
  return text.trim().split(/\s+/).filter(Boolean).length
}

function estimateDurationSeconds(text: string): number {
  return Math.max(6, Number((estimateWords(text) * 0.42).toFixed(2)))
}

function inferExtension(contentType: string, fallback = 'mp3'): string {
  if (!contentType) return fallback
  if (contentType.includes('mpeg')) return 'mp3'
  if (contentType.includes('wav')) return 'wav'
  if (contentType.includes('ogg')) return 'ogg'
  return fallback
}

function requireCredential(credentials: ProviderCredentials, providerId: string, key: string, label: string): string {
  const value = credentials[providerId]?.[key]?.trim()
  if (!value) {
    throw new Error(`Missing ${label} for provider \"${providerId}\"`)
  }
  return value
}

function saveAudioBuffer(buffer: Buffer, outputDir: string, mediaBasePath: string, ext: string): string {
  mkdirSync(outputDir, { recursive: true })
  const fileName = `voice-${randomUUID().slice(0, 10)}.${ext}`
  const absPath = join(outputDir, fileName)
  writeFileSync(absPath, buffer)
  return `${mediaBasePath}/${basename(absPath)}`
}

class OpenAITTSProvider implements TTSProvider {
  name: string

  constructor(
    private readonly model: string,
    private readonly apiKey: string,
    private readonly voice: string,
    private readonly context: TTSContext,
  ) {
    this.name = `openai-tts:${model}`
  }

  async generateVoice(text: string): Promise<AudioResult> {
    const response = await fetch('https://api.openai.com/v1/audio/speech', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${this.apiKey}`,
      },
      body: JSON.stringify({
        model: this.model,
        voice: this.voice,
        input: text,
        format: 'mp3',
      }),
    })

    if (!response.ok) {
      const errText = await response.text()
      throw new Error(`OpenAI TTS failed: ${errText}`)
    }

    const buffer = Buffer.from(await response.arrayBuffer())
    const ext = inferExtension(response.headers.get('content-type') ?? '', 'mp3')

    return {
      path: saveAudioBuffer(buffer, this.context.outputDir, this.context.mediaBasePath, ext),
      durationSeconds: estimateDurationSeconds(text),
    }
  }
}

class ElevenLabsTTSProvider implements TTSProvider {
  name: string

  constructor(
    private readonly model: string,
    private readonly apiKey: string,
    private readonly voiceId: string,
    private readonly context: TTSContext,
  ) {
    this.name = `elevenlabs:${model}`
  }

  async generateVoice(text: string): Promise<AudioResult> {
    const response = await fetch(`https://api.elevenlabs.io/v1/text-to-speech/${this.voiceId}`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'xi-api-key': this.apiKey,
      },
      body: JSON.stringify({
        model_id: this.model,
        text,
      }),
    })

    if (!response.ok) {
      const errText = await response.text()
      throw new Error(`ElevenLabs TTS failed: ${errText}`)
    }

    const buffer = Buffer.from(await response.arrayBuffer())
    const ext = inferExtension(response.headers.get('content-type') ?? '', 'mp3')

    return {
      path: saveAudioBuffer(buffer, this.context.outputDir, this.context.mediaBasePath, ext),
      durationSeconds: estimateDurationSeconds(text),
    }
  }
}

export function estimateTTSUsage(text: string, providerId: string): TokenUsage {
  const words = estimateWords(text)
  const promptTokens = Math.ceil(words * 1.1)
  const completionTokens = Math.ceil(words * 0.2)
  const totalTokens = promptTokens + completionTokens

  const costPerWord = providerId === 'elevenlabs' ? 0.000022 : 0.000016

  return {
    promptTokens,
    completionTokens,
    totalTokens,
    estimatedCostUSD: Number((words * costPerWord).toFixed(6)),
  }
}

export function getTTSProviderCatalog(): ProviderCatalogEntry[] {
  return TTS_PROVIDER_CATALOG
}

export function createTTSProvider(input: {
  providerId: string
  model: string
  credentials: ProviderCredentials
  context: TTSContext
}): TTSProvider {
  if (input.providerId === 'openai-tts') {
    const apiKey = requireCredential(input.credentials, 'openai-tts', 'apiKey', 'OpenAI API Key')
    const voice = input.credentials['openai-tts']?.voice?.trim() || 'alloy'
    return new OpenAITTSProvider(input.model, apiKey, voice, input.context)
  }

  if (input.providerId === 'elevenlabs') {
    const apiKey = requireCredential(input.credentials, 'elevenlabs', 'apiKey', 'ElevenLabs API Key')
    const voiceId = requireCredential(input.credentials, 'elevenlabs', 'voiceId', 'ElevenLabs Voice ID')
    return new ElevenLabsTTSProvider(input.model, apiKey, voiceId, input.context)
  }

  throw new Error(`Unsupported TTS provider: ${input.providerId}`)
}

export function countWordsBySegment(segments: string[]): number[] {
  return segments.map((segment) => estimateWords(segment))
}

export function getAudioAbsolutePath(mediaPath: string, outputDir: string): string {
  const extension = extname(mediaPath)
  const fileName = basename(mediaPath)
  if (!extension) {
    return join(outputDir, `${fileName}.mp3`)
  }
  return join(outputDir, fileName)
}
