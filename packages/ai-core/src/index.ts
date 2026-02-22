import type {
  ProviderCatalogEntry,
  ProviderCredentials,
  ScriptInput,
  ScriptOutput,
  StructuredScript,
  TextGenerationProvider,
  TokenUsage,
} from '@studio/shared-types'

const TEXT_PROVIDER_CATALOG: ProviderCatalogEntry[] = [
  {
    id: 'openai',
    name: 'OpenAI',
    models: ['gpt-4o-mini', 'gpt-4.1-mini'],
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
  {
    id: 'anthropic',
    name: 'Anthropic',
    models: ['claude-3-5-haiku-latest', 'claude-3-5-sonnet-latest'],
    authFields: [
      {
        key: 'apiKey',
        label: 'Anthropic API Key',
        placeholder: 'sk-ant-...',
        secret: true,
        required: true,
      },
    ],
  },
]

const MODEL_PRICING_PER_1K: Record<string, { prompt: number; completion: number }> = {
  'gpt-4o-mini': { prompt: 0.00015, completion: 0.0006 },
  'gpt-4.1-mini': { prompt: 0.0002, completion: 0.0008 },
  'claude-3-5-haiku-latest': { prompt: 0.00025, completion: 0.00125 },
  'claude-3-5-sonnet-latest': { prompt: 0.003, completion: 0.015 },
}

function estimateTokens(text: string): number {
  const words = text.trim().split(/\s+/).filter(Boolean).length
  return Math.max(1, Math.ceil(words * 1.35))
}

function extractJsonObject(content: string): string {
  const first = content.indexOf('{')
  const last = content.lastIndexOf('}')
  if (first === -1 || last === -1 || last <= first) {
    throw new Error('Model response did not contain valid JSON')
  }
  return content.slice(first, last + 1)
}

function clampSegments(segments: StructuredScript['segments'], targetCount: number): StructuredScript['segments'] {
  const safe = segments
    .filter((segment) => segment?.text && segment?.imagePrompt)
    .map((segment) => ({
      text: segment.text.trim(),
      imagePrompt: segment.imagePrompt.trim(),
    }))

  if (safe.length >= targetCount) {
    return safe.slice(0, targetCount)
  }

  const extras = Array.from({ length: targetCount - safe.length }, (_, index) => ({
    text: `Positive turning point ${index + 1}.`,
    imagePrompt: `happy story portrait scene ${index + 1}, vertical 9:16`,
  }))

  return [...safe, ...extras]
}

function normalizeScript(raw: unknown, input: ScriptInput): StructuredScript {
  const fallbackNiche = input.niche?.trim() || 'happy stories'
  const targetSegments = Math.max(4, Math.min(6, input.segmentCount))

  if (!raw || typeof raw !== 'object') {
    throw new Error('Structured script response is malformed')
  }

  const candidate = raw as Partial<StructuredScript>

  const segments = clampSegments(Array.isArray(candidate.segments) ? candidate.segments : [], targetSegments)

  return {
    hook: (candidate.hook ?? `A surprising happy twist in ${fallbackNiche}.`).trim(),
    segments,
    title: (candidate.title ?? `${fallbackNiche}: 60-second uplifting story`).trim(),
    description: (candidate.description ?? 'A short uplifting story about momentum and kindness.').trim(),
    hashtags: Array.isArray(candidate.hashtags) && candidate.hashtags.length > 0
      ? candidate.hashtags.map((tag) => tag.trim())
      : ['#happystories', '#shorts', '#positivity'],
  }
}

function buildEstimatedUsage(model: string, promptText: string, outputText: string): TokenUsage {
  const promptTokens = estimateTokens(promptText)
  const completionTokens = estimateTokens(outputText)
  const totalTokens = promptTokens + completionTokens
  const pricing = MODEL_PRICING_PER_1K[model] ?? { prompt: 0.001, completion: 0.003 }
  const estimatedCostUSD = (promptTokens / 1000) * pricing.prompt + (completionTokens / 1000) * pricing.completion

  return {
    promptTokens,
    completionTokens,
    totalTokens,
    estimatedCostUSD: Number(estimatedCostUSD.toFixed(6)),
  }
}

function makePrompt(input: ScriptInput): string {
  return `You are writing a YouTube Shorts script in strict JSON only.

Return this exact JSON shape:
{
  "hook": "...",
  "segments": [
    { "text": "...", "imagePrompt": "..." }
  ],
  "title": "...",
  "description": "...",
  "hashtags": ["#...", "#..."]
}

Requirements:
- niche: ${input.niche}
- segment count: ${input.segmentCount} (between 4 and 6)
- each segment should be concise and emotionally uplifting
- imagePrompt must be vivid and suitable for portrait framing
- return valid JSON and no markdown.`
}

function requireApiKey(credentials: ProviderCredentials, providerId: string): string {
  const apiKey = credentials[providerId]?.apiKey?.trim()
  if (!apiKey) {
    throw new Error(`Missing API key for provider \"${providerId}\"`)
  }
  return apiKey
}

class OpenAITextProvider implements TextGenerationProvider {
  name: string

  constructor(
    private readonly model: string,
    private readonly apiKey: string,
  ) {
    this.name = `openai:${model}`
  }

  async generate(input: ScriptInput): Promise<ScriptOutput> {
    const prompt = makePrompt(input)

    const response = await fetch('https://api.openai.com/v1/chat/completions', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${this.apiKey}`,
      },
      body: JSON.stringify({
        model: this.model,
        temperature: input.temperature,
        max_tokens: input.maxTokens,
        messages: [
          {
            role: 'system',
            content: 'You generate structured JSON for short-form video scripts.',
          },
          {
            role: 'user',
            content: prompt,
          },
        ],
      }),
    })

    if (!response.ok) {
      const errText = await response.text()
      throw new Error(`OpenAI text generation failed: ${errText}`)
    }

    const json = (await response.json()) as {
      choices?: Array<{ message?: { content?: string } }>
      usage?: { prompt_tokens?: number; completion_tokens?: number; total_tokens?: number }
    }

    const content = json.choices?.[0]?.message?.content
    if (!content) {
      throw new Error('OpenAI returned an empty text generation response')
    }

    const script = normalizeScript(JSON.parse(extractJsonObject(content)), input)

    const promptTokens = json.usage?.prompt_tokens ?? estimateTokens(prompt)
    const completionTokens = json.usage?.completion_tokens ?? estimateTokens(content)
    const totalTokens = json.usage?.total_tokens ?? promptTokens + completionTokens

    const estimatedCostUSD = Number(
      (((promptTokens / 1000) * (MODEL_PRICING_PER_1K[this.model]?.prompt ?? 0.001)) +
        ((completionTokens / 1000) * (MODEL_PRICING_PER_1K[this.model]?.completion ?? 0.003))).toFixed(6),
    )

    return {
      script,
      usage: {
        promptTokens,
        completionTokens,
        totalTokens,
        estimatedCostUSD,
      },
    }
  }
}

class AnthropicTextProvider implements TextGenerationProvider {
  name: string

  constructor(
    private readonly model: string,
    private readonly apiKey: string,
  ) {
    this.name = `anthropic:${model}`
  }

  async generate(input: ScriptInput): Promise<ScriptOutput> {
    const prompt = makePrompt(input)

    const response = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-api-key': this.apiKey,
        'anthropic-version': '2023-06-01',
      },
      body: JSON.stringify({
        model: this.model,
        max_tokens: input.maxTokens,
        temperature: input.temperature,
        messages: [
          {
            role: 'user',
            content: prompt,
          },
        ],
      }),
    })

    if (!response.ok) {
      const errText = await response.text()
      throw new Error(`Anthropic text generation failed: ${errText}`)
    }

    const json = (await response.json()) as {
      content?: Array<{ type: string; text?: string }>
      usage?: { input_tokens?: number; output_tokens?: number }
    }

    const content = json.content?.find((part) => part.type === 'text')?.text
    if (!content) {
      throw new Error('Anthropic returned an empty text generation response')
    }

    const script = normalizeScript(JSON.parse(extractJsonObject(content)), input)

    const usage = buildEstimatedUsage(this.model, prompt, content)
    usage.promptTokens = json.usage?.input_tokens ?? usage.promptTokens
    usage.completionTokens = json.usage?.output_tokens ?? usage.completionTokens
    usage.totalTokens = usage.promptTokens + usage.completionTokens
    usage.estimatedCostUSD = Number(
      (((usage.promptTokens / 1000) * (MODEL_PRICING_PER_1K[this.model]?.prompt ?? 0.001)) +
        ((usage.completionTokens / 1000) * (MODEL_PRICING_PER_1K[this.model]?.completion ?? 0.003))).toFixed(6),
    )

    return {
      script,
      usage,
    }
  }
}

export function getTextProviderCatalog(): ProviderCatalogEntry[] {
  return TEXT_PROVIDER_CATALOG
}

export function createTextProvider(input: {
  providerId: string
  model: string
  credentials: ProviderCredentials
}): TextGenerationProvider {
  if (input.providerId === 'openai') {
    return new OpenAITextProvider(input.model, requireApiKey(input.credentials, 'openai'))
  }

  if (input.providerId === 'anthropic') {
    return new AnthropicTextProvider(input.model, requireApiKey(input.credentials, 'anthropic'))
  }

  throw new Error(`Unsupported text provider: ${input.providerId}`)
}
