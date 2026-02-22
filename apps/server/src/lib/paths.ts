import { mkdirSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'

const thisFile = fileURLToPath(import.meta.url)
const thisDir = dirname(thisFile)

export const SERVER_ROOT = join(thisDir, '..', '..')
export const STORAGE_ROOT = join(SERVER_ROOT, 'storage')
export const GENERATED_ROOT = join(STORAGE_ROOT, 'generated')

export const DB_PATH = join(STORAGE_ROOT, 'studio.sqlite')

export const IMAGES_DIR = join(GENERATED_ROOT, 'images')
export const AUDIO_DIR = join(GENERATED_ROOT, 'audio')
export const VIDEO_DIR = join(GENERATED_ROOT, 'video')

export const MEDIA_BASE = '/media'
export const MEDIA_IMAGE_BASE = `${MEDIA_BASE}/images`
export const MEDIA_AUDIO_BASE = `${MEDIA_BASE}/audio`
export const MEDIA_VIDEO_BASE = `${MEDIA_BASE}/video`

export function ensureStoragePaths(): void {
  ;[STORAGE_ROOT, GENERATED_ROOT, IMAGES_DIR, AUDIO_DIR, VIDEO_DIR].forEach((dir) => {
    mkdirSync(dir, { recursive: true })
  })
}
