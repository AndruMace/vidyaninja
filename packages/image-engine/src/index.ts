import type {
  ImageGenerationProvider,
  ImageMode,
  ImageResult,
  ProviderCatalogEntry,
  ProviderCredentials,
  StockImageProvider,
  TokenUsage,
} from '@studio/shared-types'

const IMAGE_PROVIDER_CATALOG: ProviderCatalogEntry[] = [
  {
    id: 'openai-images',
    name: 'OpenAI Images',
    models: ['gpt-image-1'],
    authFields: [
      {
        key: 'apiKey',
        label: 'OpenAI API Key',
        placeholder: 'sk-...',
        secret: true,
        required: true,
      },
    ],
  },
]

const STOCK_PROVIDER_CATALOG: ProviderCatalogEntry[] = [
  {
    id: 'pexels',
    name: 'Pexels',
    models: ['curated-photos-v1'],
    authFields: [
      {
        key: 'apiKey',
        label: 'Pexels API Key',
        placeholder: 'pexels-api-key',
        secret: true,
        required: true,
      },
    ],
  },
  {
    id: 'pixabay',
    name: 'Pixabay',
    models: ['photo-search-v1'],
    authFields: [
      {
        key: 'apiKey',
        label: 'Pixabay API Key',
        placeholder: 'pixabay-api-key',
        secret: true,
        required: true,
      },
    ],
  },
]

export interface ImageSelectionResult {
  image: ImageResult
  usage: TokenUsage
  taskType: 'stockSearch' | 'imageGeneration'
}

function estimateTokens(text: string): number {
  const words = text.trim().split(/\s+/).filter(Boolean).length
  return Math.max(1, Math.ceil(words * 1.3))
}

function requireApiKey(credentials: ProviderCredentials, providerId: string): string {
  const apiKey = credentials[providerId]?.apiKey?.trim()
  if (!apiKey) {
    throw new Error(`Missing API key for provider \"${providerId}\"`)
  }
  return apiKey
}

function scoreImage(query: string, image: ImageResult): number {
  let score = 0
  if (Math.min(image.width, image.height) >= 1080) score += 4
  if (image.height > image.width) score += 2

  const queryWords = query.toLowerCase().split(/\W+/).filter(Boolean)
  const imageWords = image.url.toLowerCase().split(/\W+/).filter(Boolean)
  const matched = queryWords.filter((word) => imageWords.includes(word)).length
  score += Math.min(4, matched)

  return score
}

class PexelsStockProvider implements StockImageProvider {
  name = 'pexels'

  constructor(private readonly apiKey: string) {}

  async search(query: string): Promise<ImageResult[]> {
    const response = await fetch(
      `https://api.pexels.com/v1/search?query=${encodeURIComponent(query)}&per_page=12&orientation=portrait`,
      {
        headers: {
          Authorization: this.apiKey,
        },
      },
    )

    if (!response.ok) {
      const errText = await response.text()
      throw new Error(`Pexels search failed: ${errText}`)
    }

    const json = (await response.json()) as {
      photos?: Array<{ width: number; height: number; src?: { original?: string; portrait?: string; large2x?: string } }>
    }

    return (json.photos ?? []).reduce<ImageResult[]>((results, photo) => {
        const url = photo.src?.portrait ?? photo.src?.large2x ?? photo.src?.original
        if (!url) return results

        results.push({
          url,
          width: photo.width,
          height: photo.height,
          source: 'stock' as const,
          provider: this.name,
        })
        return results
      }, [])
  }
}

class PixabayStockProvider implements StockImageProvider {
  name = 'pixabay'

  constructor(private readonly apiKey: string) {}

  async search(query: string): Promise<ImageResult[]> {
    const response = await fetch(
      `https://pixabay.com/api/?key=${encodeURIComponent(this.apiKey)}&q=${encodeURIComponent(query)}&image_type=photo&orientation=vertical&per_page=12`,
    )

    if (!response.ok) {
      const errText = await response.text()
      throw new Error(`Pixabay search failed: ${errText}`)
    }

    const json = (await response.json()) as {
      hits?: Array<{ largeImageURL?: string; imageWidth: number; imageHeight: number }>
    }

    return (json.hits ?? []).reduce<ImageResult[]>((results, hit) => {
        if (!hit.largeImageURL) return results
        results.push({
          url: hit.largeImageURL,
          width: hit.imageWidth,
          height: hit.imageHeight,
          source: 'stock' as const,
          provider: this.name,
        })
        return results
      }, [])
  }
}

