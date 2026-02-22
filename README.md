# Modular AI Shorts Studio (MVP)

Local-first AI Shorts studio built as an npm workspaces monorepo.

## Architecture

```
/apps
  /server   Node + Express + TypeScript + SQLite
  /client   React + TypeScript + Vite + Tailwind
/packages
  /shared-types
  /ai-core
  /image-engine
  /tts-engine
  /video-engine
```

## Core Features Implemented

- Structured JSON script generation (hook + 4-6 segments + metadata)
- API-provider-only model selection (no local model options)
- Multi-image segment pipeline with stock/AI/hybrid mode
- Token + cost tracking for script/image/voiceover/render/upload tasks
- SQLite persistence for `videos` and `video_usage`
- Regenerate image per segment without regenerating script/audio
- Voiceover generation with duration and segment timing
- Render pipeline with subtitles (ffmpeg if available, manifest fallback if not)
- Manual workflow: `draft -> rendered -> approved -> uploaded`
- Dark-themed dashboard/create/review/final preview UI
- Model hot-swapping per video config
- Provider credential inputs per selected API provider

## Quick Start

1. Install dependencies:

```bash
npm install
```

2. Run server and client:

```bash
npm run dev
```

3. Open client:

- [http://localhost:5173](http://localhost:5173)

4. API base defaults to:

- [http://localhost:8787](http://localhost:8787)

## API Endpoints

- `POST /generate`
- `POST /video/:id/regenerate-image/:segmentIndex`
- `POST /video/:id/render`
- `POST /video/:id/approve`
- `POST /video/:id/upload`
- `GET /videos`
- `GET /video/:id`
- `DELETE /video/:id`

## Notes

- SQLite file path: `apps/server/storage/studio.sqlite`
- Generated media path: `apps/server/storage/generated`
- If `ffmpeg` is missing, render produces a JSON artifact instead of MP4 and the UI shows fallback messaging.
- Provider credentials are entered in the UI and stored in browser session storage, then sent to the local server when generating or regenerating images.
- Current provider catalog includes OpenAI/Anthropic for text, Pexels/Pixabay for stock, OpenAI Images for AI images, and OpenAI TTS/ElevenLabs for voiceover.
