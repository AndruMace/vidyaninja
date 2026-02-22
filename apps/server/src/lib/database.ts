import { randomUUID } from 'node:crypto'
import { DatabaseSync } from 'node:sqlite'
import type { ModelConfig, StructuredScript, TaskType, VideoDetail, VideoRecord, VideoUsageRow, VideoStatus } from '@studio/shared-types'
import { DB_PATH, ensureStoragePaths } from './paths.js'

interface VideoRow {
  id: string
  niche: string
  structuredScript: string
  audioPath: string | null
  segments: string
  videoPath: string | null
  status: VideoStatus
  modelConfig: string
  totalCostUSD: number
  createdAt: string
}

interface UsageRow {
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

export interface NewUsageRow {
  videoId: string
  provider: string
  taskType: TaskType
  promptTokens: number
  completionTokens: number
  totalTokens: number
  costUSD: number
}

function parseJson<T>(value: string): T {
  return JSON.parse(value) as T
}

function serializeJson(value: unknown): string {
  return JSON.stringify(value)
}

function mapVideo(row: VideoRow): VideoRecord {
  return {
    id: row.id,
    niche: row.niche,
    structuredScript: parseJson<StructuredScript>(row.structuredScript),
    audioPath: row.audioPath,
    segments: parseJson<VideoRecord['segments']>(row.segments),
    videoPath: row.videoPath,
    status: row.status,
    modelConfig: parseJson<ModelConfig>(row.modelConfig),
    totalCostUSD: Number(row.totalCostUSD.toFixed(6)),
    createdAt: row.createdAt,
  }
}

function mapUsage(row: UsageRow): VideoUsageRow {
  return {
    ...row,
    costUSD: Number(row.costUSD.toFixed(6)),
  }
}

export class StudioDatabase {
  private db: DatabaseSync

  constructor() {
    ensureStoragePaths()
    this.db = new DatabaseSync(DB_PATH)
    this.db.exec('PRAGMA journal_mode = WAL;')
    this.db.exec('PRAGMA foreign_keys = ON;')
    this.createSchema()
  }

  private createSchema(): void {
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS videos (
        id TEXT PRIMARY KEY,
        niche TEXT NOT NULL,
        structuredScript TEXT NOT NULL,
        audioPath TEXT,
        segments TEXT NOT NULL,
        videoPath TEXT,
        status TEXT NOT NULL,
        modelConfig TEXT NOT NULL,
        totalCostUSD REAL NOT NULL DEFAULT 0,
        createdAt TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS video_usage (
        id TEXT PRIMARY KEY,
        videoId TEXT NOT NULL,
        provider TEXT NOT NULL,
        taskType TEXT NOT NULL,
        promptTokens INTEGER NOT NULL,
        completionTokens INTEGER NOT NULL,
        totalTokens INTEGER NOT NULL,
        costUSD REAL NOT NULL,
        createdAt TEXT NOT NULL,
        FOREIGN KEY(videoId) REFERENCES videos(id) ON DELETE CASCADE
      );

      CREATE INDEX IF NOT EXISTS idx_video_usage_video_id ON video_usage(videoId);
      CREATE INDEX IF NOT EXISTS idx_videos_created_at ON videos(createdAt DESC);
    `)
  }

  insertVideo(video: VideoRecord): void {
    const statement = this.db.prepare(`
      INSERT INTO videos (
        id,
        niche,
        structuredScript,
        audioPath,
        segments,
        videoPath,
        status,
        modelConfig,
        totalCostUSD,
        createdAt
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `)

    statement.run(
      video.id,
      video.niche,
      serializeJson(video.structuredScript),
      video.audioPath,
      serializeJson(video.segments),
      video.videoPath,
      video.status,
      serializeJson(video.modelConfig),
      video.totalCostUSD,
      video.createdAt,
    )
  }

  updateVideo(
    id: string,
    patch: Partial<Pick<VideoRecord, 'structuredScript' | 'audioPath' | 'segments' | 'videoPath' | 'status' | 'modelConfig' | 'totalCostUSD'>>,
  ): void {
    const sets: string[] = []
    const values: Array<string | number | null> = []

    if (patch.structuredScript !== undefined) {
      sets.push('structuredScript = ?')
      values.push(serializeJson(patch.structuredScript))
    }
    if (patch.audioPath !== undefined) {
      sets.push('audioPath = ?')
      values.push(patch.audioPath)
    }
    if (patch.segments !== undefined) {
      sets.push('segments = ?')
      values.push(serializeJson(patch.segments))
    }
    if (patch.videoPath !== undefined) {
      sets.push('videoPath = ?')
      values.push(patch.videoPath)
    }
    if (patch.status !== undefined) {
      sets.push('status = ?')
      values.push(patch.status)
    }
    if (patch.modelConfig !== undefined) {
      sets.push('modelConfig = ?')
      values.push(serializeJson(patch.modelConfig))
    }
    if (patch.totalCostUSD !== undefined) {
      sets.push('totalCostUSD = ?')
      values.push(patch.totalCostUSD)
    }

    if (sets.length === 0) return

    values.push(id)
    this.db.prepare(`UPDATE videos SET ${sets.join(', ')} WHERE id = ?`).run(...values)
  }

  getVideo(id: string): VideoRecord | null {
    const row = this.db.prepare('SELECT * FROM videos WHERE id = ?').get(id) as VideoRow | undefined
    if (!row) return null
    return mapVideo(row)
  }

  listVideos(): VideoRecord[] {
    const rows = this.db.prepare('SELECT * FROM videos ORDER BY createdAt DESC').all() as unknown as VideoRow[]
    return rows.map(mapVideo)
  }

  deleteVideo(id: string): void {
    this.db.prepare('DELETE FROM videos WHERE id = ?').run(id)
  }

  insertUsage(row: NewUsageRow): VideoUsageRow {
    const usage: VideoUsageRow = {
      id: randomUUID(),
      videoId: row.videoId,
      provider: row.provider,
      taskType: row.taskType,
      promptTokens: row.promptTokens,
      completionTokens: row.completionTokens,
      totalTokens: row.totalTokens,
      costUSD: Number(row.costUSD.toFixed(6)),
      createdAt: new Date().toISOString(),
    }

    this.db
      .prepare(
        `INSERT INTO video_usage (
          id,
          videoId,
          provider,
          taskType,
          promptTokens,
          completionTokens,
          totalTokens,
          costUSD,
          createdAt
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        usage.id,
        usage.videoId,
        usage.provider,
        usage.taskType,
        usage.promptTokens,
        usage.completionTokens,
        usage.totalTokens,
        usage.costUSD,
        usage.createdAt,
      )

    return usage
  }

  listVideoUsage(videoId: string): VideoUsageRow[] {
    const rows = this.db
      .prepare('SELECT * FROM video_usage WHERE videoId = ? ORDER BY createdAt ASC')
      .all(videoId) as unknown as UsageRow[]
    return rows.map(mapUsage)
  }

  recalculateVideoCost(videoId: string): number {
    const row = this.db
      .prepare('SELECT COALESCE(SUM(costUSD), 0) AS totalCostUSD FROM video_usage WHERE videoId = ?')
      .get(videoId) as { totalCostUSD: number }
    const total = Number((row.totalCostUSD ?? 0).toFixed(6))
    this.updateVideo(videoId, { totalCostUSD: total })
    return total
  }

  getVideoDetail(videoId: string): VideoDetail | null {
    const video = this.getVideo(videoId)
    if (!video) return null
    return {
      ...video,
      usage: this.listVideoUsage(videoId),
    }
  }
}
