import { wordsFromWhisper, headlineCue } from "./lib/word-timing.mjs";
import { archiveEditable } from "./lib/editable.mjs";
import { localStatus, connectLocal } from "./lib/local-tools.mjs";
import { motionAss, motionFilter, prepareMotionFonts } from "./lib/motion.mjs";
import { emptyProject, openProjects } from "./lib/projects.mjs";
import { importCommonsMedia, searchSubject } from "./lib/commons.mjs";
import { researchDossier } from "./lib/dossier.mjs";
import {
  memorySettings,
  memoryFeedback,
  projectMemory,
  saveFeedback,
} from "./lib/memory.mjs";
import express from "express";
import { z } from "zod";
import { canonicalYouTubeUrl, importYouTube } from "./lib/importer.mjs";
import { connectionStatus, connectClaude } from "./lib/connections.mjs";
import { stopProcesses } from "./lib/processes.mjs";
import {
  openResearchBrowser,
  assertChromeAccess,
  setChromeAccess,
  youtubeResearch,
  channelReference,
} from "./lib/research.mjs";
import { startTelegram } from "./lib/telegram.mjs";
import { createAutomation } from "./lib/automation.mjs";
import next from "next";
import busboy from "busboy";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  randomUUID,
  randomBytes,
  timingSafeEqual,
  createHash,
} from "node:crypto";
import { pipeline } from "node:stream/promises";
import { run, validateClip, segmentsFromWhisper } from "./lib/core.mjs";
const root = path.dirname(fileURLToPath(import.meta.url));
process.chdir(root);
process.umask(0o077);
const dataRoot = path.resolve(
  process.env.STUDIO_DATA_DIR || path.join(root, ".data"),
);
fs.mkdirSync(dataRoot, { recursive: true, mode: 0o700 });
const lockFile = path.join(dataRoot, "server.lock");
if (fs.existsSync(lockFile)) {
  const old = Number(fs.readFileSync(lockFile, "utf8"));
  let live = Number.isSafeInteger(old) && old > 0;
  if (live) {
    try {
      process.kill(old, 0);
    } catch (e) {
      if (e.code === "ESRCH") live = false;
    }
  }
  if (live)
    throw new Error("A studio process already owns this data directory");
  fs.unlinkSync(lockFile);
}
fs.writeFileSync(lockFile, String(process.pid), { flag: "wx" });
process.on("exit", () => {
  try {
    if (fs.readFileSync(lockFile, "utf8") === String(process.pid))
      fs.unlinkSync(lockFile);
  } catch {}
});
function shutdown() {
  stopProcesses();
  process.exit(0);
}
process.once("SIGTERM", shutdown);
process.once("SIGINT", shutdown);
// Desktop owns this service. A broken IPC connection means its window is gone.
if (process.send) {
  process.once("disconnect", shutdown);
  if (!process.connected) shutdown();
}
if (
  !process.env.STUDIO_DESKTOP_TOKEN &&
  process.env.STUDIO_ALLOW_BROWSER_DEV !== "1"
)
  throw new Error(
    "Start with npm run desktop. Standalone browser mode requires explicit STUDIO_ALLOW_BROWSER_DEV=1.",
  );
const securityFile = path.join(dataRoot, "security.json");
const securitySchema = z
  .object({ chrome: z.boolean(), claudeTranscripts: z.boolean() })
  .strict();
let security = fs.existsSync(securityFile)
  ? securitySchema.parse(JSON.parse(fs.readFileSync(securityFile, "utf8")))
  : { chrome: true, claudeTranscripts: true };
await setChromeAccess(security.chrome);
function assertClaudeTranscriptAccess() {
  if (!security.claudeTranscripts)
    throw new Error(
      "Claude transcript access is off. Enable it in Connections or select Local model.",
    );
}
const projects = openProjects(dataRoot);
let data, db, dbFile, automation;
function save() {
  fs.writeFileSync(dbFile + ".tmp", JSON.stringify(db));
  fs.renameSync(dbFile + ".tmp", dbFile);
}
function loadProject() {
  data = projects.directory(projects.snapshot().activeId);
  fs.mkdirSync(data, { recursive: true, mode: 0o700 });
  dbFile = path.join(data, "studio.json");
  db = fs.existsSync(dbFile)
    ? JSON.parse(fs.readFileSync(dbFile, "utf8"))
    : emptyProject();
  for (const job of db.jobs)
    if (job.status === "running") {
      job.status = "failed";
      job.error = "Interrupted by restart. Retry this job.";
    }
  automation = createAutomation({
    data,
    db,
    save,
    enqueue,
    enqueueYouTube,
    addClip,
    browserData: dataRoot,
    assertClaudeTranscriptAccess,
  });
  save();
}
const tokenFile = path.join(dataRoot, "mcp-token");
if (!fs.existsSync(tokenFile))
  fs.writeFileSync(tokenFile, randomBytes(32).toString("hex"), { mode: 0o600 });
