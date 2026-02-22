import type { ProviderCatalogEntry, ProviderCredentials } from '@studio/shared-types'

const STORAGE_KEY = 'modular-ai-shorts-provider-credentials-v1'

export function loadProviderCredentials(): ProviderCredentials {
  try {
    const raw = window.sessionStorage.getItem(STORAGE_KEY)
    if (!raw) return {}
    const parsed = JSON.parse(raw) as ProviderCredentials
    return parsed ?? {}
  } catch {
    return {}
  }
}

export function saveProviderCredentials(credentials: ProviderCredentials): void {
  window.sessionStorage.setItem(STORAGE_KEY, JSON.stringify(credentials))
}

export function updateProviderCredential(
  credentials: ProviderCredentials,
  providerId: string,
  key: string,
  value: string,
): ProviderCredentials {
  return {
    ...credentials,
    [providerId]: {
      ...(credentials[providerId] ?? {}),
      [key]: value,
    },
  }
}

export function pickCredentialsForProviders(
  credentials: ProviderCredentials,
  providerIds: string[],
): ProviderCredentials {
  const picked: ProviderCredentials = {}
  providerIds.forEach((providerId) => {
    if (credentials[providerId]) {
      picked[providerId] = credentials[providerId]
    }
  })
  return picked
}

export function validateRequiredCredentials(
  providers: ProviderCatalogEntry[],
  providerIds: string[],
  credentials: ProviderCredentials,
): string[] {
  const errors: string[] = []
  providerIds.forEach((providerId) => {
    const provider = providers.find((entry) => entry.id === providerId)
    if (!provider) return

    provider.authFields
      .filter((field) => field.required)
      .forEach((field) => {
        const value = credentials[providerId]?.[field.key]?.trim()
        if (!value) {
          errors.push(`${provider.name}: ${field.label} is required`)
        }
      })
  })
  return errors
}
