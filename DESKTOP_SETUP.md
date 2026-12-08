# Connect Studio

Build and launch using the [README](README.md) first. All connections are optional for manual local clipping.

1. **Claude:** choose Connections → Claude → Connect and complete the official CLI sign-in. Account eligibility and usage limits apply. The project includes the Claude Code CLI as a development dependency; authentication is managed by that tool. AI inference is not promised to be free or unlimited.
2. **Ollama:** install Ollama, download the model named in settings (default `qwen3:4b`), then select Local model in Create. Studio uses the local endpoint at `127.0.0.1:11434` and rejects cloud model responses.
3. **Research:** install Chrome and open the dedicated research browser from Connections. It uses a separate profile. Resolve consent/CAPTCHA screens manually, then resume. Research queries and retrieved text may be sent to external websites and the selected planning provider.
4. **YouTube:** install yt-dlp (included in Setup Local Tools). Direct video imports require download/reuse authorization. Channel discovery additionally requires a YouTube Data API key in secure settings. No personal browser cookies are borrowed; restricted downloads can fail.
5. **Telegram:** configure a bot token, your numeric user ID and private chat ID in secure settings. Commands include `/status`, `/make TOPIC`, `/pause BATCH_ID`, `/resume BATCH_ID` and `/stop`. Remote creation is opt-in and accepts only the configured private sender/chat.
6. **MCP:** start Studio, then configure your MCP client to run `node /absolute/path/to/autonomous-clipping-bot/scripts/mcp.mjs`. It discovers the local connection from `.data/connection.json`; use `STUDIO_DATA_DIR` for a different backend data directory. Tools are `list_videos`, `get_transcript` and `propose_clip`. Per-video consent gates access. Proposals do not render automatically.

Saved Telegram and YouTube credentials are encrypted with Electron safeStorage. Blank fields retain existing values; disconnect controls remove them. Do not share `.data`, browser profiles, MCP tokens or exported environment settings.

Test one short, non-sensitive topic first. Verify each external service separately. Exports are saved locally, not automatically published.