class OpenAIImageProvider implements ImageGenerationProvider {
  name: string

  constructor(
    private readonly model: string,
    private readonly apiKey: string,
  ) {
    this.name = `openai-images:${model}`
  }

  async generate(prompt: string): Promise<ImageResult> {
    const response = await fetch('https://api.openai.com/v1/images/generations', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${this.apiKey}`,
      },
      body: JSON.stringify({
        model: this.model,
        prompt,
        size: '1024x1792',
      }),
    })

    if (!response.ok) {
      const errText = await response.text()
      throw new Error(`OpenAI image generation failed: ${errText}`)
    }

    const json = (await response.json()) as {
      data?: Array<{ url?: string; b64_json?: string }>
    }

    const entry = json.data?.[0]
    if (!entry) {
      throw new Error('OpenAI returned no generated image data')
    }

    const url = entry.url ?? (entry.b64_json ? `data:image/png;base64,${entry.b64_json}` : null)
    if (!url) {
      throw new Error('OpenAI response had no image url or image bytes')
    }

    return {
      url,
      width: 1024,
      height: 1792,
      source: 'ai',
      provider: this.name,
    }
  }
}

export async function selectImageForPrompt(input: {
  prompt: string
  mode: ImageMode
  threshold: number
  stockProvider?: StockImageProvider
  aiProvider?: ImageGenerationProvider
}): Promise<ImageSelectionResult> {
  const promptTokens = estimateTokens(input.prompt)

  if (input.mode === 'ai') {
    if (!input.aiProvider) {
      throw new Error('No AI image provider configured')
    }

    const generated = await input.aiProvider.generate(input.prompt)
    return {
      image: generated,
      usage: {
        promptTokens,
        completionTokens: 40,
        totalTokens: promptTokens + 40,
        estimatedCostUSD: Number(((promptTokens + 40) * 0.0000018).toFixed(6)),
      },
      taskType: 'imageGeneration',
    }
  }

  if (!input.stockProvider) {
    throw new Error('No stock provider configured')
  }

  const stockResults = await input.stockProvider.search(input.prompt)
  const scored = stockResults
    .map((result) => ({ ...result, score: scoreImage(input.prompt, result) }))
    .sort((left, right) => (right.score ?? 0) - (left.score ?? 0))

  const bestStock = scored[0]

  if (input.mode === 'stock' || (bestStock?.score ?? 0) >= input.threshold) {
    if (!bestStock) {
      throw new Error('Stock provider returned no usable images')
    }

    return {
      image: bestStock,
      usage: {
        promptTokens,
        completionTokens: 12,
        totalTokens: promptTokens + 12,
        estimatedCostUSD: Number(((promptTokens + 12) * 0.0000005).toFixed(6)),
      },
      taskType: 'stockSearch',
    }
  }

  if (!input.aiProvider) {
    throw new Error('Hybrid mode requires an AI image provider for fallback')
  }

  const generated = await input.aiProvider.generate(input.prompt)
  return {
    image: generated,
    usage: {
      promptTokens,
      completionTokens: 40,
      totalTokens: promptTokens + 40,
      estimatedCostUSD: Number(((promptTokens + 40) * 0.0000018).toFixed(6)),
    },
    taskType: 'imageGeneration',
  }
}

export function getImageProviderCatalog(): ProviderCatalogEntry[] {
  return IMAGE_PROVIDER_CATALOG
}

export function getStockProviderCatalog(): ProviderCatalogEntry[] {
  return STOCK_PROVIDER_CATALOG
}

export function createImageGenerationProvider(input: {
  providerId: string
  model: string
  credentials: ProviderCredentials
}): ImageGenerationProvider {
  if (input.providerId === 'openai-images') {
    return new OpenAIImageProvider(input.model, requireApiKey(input.credentials, 'openai-images'))
  }

  throw new Error(`Unsupported image provider: ${input.providerId}`)
}

export function createStockImageProvider(input: {
  providerId: string
  credentials: ProviderCredentials
}): StockImageProvider {
  if (input.providerId === 'pexels') {
    return new PexelsStockProvider(requireApiKey(input.credentials, 'pexels'))
  }

  if (input.providerId === 'pixabay') {
    return new PixabayStockProvider(requireApiKey(input.credentials, 'pixabay'))
  }

  throw new Error(`Unsupported stock provider: ${input.providerId}`)
}
