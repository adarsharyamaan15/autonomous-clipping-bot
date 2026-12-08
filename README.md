 <div align="center">

<img src="./banner.png" width="100%" alt="Clipping Studio"/>

# Clipping Studio

AI-powered video processing and short-form content automation.

![AI](https://img.shields.io/badge/Artificial_Intelligence-267D8D?style=for-the-badge)
![Video](https://img.shields.io/badge/Video_Automation-65B8AD?style=for-the-badge)
![Open Source](https://img.shields.io/badge/Open_Source-181717?style=for-the-badge&logo=github)

</div>

--- 

# Clipping Studio

Created by Adarsh Aryamaan.

A local macOS workspace for turning long videos into captioned clips and producing narrated videos from a topic. Built with Electron, Next.js, FFmpeg and whisper.cpp, with optional Claude Code or local Ollama planning.

Repository: `autonomous-clipping-bot`. This is a working local development application, not a hosted service or an automatic social-media publisher.

## What it does

- **Clip existing footage:** upload a video, transcribe locally, select or propose moments, adjust timestamps, preview and export captioned 1080 × 1920 MP4s. Clips are limited to 180 seconds.
- **Create original videos:** generate structured scene plans, review scripts, combine local images/footage with narration, and export portrait or landscape videos. Claude Code and Ollama are alternative planning providers.
- **Run batches:** process videos sequentially, pause/resume/cancel work, retry failures and preserve project state across restarts. Provider quota retries use an estimate, not an exact account reset clock.
- **Add motion:** fixed typography, photo compositions, diagrams, illustrated 3D scenes, camera moves, transitions and bundled procedural sound effects. Enhanced rendering uses installed Chrome; classic FFmpeg rendering is the fallback.
- **Inspect local media:** optional local `gemma3:4b` vision describes sampled frames for planning; technical shot analysis uses FFmpeg. The vision model is not bundled.
- **Review and edit:** inspect previews, technical quality reports and contact sheets; download editable original-video bundles containing scene plans, timing, assets and the renderer.
- **Keep projects separate:** project libraries, preferences, opt-in editing memory and feedback are stored locally as JSON and media files.
- **Connect optional services:** authorized YouTube imports/channel discovery, browser research, Wikimedia/NASA media discovery, private Telegram controls and a consent-gated MCP adapter.

The application does not generate photorealistic video, guarantee factual accuracy or engagement, or post exports to social platforms. Review source rights, facts, captions, narration and crop before sharing an export.

## Run on macOS

### Prerequisites

- Node.js **22.12 or newer** and npm (the `.nvmrc` selects Node 22).
- Homebrew for the media-tool setup below.
- Google Chrome for enhanced motion and optional browser research.
- An AI provider only if you want automatic planning: a supported Claude Code login, or Ollama with a downloaded local model.

```sh
cd autonomous-clipping-bot
npm ci
./"Setup Local Tools.command"
npm run build
npm run desktop
```

The setup script installs FFmpeg, whisper.cpp, yt-dlp and Python, then installs Kokoro and downloads checksum-verified narration/Whisper models into `~/Library/Application Support/Studio/Tools`. It optionally installs Ollama and downloads `qwen3:4b`. These downloads can be large. No model weights or installed tools are included in this repository.

For a smaller manual setup, install FFmpeg and whisper.cpp, then obtain a compatible whisper.cpp model and set `WHISPER_MODEL` to its absolute path before launching. macOS speech is the default narration option; Kokoro is optional. Install `yt-dlp` only if you need YouTube imports. The desktop launcher also detects `models/ggml-base.en.bin` locally; that directory is ignored by Git.

After the first build, `Start Studio.command` also launches the app. Rebuild after changing frontend code. Use **Connections** to configure optional services; see [connection setup](DESKTOP_SETUP.md).

### First workflow

1. Start Studio and create a project.
2. Upload footage you have permission to use.
3. Transcribe it locally, choose a clip interval, render and inspect the export.
4. For AI-assisted clipping, choose a provider and grant transcript-sharing consent when using Claude.
5. For original videos, enter a topic under Create, choose provider/voice/format, and review the script and resulting media.

### Development and tests

```sh
npm run build
npm test
```

The complete test suite needs macOS speech, FFmpeg with libass and installed Chrome. Integration tests start local servers and render synthetic footage. Set `WHISPER_MODEL` and optionally `WHISPER_BIN` to exercise actual speech recognition in the batch test. Without a model, that test uses approximate caption timing; the upload/MCP test deliberately uses a fake Whisper response.

Explicit browser development mode is available on loopback:

```sh
STUDIO_ALLOW_BROWSER_DEV=1 npm run dev
```

Open `http://127.0.0.1:3210`. This opt-in mode omits the desktop session credential and secure Electron settings bridge; use the desktop app for normal operation. Do not expose the server through a tunnel or public interface.

## Architecture

```text
Electron shell + encrypted connection settings
              │ per-launch session credential
              ▼
Next.js / React UI → Express loopback API → JSON project state
                           │
                     sequential job queue
                           │
        ┌──────────────────┼────────────────────┐
  Claude / Ollama     whisper.cpp + FFmpeg   local narration
  structured plans    captions / MP4         macOS / Kokoro
                           │
                 Chrome motion renderer
                 fixed local JS, offline
```

- `app/`: creation, editor, script review, connections and projects UI.
- `server.mjs`: authenticated local API, uploads, job execution and export serving.
- `lib/`: planning, transcription helpers, rendering, research and integrations.
- `desktop/`: Electron lifecycle, isolated renderer bridge and encrypted settings.
- `scripts/`: MCP server, editable-project renderer and optional packaging/build tools.
- `tests/`: unit, adapter, security-boundary and real media-render tests.
- `vendor/`: licensed motion modules, sound provenance and bundled effects.

Storage is local JSON, not SQLite. Transcription uses whisper.cpp, not Faster Whisper. Claude integration uses the CLI and structured output, not GUI control of Claude Desktop.

## Data and privacy

Development projects, source media, transcripts, credentials and exports live under `.data/` by default. Packaged builds use `~/Library/Application Support/Studio/Data`. Project media is not encrypted by the app; saved connection credentials use Electron `safeStorage`.

Claude can receive authorized transcripts, topic prompts, instructions and research text. Optional research and discovery contact external services. Local Ollama planning does not make enabled web research offline. See [security boundaries](SECURITY_REVIEW.md).

Git excludes local projects, models, downloads, environment files, credentials, media exports, caches and dependencies. The three licensed WAV effects under `vendor/sounds/` are intentional runtime assets.

## Configuration

Settings are normally entered in Connections. Advanced launch overrides include:

| Variable | Purpose |
| --- | --- |
| `WHISPER_MODEL`, `WHISPER_BIN` | Model path and whisper.cpp executable |
| `YTDLP_BIN` | Downloader override; otherwise local tool folder or `yt-dlp` on PATH |
| `CLAUDE_BIN` | Claude CLI executable override |
| `OLLAMA_MODEL` | Downloaded model name; default `qwen3:4b` |
| `STUDIO_TOOLS_DIR` | Local tools/model directory |
| `KOKORO_PYTHON`, `KOKORO_MODELS` | Optional narration environment and model paths |
| `STUDIO_DATA_DIR`, `PORT` | Standalone backend/MCP data directory and port; desktop chooses its own |

Environment variables must be exported by the shell; the app does not load `.env` files automatically. Never commit tokens or connection files.

## Verification and limitations

See [VERIFICATION.md](VERIFICATION.md) for the current test results and connected services that still need live validation. Automated tests use simulated AI providers; passing them does not prove account authentication, provider output quality or current third-party availability.

macOS is the supported workflow. The app is not a signed/notarized release. The optional packaging script is not a cross-platform installer. Keep the app open while processing. Motion fallbacks and approximate captions are reported and need review.

Third-party notices and upstream licenses are preserved in [THIRD_PARTY_NOTICES.txt](THIRD_PARTY_NOTICES.txt) and `vendor/`. Original application code is licensed under the [MIT License](LICENSE); bundled third-party components retain their own licenses.
