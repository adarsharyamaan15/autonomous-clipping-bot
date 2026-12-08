
<div align="center">

<img src="./banner.png" width="100%" alt="Clipping Studio"/>

# CLIPPING STUDIO

**An open-source, AI-powered video production workspace.**

Turn long-form footage into short-form content.  
Create narrated videos from a single topic.  
Run intelligent video production workflows on your own machine.

<br/>

![Electron](https://img.shields.io/badge/Electron-267D8D?style=for-the-badge&logo=electron&logoColor=white)
![Next.js](https://img.shields.io/badge/Next.js-181717?style=for-the-badge&logo=nextdotjs&logoColor=white)
![React](https://img.shields.io/badge/React-267D8D?style=for-the-badge&logo=react&logoColor=white)
![Node.js](https://img.shields.io/badge/Node.js-477A69?style=for-the-badge&logo=nodedotjs&logoColor=white)

![FFmpeg](https://img.shields.io/badge/FFmpeg-477A69?style=for-the-badge&logo=ffmpeg&logoColor=white)
![Claude](https://img.shields.io/badge/Claude_Code-C78B65?style=for-the-badge&logo=anthropic&logoColor=white)
![Ollama](https://img.shields.io/badge/Ollama-181717?style=for-the-badge&logo=ollama&logoColor=white)
![Python](https://img.shields.io/badge/Python-267D8D?style=for-the-badge&logo=python&logoColor=white)

<br/>

![Platform](https://img.shields.io/badge/Platform-macOS-181717?style=flat-square&logo=apple)
![License](https://img.shields.io/badge/License-MIT-65B8AD?style=flat-square)
![Architecture](https://img.shields.io/badge/Architecture-Local_First-267D8D?style=flat-square)
![MCP](https://img.shields.io/badge/Integration-MCP-8979B5?style=flat-square)
![Status](https://img.shields.io/badge/Status-Active_Development-C78B65?style=flat-square)

<br/>

[Overview](#overview) ·
[Capabilities](#capabilities) ·
[Architecture](#system-architecture) ·
[Installation](#getting-started) ·
[Documentation](#documentation)

</div>

---

## Overview

Clipping Studio is a local-first video production application that combines large language models, speech recognition, programmatic rendering, media analysis and automated editing into a unified desktop workspace.

Instead of relying on a collection of disconnected cloud services, Studio brings the video production pipeline together inside a single application.

It supports two primary workflows:

<table>
<tr>
<td width="50%" valign="top">

### 01 / CLIP

**Long-form to short-form**

Import existing footage, transcribe speech, identify interesting moments, adjust timestamps and export captioned vertical videos.

Designed for podcasts, interviews, educational content and other long-form recordings.

</td>
<td width="50%" valign="top">

### 02 / CREATE

**Topic to original video**

Transform a topic into a structured scene plan, narrated script, visual compositions, motion graphics and a rendered video.

Review and modify the production before exporting.

</td>
</tr>
</table>

> Studio is a working local development application for macOS. It is not a hosted SaaS platform or an automatic social-media publisher.

---

## Capabilities

| Module | Functionality |
| :--- | :--- |
| **Intelligent Clipping** | AI-assisted moment selection, timestamp editing and vertical video generation |
| **Speech Recognition** | Local transcription using whisper.cpp |
| **Automatic Captions** | Synchronized captions with captioned MP4 exports |
| **Original Video Creation** | Topic-driven scripts, structured scene plans and narrated videos |
| **AI Planning** | Interchangeable Claude Code and local Ollama providers |
| **Motion Graphics** | Typography, diagrams, photo compositions, illustrated 3D scenes and camera movement |
| **Media Intelligence** | Optional local vision analysis and FFmpeg-based technical shot analysis |
| **Voice Narration** | Native macOS speech and optional Kokoro narration |
| **Batch Processing** | Sequential job queues with pause, resume, cancel and retry controls |
| **Research & Discovery** | Optional browser research, Wikimedia and NASA media discovery |
| **YouTube Integration** | Authorized video imports and channel discovery |
| **Agent Integration** | Consent-gated Model Context Protocol adapter |
| **Remote Controls** | Optional private Telegram controls |
| **Project Persistence** | Local project libraries, preferences and opt-in editing memory |
| **Quality Review** | Video previews, contact sheets and technical quality reports |
| **Editable Exports** | Export original-video project bundles with assets, scene plans and rendering tools |

---

## Production Workflows

### A / Intelligent video clipping

```mermaid
flowchart LR
    A[Source Video] --> B[Local Transcription]
    B --> C[Moment Selection]
    C --> D[Timestamp Review]
    D --> E[Caption Generation]
    E --> F[FFmpeg Rendering]
    F --> G[Preview and Export]

    P[Claude / Ollama] -. Optional AI Planning .-> C

    style A fill:#267D8D,color:#fff,stroke:#267D8D
    style P fill:#8979B5,color:#fff,stroke:#8979B5
    style G fill:#477A69,color:#fff,stroke:#477A69
```

- Import locally stored footage or use authorized YouTube imports.
- Generate transcripts through local speech recognition.
- Select moments manually or use AI-assisted suggestions.
- Adjust clip boundaries and review captions.
- Export vertical 1080 × 1920 MP4 videos.
- Supports clips up to 180 seconds.

### B / Original video generation

```mermaid
flowchart TD
    A[Topic or Creative Brief] --> B[AI Planning]
    B --> C[Structured Scene Plan]
    C --> D[Script Review]

    D --> E[Visual Assets]
    D --> F[Voice Narration]
    D --> G[Motion Design]

    E --> H[Video Composition]
    F --> H
    G --> H

    H --> I[Rendering]
    I --> J[Quality Review]
    J --> K[Final Video]

    style A fill:#267D8D,color:#fff,stroke:#267D8D
    style B fill:#8979B5,color:#fff,stroke:#8979B5
    style K fill:#477A69,color:#fff,stroke:#477A69
```

- Generate structured scripts and scene plans.
- Review creative decisions before production.
- Combine local footage, images and optional discovered media.
- Produce narration using macOS speech or Kokoro.
- Render typography, diagrams, transitions and motion compositions.
- Export portrait or landscape videos.
- Download editable project bundles for further customization.

---

## AI Provider Architecture

Studio separates language-model planning from media execution.

Language models produce structured plans, while dedicated local media tools handle transcription, composition and rendering.

<table>
<tr>
<td width="50%" valign="top">

### Claude Code

Cloud-assisted planning through the Claude CLI.

- Structured output generation
- Script and scene planning
- AI-assisted clip selection
- Consent-based transcript sharing
- Requires a supported Claude login

</td>
<td width="50%" valign="top">

### Ollama

Local language-model planning.

- Local inference
- Configurable model selection
- Default model: `qwen3:4b`
- Optional `gemma3:4b` vision analysis
- No cloud AI provider required for local planning

</td>
</tr>
</table>

AI planning is optional for manual clipping workflows.

Local Ollama inference does not make optional web research or external integrations offline.

---

## System Architecture

```mermaid
flowchart TD
    A[Electron Desktop Shell] --> B[Next.js / React Interface]
    B --> C[Authenticated Express API]
    C --> D[Sequential Job Queue]
    C --> E[Local JSON Project State]

    D --> F[AI Planning Layer]
    D --> G[Media Processing Layer]
    D --> H[Narration Layer]
    D --> I[Motion Rendering Layer]

    F --> F1[Claude Code]
    F --> F2[Ollama]

    G --> G1[whisper.cpp]
    G --> G2[FFmpeg]

    H --> H1[macOS Speech]
    H --> H2[Kokoro]

    I --> I1[Chrome Renderer]
    I --> I2[FFmpeg Fallback]

    G --> J[Local Media and Exports]
    H --> J
    I --> J

    K[MCP Adapter] -. Consent-Gated Access .-> C

    style A fill:#267D8D,color:#fff,stroke:#267D8D
    style C fill:#267D8D,color:#fff,stroke:#267D8D
    style F fill:#8979B5,color:#fff,stroke:#8979B5
    style J fill:#477A69,color:#fff,stroke:#477A69
```

### Technology stack

| Layer | Technology |
| :--- | :--- |
| Desktop runtime | Electron |
| Frontend | Next.js, React |
| Backend | Node.js, Express |
| AI planning | Claude Code CLI, Ollama |
| Speech recognition | whisper.cpp |
| Video processing | FFmpeg |
| Motion rendering | Chrome, local JavaScript |
| Narration | macOS Speech, Kokoro |
| Local vision | Gemma 3 |
| Media acquisition | yt-dlp |
| Persistence | Local JSON and filesystem |
| Agent connectivity | Model Context Protocol |
| Credential storage | Electron safeStorage |

---

## Engineering Highlights

### Local-first execution

Media processing, transcription, project storage and rendering execute locally. External AI and research services are optional.

### Structured AI orchestration

AI providers generate structured production plans rather than directly controlling the rendering environment.

### Persistent job execution

Sequential batch processing supports cancellation, pause/resume, failure retries and project-state persistence across application restarts.

Provider quota retry timing is estimated rather than based on an exact account reset clock.

### Hybrid rendering engine

Enhanced motion compositions use installed Chrome and fixed local JavaScript. Classic FFmpeg rendering provides a fallback.

### Agent interoperability

A consent-gated MCP adapter provides an integration surface for compatible AI agents.

### Security boundaries

The desktop application uses per-launch session credentials, an authenticated loopback API, an isolated Electron renderer bridge and encrypted connection settings.

---

## Getting Started

### Requirements

| Requirement | Details |
| :--- | :--- |
| Operating system | macOS |
| Node.js | 22.12 or newer |
| Package manager | npm |
| Media tool installation | Homebrew |
| Enhanced rendering | Google Chrome |
| AI planning | Claude Code or Ollama, optional |

### 01 / Clone the repository

```bash
git clone https://github.com/adarsharyamaan15/autonomous-clipping-bot.git
cd autonomous-clipping-bot
```

### 02 / Install dependencies

```bash
npm ci
```

### 03 / Configure local media tools

```bash
./"Setup Local Tools.command"
```

The setup script installs:

- FFmpeg
- whisper.cpp
- yt-dlp
- Python
- Kokoro and checksum-verified narration models
- Whisper speech recognition models
- Optional Ollama and `qwen3:4b`

Tools and models are stored under:

```text
~/Library/Application Support/Studio/Tools
```

Model downloads can be large. Model weights and installed tools are not bundled with this repository.

### 04 / Build and launch

```bash
npm run build
npm run desktop
```

After the initial build, you can also launch Studio using:

```bash
./"Start Studio.command"
```

Rebuild the application after modifying frontend code.

### Minimal manual installation

For a smaller setup, install FFmpeg and whisper.cpp, obtain a compatible Whisper model and export `WHISPER_MODEL` with its absolute path.

The desktop launcher also detects:

```text
models/ggml-base.en.bin
```

Native macOS speech is the default narration option. Kokoro, yt-dlp and AI providers can be configured according to your workflow.

See [Desktop Setup](DESKTOP_SETUP.md) for connection configuration.

---

## Using Studio

### Create a clip

1. Launch Studio and create a project.
2. Import footage you have permission to use.
3. Generate a local transcript.
4. Select a clip interval manually or through AI assistance.
5. Review timestamps, framing and captions.
6. Render, preview and export the final video.

When using Claude for transcript-based planning, grant transcript-sharing consent before sending content to the provider.

### Create an original video

1. Open the Create workspace.
2. Enter a topic or creative brief.
3. Select an AI provider, narration voice and output format.
4. Generate and review the script and scene plan.
5. Review visual assets and render the composition.
6. Inspect the output and export the final video.

---

## Repository Structure

```text
autonomous-clipping-bot/
│
├── app/                 Application interface
├── desktop/             Electron desktop runtime
├── lib/                 AI and media processing modules
├── scripts/             MCP, rendering and build tools
├── tests/               Unit and integration tests
├── vendor/              Licensed runtime assets
│
├── server.mjs           Authenticated local API
├── package.json         Dependencies and commands
├── banner.png           Project artwork
├── DESKTOP_SETUP.md     Connection configuration
├── SECURITY_REVIEW.md   Security boundaries
├── VERIFICATION.md      Testing and validation
└── LICENSE              MIT license
```

---

## Configuration

Most optional services can be configured through the **Connections** workspace.

Advanced shell configuration:

| Environment variable | Description |
| :--- | :--- |
| `WHISPER_MODEL` | Absolute path to the Whisper model |
| `WHISPER_BIN` | whisper.cpp executable override |
| `YTDLP_BIN` | yt-dlp executable override |
| `CLAUDE_BIN` | Claude CLI executable override |
| `OLLAMA_MODEL` | Local model name, defaults to `qwen3:4b` |
| `STUDIO_TOOLS_DIR` | Local tools and model directory |
| `KOKORO_PYTHON` | Optional narration Python environment |
| `KOKORO_MODELS` | Optional narration model directory |
| `STUDIO_DATA_DIR` | Standalone backend/MCP storage location |
| `PORT` | Standalone backend port; desktop selects its own |

Environment variables must be exported through the shell. Studio does not automatically load `.env` files.

Never commit credentials, connection files or API tokens.

---

## Development

### Build and test

```bash
npm run build
npm test
```

The complete test suite requires macOS speech, FFmpeg with libass and installed Chrome.

Integration tests exercise local servers and synthetic media rendering. Automated AI-provider tests use simulated providers.

Set `WHISPER_MODEL` and optionally `WHISPER_BIN` to exercise real speech recognition in the batch test. Without a model, that test uses approximate caption timing. The upload/MCP test intentionally uses a simulated Whisper response.

### Browser development mode

```bash
STUDIO_ALLOW_BROWSER_DEV=1 npm run dev
```

Open:

```text
http://127.0.0.1:3210
```

This mode omits the desktop session credential and secure Electron settings bridge. Use the desktop application for normal operation.

Do not expose the development server through public interfaces or tunnels.

---

## Privacy and Security

Studio is designed around local project ownership.

- Source media, transcripts, project state and exports are stored locally.
- Saved connection credentials use Electron `safeStorage`.
- Project media itself is not encrypted by the application.
- Claude receives authorized content when cloud-assisted planning is enabled.
- Optional research and discovery integrations communicate with external services.
- Local projects, credentials, models, exports and caches are excluded from Git.

Development data is stored under `.data/` by default.

Packaged application data is stored under:

```text
~/Library/Application Support/Studio/Data
```

See [Security Review](SECURITY_REVIEW.md) for detailed security boundaries.

---

## Current Scope

Studio is an actively developed local video production workspace.

- macOS is the supported platform.
- The application is not currently distributed as a signed or notarized release.
- The optional packaging script is not a cross-platform installer.
- Keep the application open while processing jobs.
- AI-generated scripts, captions, framing and factual claims require review.
- The application does not generate photorealistic video or guarantee engagement.
- Exports are not automatically published to social platforms.
- Motion fallbacks and approximate captions are reported for review.

Users are responsible for ensuring they have permission to use imported media.

---

## Documentation

| Document | Description |
| :--- | :--- |
| [Desktop Setup](DESKTOP_SETUP.md) | Installation and optional service connections |
| [Security Review](SECURITY_REVIEW.md) | Application security and privacy boundaries |
| [Verification](VERIFICATION.md) | Test results and integration validation status |
| [Third-Party Notices](THIRD_PARTY_NOTICES.txt) | Dependency and bundled asset attribution |
| [License](LICENSE) | MIT license |

Passing automated tests does not establish live provider authentication, third-party availability or AI output quality. Consult the verification document for current validation coverage.

---

## License

Original application code is released under the [MIT License](LICENSE).

Bundled third-party components retain their respective licenses and attribution requirements.

---

<div align="center">

### BUILT BY ADARSH ARYAMAAN

*Exploring the intersection of artificial intelligence, autonomous systems and creative engineering.*

<a href="https://github.com/adarsharyamaan15">
<img src="https://img.shields.io/badge/GitHub-181717?style=for-the-badge&logo=github&logoColor=white"/>
</a>
<a href="https://www.linkedin.com/in/adarsh-aryamaan">
<img src="https://img.shields.io/badge/LinkedIn-267D8D?style=for-the-badge&logo=linkedin&logoColor=white"/>
</a>

<br/><br/>

<sub>LOCAL FIRST · AI POWERED · OPEN SOURCE</sub>

</div>
