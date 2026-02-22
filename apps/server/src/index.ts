import cors from 'cors'
import express from 'express'
import { StudioDatabase } from './lib/database.js'
import { ensureStoragePaths, GENERATED_ROOT } from './lib/paths.js'
import { VideoPipeline } from './services/video-pipeline.js'

const app = express()
const port = Number(process.env.PORT ?? 8787)

ensureStoragePaths()

const database = new StudioDatabase()
const pipeline = new VideoPipeline(database)

app.use(cors())
app.use(express.json({ limit: '1mb' }))
app.use('/media', express.static(GENERATED_ROOT))

app.get('/health', (_req, res) => {
  res.json({ ok: true })
})

app.get('/models', (_req, res) => {
  res.json(pipeline.getModelCatalog())
})

app.get('/videos', (_req, res) => {
  try {
    res.json({ videos: pipeline.listVideos() })
  } catch (error) {
    res.status(500).json({ error: (error as Error).message })
  }
})

app.get('/video/:id', (req, res) => {
  try {
    res.json({ video: pipeline.getVideo(req.params.id) })
  } catch (error) {
    res.status(404).json({ error: (error as Error).message })
  }
})

app.post('/generate', async (req, res) => {
  try {
    const video = await pipeline.generateDraft(req.body ?? {})
    res.status(201).json({ video })
  } catch (error) {
    res.status(400).json({ error: (error as Error).message })
  }
})

app.post('/video/:id/regenerate-image/:segmentIndex', async (req, res) => {
  try {
    const segmentIndex = Number.parseInt(req.params.segmentIndex, 10)
    if (Number.isNaN(segmentIndex)) {
      res.status(400).json({ error: 'segmentIndex must be a number' })
      return
    }

    const video = await pipeline.regenerateImage(req.params.id, segmentIndex, req.body?.providerCredentials)
    res.json({ video })
  } catch (error) {
    res.status(400).json({ error: (error as Error).message })
  }
})

app.post('/video/:id/render', async (req, res) => {
  try {
    const result = await pipeline.renderVideo(req.params.id)
    res.json(result)
  } catch (error) {
    res.status(400).json({ error: (error as Error).message })
  }
})

app.post('/video/:id/approve', (req, res) => {
  try {
    const video = pipeline.approveVideo(req.params.id)
    res.json({ video })
  } catch (error) {
    res.status(400).json({ error: (error as Error).message })
  }
})

app.post('/video/:id/upload', (req, res) => {
  try {
    const video = pipeline.uploadVideo(req.params.id)
    res.json({ video })
  } catch (error) {
    res.status(400).json({ error: (error as Error).message })
  }
})

app.delete('/video/:id', (req, res) => {
  try {
    pipeline.deleteVideo(req.params.id)
    res.status(204).send()
  } catch (error) {
    res.status(400).json({ error: (error as Error).message })
  }
})

app.listen(port, () => {
  process.stdout.write(`Server running at http://localhost:${port}\n`)
})
