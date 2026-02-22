import { useEffect, useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import type { ModelCatalog, ModelConfig, ProviderCatalogEntry, ProviderCredentials } from '@studio/shared-types'
import { fetchModelCatalog, generateVideo } from '../lib/api'
import {
  loadProviderCredentials,
  pickCredentialsForProviders,
  saveProviderCredentials,
  updateProviderCredential,
  validateRequiredCredentials,
} from '../lib/credentials'

const FALLBACK_CONFIG: ModelConfig = {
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

function getProvider(providers: ProviderCatalogEntry[], providerId: string): ProviderCatalogEntry | undefined {
  return providers.find((provider) => provider.id === providerId)
}

function selectedProviderIds(config: ModelConfig): string[] {
  const ids = [config.textProvider, config.ttsProvider]
  if (config.imageMode !== 'ai') ids.push(config.stockProvider)
  if (config.imageMode !== 'stock') ids.push(config.imageProvider)
  return Array.from(new Set(ids))
}

export function CreateVideoPage() {
  const navigate = useNavigate()
  const [catalog, setCatalog] = useState<ModelCatalog | null>(null)
  const [niche, setNiche] = useState('happy stories')
  const [segmentCount, setSegmentCount] = useState(5)
  const [modelConfig, setModelConfig] = useState<ModelConfig>(FALLBACK_CONFIG)
  const [credentials, setCredentials] = useState<ProviderCredentials>(() => loadProviderCredentials())
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    void (async () => {
      try {
        const loaded = await fetchModelCatalog()
        setCatalog(loaded)
        setModelConfig(loaded.defaults)
      } catch (err) {
        setError((err as Error).message)
      }
    })()
  }, [])

  function updateConfig<K extends keyof ModelConfig>(key: K, value: ModelConfig[K]): void {
    setModelConfig((previous) => ({ ...previous, [key]: value }))
  }

  function updateCredentials(providerId: string, key: string, value: string): void {
    setCredentials((previous) => {
      const next = updateProviderCredential(previous, providerId, key, value)
      saveProviderCredentials(next)
      return next
    })
  }

  const providersInUse = useMemo(() => selectedProviderIds(modelConfig), [modelConfig])

  const providerEntries = useMemo(() => {
    if (!catalog) return []
    const all = [...catalog.textProviders, ...catalog.stockProviders, ...catalog.imageProviders, ...catalog.ttsProviders]
    return providersInUse
      .map((providerId) => all.find((provider) => provider.id === providerId))
      .filter((provider): provider is ProviderCatalogEntry => Boolean(provider))
  }, [catalog, providersInUse])

  async function onGenerate(event: React.FormEvent): Promise<void> {
    event.preventDefault()
    setIsSubmitting(true)
    setError(null)

    try {
      const requiredErrors = validateRequiredCredentials(providerEntries, providersInUse, credentials)
      if (requiredErrors.length > 0) {
        throw new Error(requiredErrors[0])
      }

      const video = await generateVideo({
        niche,
        segmentCount,
        modelConfig,
        providerCredentials: pickCredentialsForProviders(credentials, providersInUse),
      })
      navigate(`/video/${video.id}/review`)
    } catch (err) {
      setError((err as Error).message)
    } finally {
      setIsSubmitting(false)
    }
  }

  const textProvider = getProvider(catalog?.textProviders ?? [], modelConfig.textProvider)
  const stockProvider = getProvider(catalog?.stockProviders ?? [], modelConfig.stockProvider)
  const imageProvider = getProvider(catalog?.imageProviders ?? [], modelConfig.imageProvider)
  const ttsProvider = getProvider(catalog?.ttsProviders ?? [], modelConfig.ttsProvider)

  return (
    <form className="space-y-5" onSubmit={(event) => void onGenerate(event)}>
      <section className="card p-5">
        <h1 className="text-2xl font-semibold text-slate-100">Create Video Draft</h1>
        <p className="mt-1 text-sm text-slate-300">Select API providers/models and enter credentials for each selected provider.</p>
      </section>

      <section className="card space-y-3 p-5">
        <h2 className="text-sm font-semibold uppercase tracking-wide text-slate-300">Niche Input</h2>
        <input className="input" value={niche} onChange={(event) => setNiche(event.target.value)} placeholder="happy stories" />
        <label className="block text-xs text-slate-400">
          Segments: {segmentCount}
          <input
            className="mt-2 w-full"
            type="range"
            min={4}
            max={6}
            value={segmentCount}
            onChange={(event) => setSegmentCount(Number(event.target.value))}
          />
        </label>
      </section>

      <section className="card grid gap-4 p-5 md:grid-cols-2">
        <div className="md:col-span-2">
          <h2 className="mb-3 text-sm font-semibold uppercase tracking-wide text-slate-300">Model Configuration</h2>
        </div>

        <div>
          <label className="block text-xs text-slate-400">Text provider</label>
          <select
            className="input mt-1"
            value={modelConfig.textProvider}
            onChange={(event) => {
              const provider = getProvider(catalog?.textProviders ?? [], event.target.value)
              if (!provider) return
              setModelConfig((previous) => ({
                ...previous,
                textProvider: provider.id,
                textModel: provider.models[0] ?? previous.textModel,
              }))
            }}
          >
            {(catalog?.textProviders ?? []).map((provider) => (
              <option key={provider.id} value={provider.id}>
                {provider.name}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label className="block text-xs text-slate-400">Text model</label>
          <select className="input mt-1" value={modelConfig.textModel} onChange={(event) => updateConfig('textModel', event.target.value)}>
            {(textProvider?.models ?? [modelConfig.textModel]).map((model) => (
              <option key={model} value={model}>
                {model}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label className="block text-xs text-slate-400">Image mode</label>
          <select className="input mt-1" value={modelConfig.imageMode} onChange={(event) => updateConfig('imageMode', event.target.value as ModelConfig['imageMode'])}>
            <option value="stock">Stock only</option>
            <option value="hybrid">Hybrid</option>
            <option value="ai">AI only</option>
          </select>
        </div>

        {modelConfig.imageMode !== 'ai' ? (
          <div>
            <label className="block text-xs text-slate-400">Stock provider</label>
            <select
              className="input mt-1"
              value={modelConfig.stockProvider}
              onChange={(event) => updateConfig('stockProvider', event.target.value)}
            >
              {(catalog?.stockProviders ?? []).map((provider) => (
                <option key={provider.id} value={provider.id}>
                  {provider.name}
                </option>
              ))}
            </select>
          </div>
        ) : null}

        {modelConfig.imageMode !== 'stock' ? (
          <>
            <div>
              <label className="block text-xs text-slate-400">Image provider</label>
              <select
                className="input mt-1"
                value={modelConfig.imageProvider}
                onChange={(event) => {
                  const provider = getProvider(catalog?.imageProviders ?? [], event.target.value)
                  if (!provider) return
                  setModelConfig((previous) => ({
                    ...previous,
                    imageProvider: provider.id,
                    imageModel: provider.models[0] ?? previous.imageModel,
                  }))
                }}
              >
                {(catalog?.imageProviders ?? []).map((provider) => (
                  <option key={provider.id} value={provider.id}>
                    {provider.name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs text-slate-400">Image model</label>
              <select className="input mt-1" value={modelConfig.imageModel} onChange={(event) => updateConfig('imageModel', event.target.value)}>
                {(imageProvider?.models ?? [modelConfig.imageModel]).map((model) => (
                  <option key={model} value={model}>
                    {model}
                  </option>
                ))}
              </select>
            </div>
          </>
        ) : null}

        <div>
          <label className="block text-xs text-slate-400">TTS provider</label>
          <select
            className="input mt-1"
            value={modelConfig.ttsProvider}
            onChange={(event) => {
              const provider = getProvider(catalog?.ttsProviders ?? [], event.target.value)
              if (!provider) return
              setModelConfig((previous) => ({
                ...previous,
                ttsProvider: provider.id,
                ttsModel: provider.models[0] ?? previous.ttsModel,
              }))
            }}
          >
            {(catalog?.ttsProviders ?? []).map((provider) => (
              <option key={provider.id} value={provider.id}>
                {provider.name}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label className="block text-xs text-slate-400">TTS model</label>
          <select className="input mt-1" value={modelConfig.ttsModel} onChange={(event) => updateConfig('ttsModel', event.target.value)}>
            {(ttsProvider?.models ?? [modelConfig.ttsModel]).map((model) => (
              <option key={model} value={model}>
                {model}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label className="block text-xs text-slate-400">Temperature: {modelConfig.temperature}</label>
          <input
            className="mt-2 w-full"
            type="range"
            min={0}
            max={1.5}
            step={0.05}
            value={modelConfig.temperature}
            onChange={(event) => updateConfig('temperature', Number(event.target.value))}
          />
        </div>

        <div>
          <label className="block text-xs text-slate-400">Max tokens: {modelConfig.maxTokens}</label>
          <input
            className="mt-2 w-full"
            type="range"
            min={300}
            max={4000}
            step={50}
            value={modelConfig.maxTokens}
            onChange={(event) => updateConfig('maxTokens', Number(event.target.value))}
          />
        </div>

        <label className="mt-2 flex items-center gap-2 text-sm text-slate-200 md:col-span-2">
          <input type="checkbox" checked={modelConfig.subtitles} onChange={(event) => updateConfig('subtitles', event.target.checked)} />
          Burn subtitles during render
        </label>
      </section>

      <section className="card space-y-4 p-5">
        <h2 className="text-sm font-semibold uppercase tracking-wide text-slate-300">Provider Credentials</h2>
        {providerEntries.map((provider) => (
          <div key={provider.id} className="rounded-xl border border-border/70 bg-ink/40 p-4">
            <p className="text-sm font-semibold text-slate-100">{provider.name}</p>
            <div className="mt-3 grid gap-3 md:grid-cols-2">
              {provider.authFields.map((field) => (
                <label key={`${provider.id}-${field.key}`} className="text-xs text-slate-400">
                  {field.label}
                  <input
                    className="input mt-1"
                    type={field.secret ? 'password' : 'text'}
                    value={credentials[provider.id]?.[field.key] ?? ''}
                    placeholder={field.placeholder}
                    onChange={(event) => updateCredentials(provider.id, field.key, event.target.value)}
                  />
                </label>
              ))}
            </div>
          </div>
        ))}
        <p className="text-xs text-slate-400">Credentials are stored in session storage and sent only to your local backend.</p>
      </section>

      {error ? <div className="rounded-xl border border-rose-500/50 bg-rose-500/10 p-3 text-sm text-rose-200">{error}</div> : null}

      <div className="flex justify-end">
        <button type="submit" className="btn-primary" disabled={isSubmitting}>
          {isSubmitting ? 'Generating...' : 'Generate Draft'}
        </button>
      </div>
    </form>
  )
}