const token = fs.readFileSync(tokenFile, "utf8").trim();
const htmlFile = path.join(root, ".next/server/app/index.html");
const hashes = fs.existsSync(htmlFile)
  ? [
      ...fs
        .readFileSync(htmlFile, "utf8")
        .matchAll(/<script[^>]*>([\s\S]*?)<\/script>/g),
    ]
      .filter((m) => m[1])
      .map(
        (m) =>
          "'sha256-" + createHash("sha256").update(m[1]).digest("base64") + "'",
      )
      .join(" ")
  : "";
const port = Number(process.env.PORT || 3210),
  host = "127.0.0.1",
  origin = `http://${host}:${port}`;
const app = express();
app.disable("x-powered-by");
app.use((req, res, next) => {
  if (process.env.STUDIO_DESKTOP_TOKEN && req.path !== "/api/mcp") {
    const given = Buffer.from(String(req.headers["x-studio-session"] || "")),
      expected = Buffer.from(process.env.STUDIO_DESKTOP_TOKEN);
    if (given.length !== expected.length || !timingSafeEqual(given, expected))
      return res.status(401).json({ error: "Desktop session required" });
  }
  if (process.env.NODE_ENV === "production" && hashes)
    res.set(
      "Content-Security-Policy",
      "default-src 'self'; script-src 'self' " +
        hashes +
        "; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'self'; media-src 'self' blob:; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'",
    );
  res.set("X-Frame-Options", "DENY");
  res.set("Permissions-Policy", "camera=(), microphone=(), geolocation=()");
  if (![`${host}:${port}`, `localhost:${port}`].includes(req.headers.host))
    return res.status(403).json({ error: "Invalid host" });
  if (
    req.headers.origin &&
    ![origin, `http://localhost:${port}`].includes(req.headers.origin)
  )
    return res.status(403).json({ error: "Cross-origin request denied" });
  res.set("X-Content-Type-Options", "nosniff");
  res.set("Referrer-Policy", "no-referrer");
  next();
});
let apiUsers = 0;
let batchRunning = false;
app.use("/api", (req, res, next) => {
  res.set("Cache-Control", "no-store");
  if (req.method !== "GET" && req.headers["x-studio-client"] !== "local")
    return res.status(403).json({ error: "Local client header required" });
  if (!req.path.startsWith("/projects")) {
    if (
      req.headers["x-studio-project"] &&
      req.headers["x-studio-project"] !== projects.snapshot().activeId
    )
      return res
        .status(409)
        .json({ error: "Studio switched projects. Refresh and try again." });
    apiUsers++;
    let counted = true;
    const release = () => {
      if (counted) {
        counted = false;
        apiUsers--;
      }
    };
    res.once("finish", release);
    res.once("close", release);
  }
  next();
});
app.use(express.json({ limit: "1mb" }));
const video = (id) => {
  const v = db.videos.find((v) => v.id === id);
  if (!v) throw new Error("Video not found");
  return v;
};
const clip = (id) => {
  const c = db.clips.find((c) => c.id === id);
  if (!c) throw new Error("Clip not found");
  return c;
};
function enqueue(type, target) {
  if (
    db.jobs.some(
      (j) =>
        j.type === type &&
        j.target === target &&
        ["queued", "running"].includes(j.status),
    )
  )
    throw new Error("Job already queued");
  const j = {
    id: randomUUID(),
    type,
    target,
    status: "queued",
    createdAt: new Date().toISOString(),
  };
  db.jobs.push(j);
  save();
  return j;
}
function addClip(v, input) {
  const c = { ...validateClip(v, input), id: randomUUID(), videoId: v.id };
  db.clips.push(c);
  save();
  return c;
}
loadProject();
function projectTask(handler) {
  return async (req, res, next) => {
    apiUsers++;
    try {
      await handler(req, res, next);
    } finally {
      apiUsers--;
    }
  };
}
app.get("/api/projects", (_req, res) => res.json(projects.snapshot()));
app.post("/api/projects", (req, res) => {
  const action = z
    .discriminatedUnion("action", [
      z.object({
        action: z.literal("create"),
        name: z.string().trim().min(1).max(60),
      }),
      z.object({ action: z.literal("switch"), id: z.string().max(36) }),
      z.object({
        action: z.literal("clear"),
        id: z.string().max(36),
        confirmation: z.literal("CLEAR"),
      }),
      z.object({
        action: z.literal("clear-all"),
        confirmation: z.literal("CLEAR ALL"),
      }),
    ])
    .parse(req.body);
  if (apiUsers || busy || batchRunning)
    return res.status(409).json({
      error:
        "Wait for current research, imports, playback or rendering to finish, then try again.",
    });
  if (action.action === "clear" && action.id !== projects.snapshot().activeId)
    return res
      .status(409)
      .json({ error: "The active project changed. Refresh and try again." });
  stopTelegram?.();
  try {
    if (action.action === "create") projects.create(action.name);
    else if (action.action === "switch") projects.activate(action.id);
    else projects.clear(action.action === "clear-all");
    loadProject();
    res.json(projects.snapshot());
  } finally {
    startActiveTelegram();
  }
});
app.get("/api/connections", async (req, res) =>
  res.json({
    ...(await connectionStatus()),
    local: await localStatus(),
    security,
    telegram: !!(
      process.env.TELEGRAM_BOT_TOKEN &&
      process.env.TELEGRAM_USER_ID &&
      process.env.TELEGRAM_CHAT_ID
    ),
    youtube: !!process.env.YOUTUBE_API_KEY,
  }),
);
app.post("/api/security", async (req, res) => {
  const next = securitySchema.parse(req.body);
  fs.writeFileSync(securityFile + ".tmp", JSON.stringify(next), {
    mode: 0o600,
  });
  fs.renameSync(securityFile + ".tmp", securityFile);
  security = next;
  await setChromeAccess(next.chrome);
  res.json(security);
});
function hasExecutable(name) {
  const candidates = path.isAbsolute(name)
    ? [name]
    : (process.env.PATH || "")
        .split(path.delimiter)
        .filter(Boolean)
        .map((dir) => path.join(dir, name));
  return candidates.some((file) => {
    try {
      fs.accessSync(file, fs.constants.X_OK);
      return fs.statSync(file).isFile();
    } catch {
      return false;
    }
  });
}
app.post(
  "/api/create/check",
  projectTask(async (req, res) => {
    const input = z
      .object({
        provider: z.enum(["claude", "ollama"]),
        mode: z.enum(["original", "clips"]),
        kokoro: z.boolean(),
        research: z.boolean().optional(),
        wordSync: z.boolean(),
        youtube: z.boolean(),
        videoId: z.string().uuid().optional(),
      })
      .parse(req.body);
    const warnings = [];
    if (input.research) assertChromeAccess();
    if (input.mode === "clips" && input.provider === "claude")
      assertClaudeTranscriptAccess();
    if (!hasExecutable("ffmpeg") || !hasExecutable("ffprobe"))
      throw new Error(
        "Video generation needs FFmpeg. Run Setup Local Tools first.",
      );
    if (input.youtube && !process.env.YOUTUBE_API_KEY)
      throw new Error(
        "Channel search needs a YouTube API key. Set it in Connections or turn off channel search.",
      );
    const whisper =
      !!process.env.WHISPER_MODEL &&
      fs.existsSync(process.env.WHISPER_MODEL) &&
      hasExecutable(process.env.WHISPER_BIN || "whisper-cli");
    if (input.mode === "clips" && input.videoId) {
      const source = video(input.videoId);
      if (!source.segments.length && source.duration > 0 && !source.hasAudio)
        throw new Error(
          "This video has no speech track. Use it as a visual in From an idea.",
        );
      if (!source.segments.length && !whisper)
        throw new Error(
          "Making clips needs Whisper to transcribe the footage. Run Setup Local Tools first.",
        );
    }
    if (input.mode === "clips" && !input.videoId && !whisper)
      throw new Error(
        "Making clips needs Whisper to transcribe the footage. Run Setup Local Tools first.",
      );
    if (input.provider === "claude" && !(await connectionStatus()).claude)
      throw new Error(
        "Claude is not connected. Sign in under Connections or switch to Local model.",
      );
    if (input.provider === "ollama" && !(await connectLocal()).modelReady)
      throw new Error(
        "The local writing model is missing. Run Setup Local Tools or switch to Claude.",
      );
    const status = await localStatus();
    if (
      input.mode === "original" &&
      input.kokoro &&
      status.narration !== "Kokoro"
    )
      warnings.push("Kokoro is missing. Studio will use the macOS voice.");
    if (input.mode === "original" && input.wordSync && !whisper)
      warnings.push(
        "Whisper is missing. Studio will show scene captions without word highlights.",
      );
    res.json({ warnings });
  }),
);
app.post("/api/connections/local", async (_req, res) =>
  res.json(await connectLocal()),
);
app.post("/api/connections/claude", async (req, res) =>
  res.json(await connectClaude()),
);
app.post("/api/research/open", async (req, res) =>
  res.json(await openResearchBrowser(dataRoot)),
);
app.post(
  "/api/research/test",
  projectTask(async (req, res) => {
    const { query } = z
      .object({ query: z.string().trim().min(1).max(500) })
      .strict()
      .parse(req.body);
    assertChromeAccess();
    res.json(await researchDossier(query, data, { browserData: dataRoot }));
  }),
);
const mediaImports = new Map();
app.post(
  "/api/research/media",
  projectTask(async (req, res) => {
    const { topic, kind } = z
      .object({
        topic: z.string().trim().min(1).max(500),
        kind: z.enum(["image", "video"]),
      })
      .strict()
      .parse(req.body);
    const key = `${kind}:${topic.toLowerCase()}`;
    let pending = mediaImports.get(key);
    if (!pending) {
      if (mediaImports.size >= 3)
        throw new Error("Wait for the current media downloads to finish.");
      pending = importCommonsMedia({
        topic,
        kind,
        data,
        videos: db.videos,
        save,
      }).finally(() => mediaImports.delete(key));
      mediaImports.set(key, pending);
    }
    res.json({ assets: await pending });
  }),
);
app.post("/api/emergency-stop", (req, res) => res.json(automation.stopAll()));
app.post("/api/batches", (req, res) => res.json(automation.create(req.body)));
app.post("/api/batches/:id/:action", (req, res) =>
  res.json(automation.control(req.params.id, req.params.action, req.body)),
);
app.get("/api/research/youtube", async (req, res) => {
  const q = z
    .string()
    .max(500)
    .parse(req.query.q || "");
  const channel = z
    .string()
    .max(200)
    .parse(req.query.channelId || "");
  if (!q && !channel) throw new Error("Enter a topic or channel");
  res.json(await youtubeResearch(q, channel));
});
app.get("/api/originals/:id/poster", (req, res) => {
  if (
    !db.batches.some(
      (b) =>
        b.mode === "original" &&
        b.completed.some((c) => c.id === req.params.id),
    )
  )
    return res.sendStatus(404);
  res.sendFile(path.join(data, "originals", req.params.id, "cover.jpg"), {
    dotfiles: "allow",
  });
});
app.get("/api/exports/:id/poster", (req, res) => {
  const c = clip(req.params.id);
  if (!c.rendered) return res.sendStatus(404);
  res.sendFile(path.join(data, c.videoId, c.id + ".jpg"), {
    dotfiles: "allow",
  });
});
app.get(
  "/api/originals/:id/editable",
  projectTask(async (req, res) => {
    const { id } = req.params;
    if (
      !/^[0-9a-f-]{36}$/i.test(id) ||
      !db.batches.some(
        (batch) =>
          batch.mode === "original" &&
          batch.completed.some((item) => item.id === id),
      )
    )
      return res.sendStatus(404);
    const bundle = await archiveEditable(data, id, db.videos);
    res.download(bundle.archive, "Studio-Editable-Reel.zip", bundle.cleanup);
  }),
);
app.get("/api/originals/:id/quality", (req, res) => {
  if (
    !/^[0-9a-f-]{36}$/i.test(req.params.id) ||
    !db.batches.some(
      (b) =>
        b.mode === "original" &&
        b.completed.some((c) => c.id === req.params.id),
    )
  )
    return res.sendStatus(404);
  res.sendFile(path.join(data, "originals", req.params.id, "quality.json"), {
    dotfiles: "allow",
  });
});
app.get("/api/originals/:id", (req, res) => {
  if (
    !/^[0-9a-f-]{36}$/.test(req.params.id) ||
    !db.batches.some(
      (b) =>
        b.mode === "original" &&
        b.completed.some((c) => c.id === req.params.id),
    )
  )
    throw new Error("Output not found");
  const file = path.join(data, "originals", req.params.id, "output.mp4");
  if (req.query.download)
    res.download(file, "original-video.mp4", { dotfiles: "allow" });
  else res.sendFile(file, { dotfiles: "allow" });
});
const preferencesSchema = z
  .object({
    count: z.number().int().min(1).max(20),
    provider: z.enum(["claude", "ollama"]),
    rules: z.string().max(6000),
    research: z.boolean(),
    graphicsOnly: z.boolean().optional(),
    kokoro: z.boolean().optional(),
    macVoice: z.enum(["Samantha", "Daniel", "Karen"]).optional(),
    narrationVersion: z.union([z.literal(1), z.literal(2)]).optional(),
    wordSync: z.boolean().optional(),
    music: z.boolean().optional(),
    motionGraphics: z.boolean().optional(),
    reviewScripts: z.boolean().optional(),
    duration: z.number().int().min(15).max(600),
    channels: z.string().max(1000),
  })
  .strict();
