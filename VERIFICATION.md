# Verification — 8 December 2026

This review used a clean source copy of the existing Desktop application. The original Desktop app, its private projects and Talsko were not modified. No repository has been published.

## Build and dependencies

- A fresh locked dependency installation completed successfully using Node 22.23.4.
- `npm run build` passed (Next.js 16.4.6).
- Removed unused Prettier and the bundled Node development dependency. The downloader now discovers the installed Node runtime.
- Updated transitive `cross-spawn` from the vulnerable locked version to 7.1.2. The subsequent npm audit reported **zero known vulnerabilities** across 133 audited packages. This is a point-in-time advisory check, not a security guarantee.
- The installed npm version warned that the optional Claude CLI postinstall script was not approved. The frontend build and local media tests do not need that script; live Claude login/inference was not tested.

## Functional tests

The final full `npm test` run passed **33 of 33 tests**, with zero failures or skips (35.8 seconds). An earlier run exposed a motion-catalog test fixture missing the `U` helper used by production. The fixture now initializes that helper and asserts that its scripts load without browser errors; both the targeted rerun and the final full suite passed.

Verified with actual media processing:

- Upload, preview byte ranges, captioned 1080 × 1920 rendering and MP4 download.
- Authenticated MCP access, per-video consent revocation, origin/session rejection, project separation and clearing controls.
- Two original videos generated sequentially through a **simulated Claude executable**, real macOS speech, real whisper.cpp/model and FFmpeg; portrait dimensions, audio, captions, completed output persistence and restart behavior.
- Landscape 1920 × 1080 output with audio.
- Headless Chrome rendering of typography, diagrams, illustrated 3D and image compositions; all catalog transitions preserve narration duration.
- All canvas text/composition/effect presets animate, and all eight camera presets produce changing frames.
- Downloader discovery through PATH and an explicit executable override, using a **simulated downloader** and synthetic FFmpeg footage. This does not establish live YouTube download availability.

Other tests cover structured provider output, quota retry behavior, pause/resume, research ordering/deduplication, script review, source filtering, Telegram sender restrictions, configuration validation, caption timing and subprocess credential exclusion.

The upload/MCP test uses a simulated Whisper response. The separate batch test used the original installed Whisper model read-only through an environment override; that model was not copied into the repository.

An initial restricted test run could not open local server sockets or Chrome. The functional results above come from the subsequent run with those capabilities available.

## Interface review

Checked Create (idea and video modes), Library and Connections against empty test data in an isolated browser. The screens loaded and navigation worked. The browser reported a missing favicon (cosmetic 404); no application exception was observed in those checks. Native Electron window behavior, secure-settings persistence and packaged-app signing were not retested.

## Repository hygiene

- No original Git history was present to audit.
- Only source, tests, runtime artwork/sounds and license/provenance documents are staged.
- Excluded `.data`, model weights, local media tools, dependencies, build/cache directories, Python bytecode and generated exports.
- Removed the unused bulk Earshot source tree; retained its sound effects, license and pinned provenance. Optional regeneration uses an external pinned checkout.
- Scanned staged text for common provider keys, private keys, Telegram tokens and personal Mac paths; no matches found. Pattern matching is not proof against every possible secret format.
- Verified ignore rules against representative credential, media, model and cache paths.
- Upstream vendored code/license whitespace is preserved; application changes pass whitespace checks.

## Not verified live

Claude account login and inference; Ollama inference; live YouTube API/downloads; browser research against live sites; Wikimedia/NASA retrieval; Telegram delivery; fresh execution of the optional model-download setup script; optional sound regeneration; packaging/notarization; standalone editable archive rerendering.

Those adapters are implemented in source. Historical notes claiming live checks are not presented as evidence from this review. Generated content still needs factual, rights and visual review.

Original application code is credited to Adarsh Aryamaan. Third-party code and sound notices are retained.
