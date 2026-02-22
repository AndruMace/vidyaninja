import type {
  GenerateVideoRequest,
  ModelCatalog,
  ProviderCredentials,
  VideoDetail,
  VideoRecord,
} from '@studio/shared-types'

const API_BASE = import.meta.env.VITE_API_URL ?? 'http://localhost:8787'

interface JsonError {
  error?: string
}

async function apiRequest<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(`${API_BASE}${path}`, {
    headers: {
      'Content-Type': 'application/json',
      ...(init?.headers ?? {}),
    },
    ...init,
  })

  if (!response.ok) {
    let message = `Request failed with status ${response.status}`
    try {
      const body = (await response.json()) as JsonError
      if (body.error) message = body.error
    } catch {
      message = response.statusText || message
    }
    throw new Error(message)
  }

  if (response.status === 204) {
    return undefined as T
  }

  return (await response.json()) as T
}

export function resolveMediaUrl(path: string | null): string | null {
  if (!path) return null
  if (path.startsWith('http') || path.startsWith('data:')) return path
  return `${API_BASE}${path}`
}

export async function fetchModelCatalog(): Promise<ModelCatalog> {
  return apiRequest<ModelCatalog>('/models')
}

export async function fetchVideos(): Promise<VideoRecord[]> {
  const response = await apiRequest<{ videos: VideoRecord[] }>('/videos')
  return response.videos
}

export async function fetchVideo(id: string): Promise<VideoDetail> {
  const response = await apiRequest<{ video: VideoDetail }>(`/video/${id}`)
  return response.video
}

export async function generateVideo(payload: GenerateVideoRequest): Promise<VideoDetail> {
  const response = await apiRequest<{ video: VideoDetail }>('/generate', {
    method: 'POST',
    body: JSON.stringify(payload),
  })
  return response.video
}

export async function regenerateSegmentImage(
  id: string,
  segmentIndex: number,
  providerCredentials?: ProviderCredentials,
): Promise<VideoDetail> {
  const response = await apiRequest<{ video: VideoDetail }>(`/video/${id}/regenerate-image/${segmentIndex}`, {
    method: 'POST',
    body: JSON.stringify({ providerCredentials }),
  })
  return response.video
}

export async function renderVideo(id: string): Promise<{ video: VideoDetail; warnings: string[]; subtitlesPath: string | null }> {
  return apiRequest<{ video: VideoDetail; warnings: string[]; subtitlesPath: string | null }>(`/video/${id}/render`, {
    method: 'POST',
  })
}

export async function approveVideo(id: string): Promise<VideoDetail> {
  const response = await apiRequest<{ video: VideoDetail }>(`/video/${id}/approve`, {
    method: 'POST',
  })
  return response.video
}

export async function uploadVideo(id: string): Promise<VideoDetail> {
  const response = await apiRequest<{ video: VideoDetail }>(`/video/${id}/upload`, {
    method: 'POST',
  })
  return response.video
}

export async function removeVideo(id: string): Promise<void> {
  await apiRequest<void>(`/video/${id}`, {
    method: 'DELETE',
  })
}
