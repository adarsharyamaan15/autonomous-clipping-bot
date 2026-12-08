# Security review

Implemented: loopback-only server, random per-launch desktop session credential, separate MCP bearer credential, origin checks, strict input validation, owner-only data files and atomic state writes. Electron uses renderer sandboxing, context isolation, no Node integration, a restricted preload bridge, local-only navigation/network requests and a production content security policy. Secure settings validate both the sender frame and the permitted fields.

Claude subprocesses have no file/shell tools, custom hooks, personal MCP servers or browser integration. Prompts use standard input; model outputs must match a schema. Media commands use argument arrays without a shell. Unrelated credentials are removed from subprocess environments. Source files and audio are never uploaded; authorized transcripts, topics, rules and research text can go to Claude. Google receives search queries. Wikimedia receives illustration queries. Telegram receives commands and status notifications.

Chrome uses a separate profile, not personal browsing sessions. Article navigation is limited to approved HTTPS sites. Retrieved material is treated as untrusted input. Images are limited to Wikimedia CC0/public-domain candidates and bounded raster downloads; license metadata and research are retained locally. Source attribution still needs review.

YouTube downloads require explicit authorization, canonical video URLs, no cookies/config/plugins or remote components, bounded duration and declared file size, and limited retries. Channel discovery validates handles and verifies returned channel IDs. It does not establish legal permission or guarantee downloads will be available.

Telegram requires the configured numeric sender and private chat, ignores stale messages and accepts bounded commands. Remote creation is off by default. Stop all pauses batches and terminates tracked subprocesses. Closing the app ends its backend process group.

Limits: this local development build is unsigned. The Node backend and media subprocesses do not have an operating-system filesystem sandbox. Media and transcripts are not encrypted by the app. Same-user malware can access local files. Dependency checks and automated tests are not a penetration test. No full-disk or Accessibility access is needed by Studio itself. No automatic publishing, personal-profile takeover or arbitrary remote desktop control is exposed.