app.get("/api/preferences", (req, res) => res.json(db.preferences || {}));
app.post("/api/preferences", (req, res) => {
  db.preferences = preferencesSchema.parse(req.body);
  save();
  res.json({ saved: true });
});
app.post("/api/memory/settings", (req, res) => {
  const settings = memorySettings.parse(req.body);
  Object.assign(projectMemory(db), settings);
  save();
  res.json({ saved: true });
});
app.post("/api/memory/feedback/:id", (req, res) => {
  saveFeedback(
    db,
    z.uuid().parse(req.params.id),
    memoryFeedback.parse(req.body),
  );
  save();
  res.json({ saved: true });
});
app.post("/api/memory/clear", (_req, res) => {
  const memory = projectMemory(db);
  Object.assign(memory, {
    enabled: false,
    shareWithClaude: false,
    instructions: "",
    feedback: [],
    clearedAt: Date.now(),
  });
  save();
  res.json({ saved: true });
});
app.get("/api/state", async (req, res) =>
  res.json({
    ...db,
    memory: projectMemory(db),
    setup: {
      whisper: process.env.WHISPER_BIN || "whisper-cli",
      model: !!process.env.WHISPER_MODEL,
    },
  }),
);
function enqueueYouTube(sourceUrl, details = {}) {
  if (
    db.jobs.filter((j) => ["queued", "running"].includes(j.status)).length >= 30
  )
    throw new Error("Queue is full");
  const id = randomUUID();
  fs.mkdirSync(path.join(data, id));
  const v = {
    id,
    name: details.title || "YouTube import",
    sourceUrl: canonicalYouTubeUrl(sourceUrl),
    authorizedAt: new Date().toISOString(),
    discovery: details,
    imported: false,
    duration: 0,
    width: 0,
    height: 0,
    hasAudio: false,
    shareTranscript: false,
    segments: [],
  };
  db.videos.push(v);
  v.importJobId = enqueue("import", id).id;
  save();
  return v;
}
app.post("/api/import/youtube", (req, res) => {
  if (req.body.authorized !== true)
    throw new Error("Confirm that downloading and reuse are authorized");
  res.json(enqueueYouTube(canonicalYouTubeUrl(req.body.url)));
});
app.post(
  "/api/import/discover",
  projectTask(async (req, res) => {
    const input = z
      .object({
        topic: z.string().min(1).max(500),
        channels: z.array(z.string().min(1).max(200)).min(1).max(5),
        authorized: z.literal(true),
      })
      .strict()
      .parse(req.body);
    input.channels.forEach(channelReference);
    const results = [];
    for (const channel of input.channels)
      results.push(
        ...(await youtubeResearch(searchSubject(input.topic), channel)),
      );
    const selected =
      results.find(
        (result) => !db.videos.some((v) => v.sourceUrl === result.url),
      ) || results[0];
    if (!selected)
      throw new Error(
        "No matching public videos found on these channels. Try another topic or import a local video.",
      );
    res.json(
      enqueueYouTube(selected.url, {
        title: selected.title,
        channel: selected.channelId,
        topic: input.topic,
        authorizedChannels: input.channels,
        selectedAt: new Date().toISOString(),
      }),
    );
  }),
);
app.post(
  ["/api/upload", "/api/upload/image"],
  projectTask(async (req, res, next) => {
    const image = req.path.endsWith("/image");
    let dest;
    try {
      const id = randomUUID();
      dest = path.join(data, id);
      fs.mkdirSync(dest);
      const target = path.join(dest, "source");
      let name = "",
        count = 0,
        truncated = false,
        extraFiles = false;
      const writes = [];
      const bb = busboy({
        headers: req.headers,
        defParamCharset: "utf8",
        limits: {
          files: 1,
          fileSize: image ? 25 * 1024 ** 2 : 10 * 1024 ** 3,
          fields: 0,
        },
      });
      bb.on("filesLimit", () => {
        extraFiles = true;
      });
      bb.on("file", (_, stream, info) => {
        count++;
        name = path.basename(info.filename).slice(0, 200);
        stream.on("limit", () => (truncated = true));
        writes.push(
          pipeline(stream, fs.createWriteStream(target)).then(
            () => null,
            (e) => e,
          ),
        );
      });
      await new Promise((resolve, reject) => {
        bb.on("close", resolve);
        bb.on("error", reject);
        req.on("aborted", () => reject(new Error("Upload interrupted")));
        req.pipe(bb);
      });
      const failures = await Promise.all(writes);
      if (failures.some(Boolean)) throw new Error("Could not store upload");
      if (count !== 1 || truncated || extraFiles)
        throw new Error(
          image
            ? "Upload one image up to 25 MB."
            : "Upload one video up to 10 GB.",
        );
      const probe = JSON.parse(
        await run(
          "ffprobe",
          [
            "-v",
            "error",
            "-show_format",
            "-show_streams",
            "-of",
            "json",
            target,
          ],
          { timeout: 60000 },
        ),
      );
      const stream = probe.streams.find((s) => s.codec_type === "video");
      const duration = Number(probe.format.duration);
      if (image) {
        if (
          !stream ||
          !["png_pipe", "jpeg_pipe", "webp_pipe", "image2"].includes(
            probe.format.format_name,
          ) ||
          !["png", "mjpeg", "webp"].includes(stream.codec_name) ||
          !stream.width ||
          !stream.height ||
          stream.width * stream.height > 50_000_000
        )
          throw new Error("Use a JPEG, PNG or WebP image under 50 megapixels.");
      } else if (!stream || !Number.isFinite(duration) || duration <= 0)
        throw new Error("A playable video with a known duration is required.");
      const v = {
        id,
        name,
        duration: image ? 0 : duration,
        kind: image ? "image" : "video",
        width: stream.width,
        height: stream.height,
        hasAudio: probe.streams.some((s) => s.codec_type === "audio"),
        shareTranscript: false,
        segments: [],
      };
      db.videos.push(v);
      save();
      res.json(v);
    } catch (e) {
      if (dest) fs.rmSync(dest, { recursive: true, force: true });
      next(e);
    }
  }),
);
app.post("/api/videos/:id/consent", (req, res) => {
  const v = video(req.params.id);
  if (typeof req.body.enabled !== "boolean")
    throw new Error("Boolean required");
  v.shareTranscript = req.body.enabled;
  save();
  res.json(v);
});
app.post("/api/videos/:id/transcribe", (req, res) => {
  const v = video(req.params.id);
  if (!v.hasAudio) throw new Error("This video has no audio track.");
  if (!process.env.WHISPER_MODEL)
    throw new Error(
      "Set WHISPER_MODEL to a downloaded local ggml model, then restart.",
    );
  res.json(enqueue("transcribe", v.id));
});
app.post("/api/videos/:id/clips", (req, res) =>
  res.json(addClip(video(req.params.id), req.body)),
);
app.post("/api/clips/:id/edit", (req, res) => {
  const c = clip(req.params.id);
  if (
    db.jobs.some(
      (j) => j.target === c.id && ["queued", "running"].includes(j.status),
    )
  )
    throw new Error("Wait for this clip’s render to finish before editing.");
  Object.assign(c, validateClip(video(c.videoId), req.body), {
    rendered: false,
  });
  save();
  res.json(c);
});
app.post("/api/clips/:id/render", (req, res) => {
  const c = clip(req.params.id);
  if (!video(c.videoId).segments.length)
    throw new Error("Transcribe the video before rendering captions.");
  res.json(enqueue("render", c.id));
});
app.post("/api/jobs/:id/retry", (req, res) => {
  const j = db.jobs.find((j) => j.id === req.params.id);
  if (!j || j.status !== "failed")
    throw new Error("Only failed jobs can be retried");
  res.json(enqueue(j.type, j.target));
});
app.get("/api/media/:id", (req, res) => {
  const v = video(req.params.id);
  const source = path.join(data, v.id, "source");
  if (req.query.download === "1")
    return res.download(source, path.basename(v.name), { dotfiles: "allow" });
  res.sendFile(source, {
    dotfiles: "allow",
    headers: { "Content-Type": "video/mp4" },
  });
});
app.get("/api/exports/:id", (req, res) => {
  const c = clip(req.params.id);
  if (!c.rendered) throw new Error("Render is not ready");
  const p = path.join(data, c.videoId, c.id + ".mp4");
  if (req.query.download)
    res.download(
      p,
      c.title.replace(/[^a-z0-9 -]/gi, "").slice(0, 80) + ".mp4",
      { dotfiles: "allow" },
    );
  else res.sendFile(p, { dotfiles: "allow" });
});
app.post("/api/mcp", (req, res) => {
  const supplied = Buffer.from(
    String(req.headers.authorization || "").replace(/^Bearer /, ""),
  );
  if (
    supplied.length !== Buffer.byteLength(token) ||
    !timingSafeEqual(supplied, Buffer.from(token))
  )
    return res.status(401).json({ error: "Unauthorized" });
  const { tool, args = {} } = req.body;
  const allowed = db.videos.filter(
    (v) => security.claudeTranscripts && v.shareTranscript,
  );
  if (tool === "list_videos")
    return res.json(
      allowed.map((v) => ({
        id: v.id,
        duration: v.duration,
        transcribed: !!v.segments.length,
      })),
    );
  const v = video(args.videoId);
  if (!security.claudeTranscripts || !v.shareTranscript)
    return res.status(403).json({
      error:
        "Transcript sharing is disabled. The user must enable it in the studio.",
    });
  if (tool === "get_transcript")
    return res.json({
      videoId: v.id,
      duration: v.duration,
      segments: v.segments,
    });
  if (tool === "propose_clip") return res.json(addClip(v, args));
  throw new Error("Unknown tool");
});
let busy = false;
async function tick() {
  if (busy) return;
  const j = db.jobs.find((j) => j.status === "queued");
  if (!j) return;
  busy = true;
  j.status = "running";
  j.error = undefined;
  save();
  try {
    if (j.type === "import") {
      const v = video(j.target);
      await importYouTube(v, path.join(data, v.id));
    } else if (j.type === "transcribe") {
      const v = video(j.target),
        dir = path.join(data, v.id);
      await run(
        "ffmpeg",
        [
          "-y",
          "-i",
          "source",
          "-vn",
          "-ar",
          "16000",
          "-ac",
          "1",
          "-c:a",
          "pcm_s16le",
          "audio.wav",
        ],
        { cwd: dir },
      );
      try {
        await run(
          process.env.WHISPER_BIN || "whisper-cli",
          [
            "-m",
            process.env.WHISPER_MODEL,
            "-f",
            "audio.wav",
            "-ojf",
            "-ng",
            "-of",
            "transcript",
            "-l",
            "auto",
          ],
          { cwd: dir },
        );
        v.segments = segmentsFromWhisper(
          JSON.parse(
            fs.readFileSync(path.join(dir, "transcript.json"), "utf8"),
          ),
        );
        if (!v.segments.length)
          throw new Error("Whisper returned no speech segments.");
      } finally {
        fs.rmSync(path.join(dir, "audio.wav"), { force: true });
      }
    } else {
      const c = clip(j.target),
        v = video(c.videoId),
        dir = path.join(data, v.id);
      const ass = c.id + ".ass";
      prepareMotionFonts(dir);
      const duration = c.end - c.start;
      let words = [];
      const transcript = path.join(dir, "transcript.json");
      if (c.wordSync !== false && fs.existsSync(transcript)) {
        words = wordsFromWhisper(
          JSON.parse(fs.readFileSync(transcript, "utf8")),
        )
          .filter((word) => word.start >= c.start && word.end <= c.end)
          .map((word) => ({
            ...word,
            start: word.start - c.start,
            end: word.end - c.start,
          }));
      }
      const cueAt = Math.min(
        Math.max(0, duration - 0.65),
        c.shortEdit ? 0 : headlineCue(c.title, words, 0),
      );

      fs.writeFileSync(
        path.join(dir, ass),
        motionAss({
          width: 1080,
          height: 1920,
          duration,
          headline: c.title,
          brand: v.name.replace(/\.[^.]+$/, ""),
          media: true,
          segments: v.segments,
          transcriptStart: c.start,
          words,
          cueAt,
        }),
      );
      await run(
        "ffmpeg",
        [
          "-y",
          "-ss",
          String(c.start),
          "-i",
          "source",
          "-t",
          String(c.end - c.start),
          "-map",
          "0:v:0",
          "-map",
          "0:a:0?",
          "-vf",
          motionFilter(
            1080,
            1920,
            true,
            duration,
            ass,
            false,
            c.shortEdit && duration > 3
              ? Math.min(duration * 0.42, 4)
              : undefined,
          ),
          "-c:v",
          "libx264",
          "-preset",
          "veryfast",
          "-crf",
          "22",
          "-pix_fmt",
          "yuv420p",
          "-c:a",
          "aac",
          ...(v.hasAudio
            ? [
                "-af",
                "loudnorm=I=-14:TP=-1.8:LRA=11",
                "-ar",
                "48000",
                "-b:a",
                "256k",
              ]
            : []),
          "-movflags",
          "+faststart",
          c.id + ".partial.mp4",
        ],
        { cwd: dir },
      );
      fs.renameSync(
        path.join(dir, c.id + ".partial.mp4"),
        path.join(dir, c.id + ".mp4"),
      );
      c.rendered = true;
      c.completedAt ??= new Date().toISOString();
      try {
        await run(
          "ffmpeg",
          [
            "-y",
            "-i",
            c.id + ".mp4",
            "-frames:v",
            "1",
            "-vf",
            "scale=480:-2",
            c.id + ".jpg",
          ],
          { cwd: dir, timeout: 60000 },
        );
      } catch {}
    }
    j.status = "done";
  } catch (e) {
    j.status = "failed";
    j.error = e.message;
  } finally {
    save();
    busy = false;
  }
}
app.use("/api", (err, req, res, next) =>
  res.status(400).json({ error: err.message }),
);
const frontend = next({
  dev: process.env.NODE_ENV !== "production",
  dir: root,
  hostname: host,
  port,
});
await frontend.prepare();
app.use((req, res) => frontend.getRequestHandler()(req, res));
let stopTelegram;
const cursorFile = path.join(dataRoot, "telegram-offset");
const cursor = {
  offset: fs.existsSync(cursorFile)
    ? Number(fs.readFileSync(cursorFile, "utf8")) || 0
    : db.telegram?.offset || 0,
};
function startActiveTelegram() {
  stopTelegram = startTelegram({
    db,
    save,
    automation,
    cursor,
    saveCursor: () => fs.writeFileSync(cursorFile, String(cursor.offset)),
  });
}
process.on("message", (message) => {
  if (
    message?.type !== "settings" ||
    !message.values ||
    typeof message.values !== "object"
  )
    return;
  for (const key of [
    "TELEGRAM_BOT_TOKEN",
    "TELEGRAM_USER_ID",
    "TELEGRAM_CHAT_ID",
    "TELEGRAM_ALLOW_MAKE",
    "TELEGRAM_RESEARCH",
    "YOUTUBE_API_KEY",
    "OLLAMA_MODEL",
  ])
    if (typeof message.values[key] === "string")
      process.env[key] = message.values[key];
  stopTelegram?.();
  startActiveTelegram();
});
app.listen(port, host, () => {
  fs.writeFileSync(
    path.join(dataRoot, "connection.json"),
    JSON.stringify({ port }),
  );
  console.log(`Clipping studio: ${origin}`);
  setInterval(tick, 1000);
  setInterval(async () => {
    if (batchRunning) return;
    batchRunning = true;
    try {
      await automation.tick();
    } finally {
      batchRunning = false;
    }
  }, 1500);
  startActiveTelegram();
});
