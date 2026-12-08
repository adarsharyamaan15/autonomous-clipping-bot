import { presetIds } from "./motion-catalog.mjs";
import {
  importCommonsMedia,
  mediaSearchTerms,
  searchSubject,
} from "./commons.mjs";
import {
  CLIP_PLAYBOOK,
  describeMedia,
  editorialPlaybook,
  shortlistClips,
} from "./edit-planning.mjs";
import { askLocal } from "./local-tools.mjs";
import { researchDossier } from "./dossier.mjs";
import fs from "node:fs";
import { activeProcesses, stopProcesses } from "./processes.mjs";
import { channelReference, youtubeResearch, webVisuals } from "./research.mjs";
import { renderOriginal } from "./original.mjs";
import { rememberForBatch } from "./memory.mjs";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { spawn } from "node:child_process";
import { z } from "zod";
export const batchInput = z.object({
  topic: z.string().min(1).max(500),
  rules: z.string().max(6000).default(""),
  count: z.number().int().min(1).max(20),
  provider: z.enum(["claude", "ollama"]),
  videoId: z.string().uuid().optional(),
  mediaIds: z.array(z.string().uuid()).max(12).default([]),
  duration: z.number().int().min(15).max(600).default(45),
  channelId: z
    .string()
    .regex(/^UC[a-zA-Z0-9_-]{22}$/)
    .optional(),
  channelIds: z
    .array(
      z
        .string()
        .max(200)
        .refine((value) => {
          try {
            channelReference(value);
            return true;
          } catch {
            return false;
          }
        }, "Use channel IDs, @handles, or YouTube channel links"),
    )
    .max(5)
    .default([]),
  research: z.boolean().default(false),
  graphicsOnly: z.boolean().optional(),
  authorizedYouTube: z.boolean().default(false),
  kokoro: z.boolean().default(true),
  macVoice: z.enum(["Samantha", "Daniel", "Karen"]).default("Samantha"),
  wordSync: z.boolean().default(true),
  music: z.boolean().default(true),
  motionGraphics: z.boolean().default(true),
  reviewScripts: z.boolean().optional(),
  mode: z.enum(["clips", "original"]).default("clips"),
  format: z.enum(["portrait", "landscape"]).default("portrait"),
});
const original = z.object({
  brand: z.string().max(65).optional(),
  tagline: z.string().max(80).optional(),
  cta: z.string().max(70).optional(),
  displayUrl: z.string().max(120).optional(),
  title: z.string().min(1).max(120),
  scenes: z
    .array(
      z.object({
        narration: z.string().min(1).max(1500),
        caption: z.string().min(1).max(200),
        imageQuery: z.string().max(200).optional(),
        visualId: z.string().uuid().optional(),
        visualStart: z.number().nonnegative().max(36000).optional(),
        visualFocus: z.number().min(0).max(1).optional(),
        cueWord: z.string().trim().min(1).max(40).optional(),
        visualMotion: z.enum(["push", "pull", "hold"]).optional(),
        cameraMove: z
          .enum(["hold", ...presetIds("camera")])
          .optional(),
        shotStyle: z.enum(["full-bleed", ...presetIds("composition")]).optional(),
        textAnimation: z.enum(presetIds("text")).optional(),
        effectAnimation: z.enum(["none", ...presetIds("effect")]).optional(),
        transition: z.enum(["cut", ...presetIds("transition")]).optional(),
        motionStyle: z
          .enum(["editorial", "evidence", "kinetic", "diagram", "depth"])
          .optional(),
        motionLabels: z
          .array(z.string().trim().min(1).max(45))
          .max(3)
          .optional(),
        layout: z
          .enum([
            "radar",
            "globe",
            "list",
            "detail",
            "check",
            "payoff",
            "depth",
          ])
          .optional(),
        sourceIds: z
          .array(z.string().regex(/^S[1-9]\d?$/))
          .max(10)
          .optional(),
      }),
    )
    .min(1)
    .max(12),
});
const scriptSet = z.object({ scripts: z.array(original).min(1).max(5) });
const visualSearch = z.object({
  imageQuery: z.string().trim().min(1).max(120),
  videoQuery: z.string().trim().min(1).max(120),
});
const searchPhrase = z
  .string()
  .trim()
  .min(2)
  .max(120)
  .refine(
    (phrase) => !/https?:|www\.|(?:^|\s)site:/i.test(phrase),
    "Use search phrases only",
  );
const researchPlan = z.object({
  subject: searchPhrase,
  references: z.array(searchPhrase).min(2).max(4),
  news: searchPhrase,
  discussion: searchPhrase,
  imageQuery: searchPhrase,
  imageQueries: z.array(searchPhrase).min(2).max(4).optional(),
  videoQuery: searchPhrase,
});
const outputSchema = (mode) =>
  mode === "researchPlan"
    ? researchPlan
    : mode === "visualSearch"
      ? visualSearch
      : mode === "scripts"
        ? scriptSet
        : mode === "original"
          ? original
          : decision;
const decision = z.object({
  title: z.string().min(1).max(120),
  start: z.number().nonnegative(),
  end: z.number().positive(),
  reason: z.string().max(2000),
  candidateId: z.number().int().positive().optional(),
});
export function retryAt(error, now = Date.now()) {
  if (
    !/rate.?limit|usage.?limit|hit your limit|quota exceeded|429/i.test(error)
  )
    return null;
  return now + 30 * 60 * 1000;
}
export function invokeClaude(prompt, cwd, schema) {
  return new Promise((resolve, reject) => {
    const env = Object.fromEntries(
      ["HOME", "PATH", "TMPDIR", "LANG"]
        .filter((k) => process.env[k])
        .map((k) => [k, process.env[k]]),
    );
    delete env.ANTHROPIC_API_KEY;
    delete env.CLAUDE_CODE_OAUTH_TOKEN;
    const p = spawn(
      process.env.CLAUDE_BIN || "claude",
      [
        "--safe-mode",
        "-p",
        "--output-format",
        "json",
        ...(schema ? ["--json-schema", JSON.stringify(schema)] : []),
        "--tools",
        "",
        "--disallowedTools",
        "mcp__*",
        "--no-session-persistence",
        "--no-chrome",
        "--strict-mcp-config",
        "--disable-slash-commands",
      ],
      { cwd, env, stdio: ["pipe", "pipe", "pipe"] },
    );
    activeProcesses.add(p);
    p.on("close", () => activeProcesses.delete(p));
    p.on("error", () => activeProcesses.delete(p));
    let out = "",
      err = "";
    const timer = setTimeout(() => p.kill("SIGTERM"), 15 * 60 * 1000);
    p.stdout.on("data", (d) => {
      out += d;
      if (out.length > 2000000) p.kill("SIGTERM");
    });
    p.stderr.on("data", (d) => (err = (err + d).slice(-4000)));
    p.on("error", (e) => {
      clearTimeout(timer);
      reject(e);
    });
    p.on("close", (code) => {
      clearTimeout(timer);
      try {
        const result = JSON.parse(out);
        if (code !== 0 || result.is_error)
          throw new Error(result.result || err || "Claude failed");
        resolve(
          result.structured_output
            ? JSON.stringify(result.structured_output)
            : result.result,
        );
      } catch (e) {
        reject(
          new Error(
            e.message === "Unexpected end of JSON input"
              ? err || "Claude returned no result"
              : e.message,
          ),
        );
      }
    });
    p.stdin.on("error", () => {});
    p.stdin.end(prompt);
  });
}
export async function ask(provider, prompt, cwd, mode = "clips") {
  let output;
  if (provider === "claude")
    output = await invokeClaude(
      prompt,
      cwd,
      z.toJSONSchema(outputSchema(mode), { target: "draft-07" }),
    );
  else
    output = await askLocal(
      prompt,
      z.toJSONSchema(outputSchema(mode), { target: "draft-07" }),
    );
  const parse = (value) =>
    outputSchema(mode).parse(
      JSON.parse(value.replace(/^```(?:json)?\s*/, "").replace(/\s*```$/, "")),
    );
  try {
    return parse(output);
  } catch (error) {
    if (provider !== "ollama") throw error;
    // Small local models sometimes emit placeholders despite JSON constraints.
    // One bounded correction keeps failures visible without an endless retry loop.
    const issues = error.issues
      ?.map((issue) => ({
        field: issue.path.join("."),
        problem: issue.message,
      }))
      .slice(0, 12) || [
      { problem: "Return one valid JSON object, with no prose." },
    ];
    const repaired = await askLocal(
      JSON.stringify({
        task: "Correct the previous response to match the schema. Preserve the intended content. Optional fields without values must be omitted. sourceIds must contain only supplied evidence IDs such as S1; if no sources were provided, omit sourceIds. Do not invent IDs or facts.",
        request: prompt,
        previous: output,
        issues,
      }),
      z.toJSONSchema(outputSchema(mode), { target: "draft-07" }),
    );
    return parse(repaired);
  }
}
export function createAutomation({
  data,
  db,
  save,
  enqueue,
  addClip,
  generate = ask,
  render = renderOriginal,
  researchTopic = researchDossier,
  findMedia = importCommonsMedia,
  findWebMedia = webVisuals,
  findYouTube = youtubeResearch,
  enqueueYouTube,
  browserData = data,
  assertClaudeTranscriptAccess = () => {},
}) {
  db.batches ??= [];
  for (const b of db.batches)
    if (["thinking", "producing"].includes(b.status)) {
      b.status = "paused";
      b.error = "Interrupted while asking the model. Resume to retry.";
    }
  let running = false;
  const work = path.join(data, "agent-work");
  fs.mkdirSync(work, { recursive: true });
  function create(input) {
    const p = batchInput.parse(input),
      v = db.videos.find((v) => v.id === p.videoId);
    if (
      db.batches.filter((b) => !["done", "cancelled"].includes(b.status))
        .length >= 10
    )
      throw new Error("Finish existing batches before adding more");
    p.mediaIds = p.graphicsOnly ? [] : [...new Set(p.mediaIds)];
    if (p.authorizedYouTube) p.graphicsOnly ??= false;
    if (
      p.authorizedYouTube &&
      (!enqueueYouTube ||
        !p.channelIds.length ||
        p.mode !== "original" ||
        p.graphicsOnly)
    )
      throw new Error(
        "Choose authorized YouTube channels for an original video using media.",
      );
    if (
      p.mediaIds.some(
        (id) =>
          !db.videos.some(
            (asset) =>
              asset.id === id && (asset.kind === "image" || asset.duration > 0),
          ),
      )
    )
      throw new Error("Select media that has finished importing.");
    if (p.mode === "clips") {
      if (!v || v.kind === "image") throw new Error("Choose an imported video");
      if (p.provider === "claude") assertClaudeTranscriptAccess();
      if (p.provider === "claude" && !v.shareTranscript)
        throw new Error("Enable transcript sharing for this video first");
      if (!v.segments.length && !v.importJobId) {
        if (!v.hasAudio) throw new Error("This video has no audio");
        if (!process.env.WHISPER_MODEL)
          throw new Error("Local transcription needs a Whisper model");
        if (
          !db.jobs.some(
            (j) =>
              j.type === "transcribe" &&
              j.target === v.id &&
              ["queued", "running"].includes(j.status),
          )
        )
          enqueue("transcribe", v.id);
      }
    }
    const b = {
      ...p,
      id: randomUUID(),
      status: "queued",
      completed: [],
      createdAt: new Date().toISOString(),
    };
    db.batches.push(b);
    save();
    return b;
  }
  async function tick() {
    if (running) return;
    const b = db.batches.find((b) =>
      ["queued", "rendering", "waiting"].includes(b.status),
    );
    if (!b) return;
    if (b.status === "waiting" && Date.now() < b.retryAt) return;
    if (b.visualImportId) {
      const asset = db.videos.find((item) => item.id === b.visualImportId);
      const job = db.jobs.find((item) => item.id === asset?.importJobId);
      if (job && ["queued", "running"].includes(job.status)) return;
    }
    running = true;
    try {
      if (
        b.mode === "clips" &&
        !db.videos.find((v) => v.id === b.videoId)?.segments.length
      ) {
        const source = db.videos.find((v) => v.id === b.videoId);
        const ingest = db.jobs.find((j) => j.id === source?.importJobId);
        if (ingest?.status === "failed") throw new Error(ingest.error);
        if (ingest && ingest.status !== "done") return;
        const transcriptJob = db.jobs
          .filter((j) => j.type === "transcribe" && j.target === b.videoId)
          .at(-1);
        if (transcriptJob?.status === "failed")
          throw new Error(transcriptJob.error);
        if (!transcriptJob) {
          if (!source.hasAudio) throw new Error("This source has no audio");
          if (!process.env.WHISPER_MODEL)
            throw new Error("Connect a local Whisper model first");
          enqueue("transcribe", source.id);
        }
        return;
      }
      if (b.status === "rendering") {
        const j = db.jobs.find((j) => j.id === b.jobId);
        if (j?.status === "failed") throw new Error(j.error);
        if (j?.status !== "done") return;
        b.completed.push(b.clipId);
        b.jobId = null;
        b.clipId = null;
        b.status = b.completed.length >= b.count ? "done" : "queued";
        save();
        return;
      }
      const v = db.videos.find((v) => v.id === b.videoId);
      if (b.mode === "clips" && b.provider === "claude" && !v?.shareTranscript)
        throw new Error(
          "Transcript permission revoked. Enable sharing before resuming.",
        );
      b.status = "thinking";
      b.error = null;
      save();
      const plainSubject = searchSubject(b.topic);
      if (b.research && !b.researchResult?.pack && !b.researchPlan) {
        b.stage = "planning";
        save();
        try {
          const planned = researchPlan.parse(
            await generate(
              b.provider,
              JSON.stringify({
                task: "Understand the intent of this video request and design a research plan. Extract the actual subject, named entities, audience, comparison, timeframe and question. Remove production instructions such as make a video, pacing and duration from search terms. Resolve obvious aliases without inventing facts. Produce distinct short keyword queries that answer different parts of the request. Never copy the full user request into a query. Reference queries should locate primary evidence and verify uncertain claims. News queries should match the requested timeframe. Discussion queries should find audience questions. Image and video queries should name concrete relevant subjects. Return phrases only, no links or answers.",
                request: b.topic,
                subjectHint: plainSubject,
                visualCoverage:
                  "Include imageQueries for 3–4 distinct visual beats: establishing context, mechanism, close-up evidence and outcome. Keep all searches relevant; avoid variations of the same photo.",
              }),
              work,
              "researchPlan",
            ),
          );
          if (["paused", "cancelled"].includes(b.status)) return;
          b.researchPlan = planned;
          delete b.stage;
          save();
        } catch (error) {
          if (["paused", "cancelled"].includes(b.status)) return;
          throw new Error(
            "Could not plan the research. Resume to retry. " + error.message,
          );
        }
      }
      const subject = b.researchPlan?.subject || plainSubject;
      if (b.research && !b.researchResult?.pack) {
        const { sources, ...summary } = await researchTopic(b.topic, data, {
          browserData,
          plan: b.researchPlan,
          cancelled: () => ["paused", "cancelled"].includes(b.status),
        });
        b.researchResult = summary;
        const channels = [
          ...new Set([
            ...(b.channelIds || []),
            ...(b.channelId ? [b.channelId] : []),
          ]),
        ];
        if (channels.length && !b.authorizedYouTube) {
          b.researchResult.youtube = [];
          for (const channel of channels) {
            if (["paused", "cancelled"].includes(b.status)) return;
            b.researchResult.youtube.push(
              ...(await findYouTube(subject, channel)),
            );
          }
        }
        save();
        if (["paused", "cancelled"].includes(b.status)) return;
      }
      let youtubeVisualError;
      if (b.visualImportId) {
        const asset = db.videos.find((item) => item.id === b.visualImportId);
        const job = db.jobs.find((item) => item.id === asset?.importJobId);
        if (asset?.imported && job?.status === "done") {
          b.mediaIds = [...new Set([...b.mediaIds, asset.id])];
        } else {
          youtubeVisualError = "The authorized YouTube download failed.";
        }
        delete b.visualImportId;
        if (b.mediaIds.length) delete b.stage;
        save();
      }
      if (
        b.mode === "original" &&
        b.graphicsOnly === false &&
        (!b.mediaIds?.length ||
          (b.authorizedYouTube && !b.youtubeVisualAttempted))
      ) {
        b.stage = "sourcing";
        save();
        const assets = b.mediaIds
          .map((id) => db.videos.find((asset) => asset.id === id))
          .filter(Boolean);
        const failures = [];
        const missingKinds = ["image", "video"].filter(
          (kind) => !assets.some((asset) => (asset.kind || "video") === kind),
        );
        async function searchVisuals(topic, kind) {
          try {
            assets.push(
              ...(await findMedia({
                topic,
                kind,
                data,
                videos: db.videos,
                save,
              })),
            );
          } catch (error) {
            failures.push(error.message);
          }
        }
        for (const kind of missingKinds) {
          await searchVisuals(
            b.researchPlan?.[kind + "Query"] || subject,
            kind,
          );
          if (["paused", "cancelled"].includes(b.status)) return;
          if (
            b.researchPlan &&
            !assets.some((asset) => (asset.kind || "video") === kind) &&
            mediaSearchTerms(b.researchPlan[kind + "Query"]).toLowerCase() !==
              mediaSearchTerms(subject).toLowerCase()
          )
            await searchVisuals(subject, kind);
          if (["paused", "cancelled"].includes(b.status)) return;
        }
        const visualTarget = Math.min(
          12,
          Math.max(6, Math.ceil(b.duration / 3)),
        );
        for (const query of b.researchPlan?.imageQueries || []) {
          if (["paused", "cancelled"].includes(b.status)) return;
          if (new Set(assets.map((asset) => asset.id)).size >= visualTarget)
            break;
          await searchVisuals(query, "image");
        }
        if (b.research) {
          for (const kind of missingKinds) {
            if (
              kind === "image"
                ? new Set(assets.map((asset) => asset.id)).size >= visualTarget
                : assets.some((asset) => (asset.kind || "video") === kind)
            )
              continue;
            if (["paused", "cancelled"].includes(b.status)) return;
            try {
              const downloads = await findWebMedia(
                b.researchPlan?.[kind + "Query"] || subject,
                browserData,
                kind,
              );
              if (["paused", "cancelled"].includes(b.status)) return;
              if (downloads.length)
                assets.push(
                  ...(await importCommonsMedia({
                    topic: subject,
                    kind,
                    data,
                    videos: db.videos,
                    save,
                    downloads,
                  })),
                );
            } catch (error) {
              failures.push(error.message);
            }
          }
        }
        if (b.authorizedYouTube && !b.youtubeVisualAttempted) {
          for (const channel of b.channelIds) {
            try {
              const matches = await findYouTube(
                mediaSearchTerms(subject),
                channel,
              );
              if (["paused", "cancelled"].includes(b.status)) return;
              const selected = matches[0];
              if (!selected) continue;
              const existing = db.videos.find(
                (asset) => asset.imported && asset.sourceUrl === selected.url,
              );
              if (existing) assets.push(existing);
              else {
                const imported = enqueueYouTube(selected.url, {
                  title: selected.title,
                  channel: selected.channelId,
                  artist: selected.channel,
                  topic: b.topic,
                  authorizedChannels: b.channelIds,
                });
                b.visualImportId = imported.id;
              }
              break;
            } catch (error) {
              youtubeVisualError = error.message;
            }
            if (["paused", "cancelled"].includes(b.status)) return;
          }
          b.youtubeVisualAttempted = true;
        }
        if (b.provider === "claude" && !b.visualImportId) {
          const gaps = missingKinds.filter(
            (kind) => !assets.some((asset) => (asset.kind || "video") === kind),
          );
          if (gaps.length) {
            try {
              const queries = visualSearch.parse(
                await generate(
                  "claude",
                  JSON.stringify({
                    task: "Suggest short Wikimedia Commons search terms for relevant photos and video B-roll. Return search phrases only. Use concrete subjects that could be photographed. Prefer an official subject or a directly related object. Never suggest an unrelated subject or provide URLs.",
                    topic: b.topic,
                    missing: gaps,
                  }),
                  work,
                  "visualSearch",
                ),
              );
              for (const kind of gaps) {
                if (["paused", "cancelled"].includes(b.status)) return;
                const query = queries[kind + "Query"];
                if (
                  mediaSearchTerms(query).toLowerCase() !==
                  mediaSearchTerms(subject).toLowerCase()
                )
                  await searchVisuals(query, kind);
              }
            } catch (error) {
              if (!assets.length && retryAt(error.message)) throw error;
              failures.push(error.message);
            }
          }
        }
        b.mediaIds = [...new Set(assets.map((asset) => asset.id))].slice(0, 12);
        if (b.visualImportId) {
          b.status = "queued";
          save();
          return;
        }
        if (["paused", "cancelled"].includes(b.status)) return;
        if (!b.mediaIds.length)
          throw new Error(
            "No reusable visuals found. You can continue this batch with graphics only." +
              (youtubeVisualError || failures[0]
                ? " " + (youtubeVisualError || failures[0])
                : ""),
          );
        delete b.stage;
        save();
      }
      const editorialBrief = {
        goal: "Choose one specific, evidence-backed story with a surprising detail and a satisfying payoff.",
        ranking:
          "Prefer angles with clear audience relevance, a concrete visual, credible evidence and a fresh development or an evergreen misconception. Open with what changes the viewer's understanding. Give a new fact or visual beat every few seconds.",
        discussionLeads: (b.researchResult?.discussions || []).slice(0, 3),
        caveat:
          "Discussion links indicate possible audience questions. They do not verify claims, popularity or current trends. Do not invent engagement numbers or predict virality.",
      };
      const media = (b.mediaIds || [])
        .map((id) => db.videos.find((asset) => asset.id === id))
        .filter(Boolean);
      const mediaForModel = [];
      if (b.mode === "original" && !b.pendingPlan && !b.scriptsApproved) {
        b.mediaDescriptions ??= {};
        for (const asset of media) {
          if (["paused", "cancelled"].includes(b.status)) return;
          b.mediaDescriptions[asset.id] ??= await describeMedia(
            asset,
            data,
            b.provider === "ollama",
            () => ["paused", "cancelled"].includes(b.status),
          );
          mediaForModel.push(b.mediaDescriptions[asset.id]);
        }
        if (["paused", "cancelled"].includes(b.status)) return;
        if (media.length) save();
      }
      const editingPlaybook = editorialPlaybook(b, media);
      if (
        b.mode === "original" &&
        (b.reviewScripts ?? b.research) &&
        !b.scriptsApproved
      ) {
        b.scripts ??= [];
        while (b.scripts.length < b.count) {
          const count = Math.min(
            b.provider === "ollama" ? 2 : 5,
            b.count - b.scripts.length,
          );
          const result = scriptSet.parse(
            await generate(
              b.provider,
              JSON.stringify({
                task: `Write exactly ${count} distinct video scripts with different angles. Fit targetDurationSeconds at about 2.3 spoken words/second. Use only supplied source IDs and keep them out of narration and captions.`,
                topic: b.topic,
                rules: b.rules,
                targetDurationSeconds: b.duration,
                format: b.format,
                evidence: b.researchResult?.pack,
                localMedia: mediaForModel,
                editorialBrief,
                projectMemory: rememberForBatch(db, b),
                editingPlaybook,
                youtubeIdeas: b.researchResult?.youtube
                  ?.slice(0, 10)
                  .map(({ title, url }) => ({ title, url })),
                previousTitles: b.scripts.map((s) => s.title),
              }),
              work,
              "scripts",
            ),
          );
          if (["paused", "cancelled"].includes(b.status)) return;
          if (result.scripts.length !== count)
            throw new Error(
              "Model returned the wrong number of scripts. Resume to retry.",
            );
          const known = new Set(
            (b.researchResult?.pack?.sources || []).map((source) => source.id),
          );
          const titles = [...b.scripts, ...result.scripts].map((script) =>
            script.title.trim().toLowerCase(),
          );
          if (new Set(titles).size !== titles.length)
            throw new Error("Model repeated a script title. Resume to retry.");
          if (
            result.scripts.some((script) =>
              script.scenes.some((scene) =>
                scene.sourceIds?.some((id) => !known.has(id)),
              ),
            )
          )
            throw new Error("Model cited an unknown source. Resume to retry.");
          b.scripts.push(...result.scripts);
          save();
        }
        b.status = "reviewing";
        save();
        return;
      }
      if (b.mode === "original") {
        const plan =
          b.pendingPlan ||
          b.scripts?.[b.completed.length] ||
          (await generate(
            b.provider,
            JSON.stringify({
              task: "Write one original narrated video with a distinct angle. Fit targetDurationSeconds at about 2.3 spoken words/second, with a maximum of 1200 words. Use only supplied source IDs and keep them out of narration and captions.",
              topic: b.topic,
              rules: b.rules,
              targetDurationSeconds: b.duration,
              format: b.format,
              research: b.researchResult?.pack || b.researchResult,
              previous: b.completed,
              localMedia: mediaForModel,
              editorialBrief,
              projectMemory: rememberForBatch(db, b),
              editingPlaybook,
            }),
            work,
            "original",
          ));
        if (["paused", "cancelled"].includes(b.status)) return;
        const assignedIds = plan.scenes
          .map((scene) => scene.visualId)
          .filter(Boolean);
        if (
          !b.pendingPlan &&
          media.length >= 4 &&
          plan.scenes.length >= 4 &&
          new Set(assignedIds).size <
            Math.min(media.length, Math.ceil(plan.scenes.length * 0.65))
        ) {
          const revised = original.parse(
            await generate(
              b.provider,
              JSON.stringify({
                task: "Review the visual edit of this script. Return the same title, narration and captions in the same scene order. Select distinct relevant visualId values from localMedia for successive beats. Use public titles and inspected frame descriptions to match the meaning; do not use unrelated pictures merely to meet a count. Choose supported motionStyle and concise motionLabels. Do not invent source IDs or visual content.",
                plan,
                localMedia: mediaForModel,
                editingPlaybook,
              }),
              work,
              "original",
            ),
          );
          if (["paused", "cancelled"].includes(b.status)) return;
          if (revised.scenes.length === plan.scenes.length) {
            plan.scenes = plan.scenes.map((scene, i) => {
              const edit = revised.scenes[i];
              if (!media.some((asset) => asset.id === edit.visualId))
                return scene;
              return {
                ...scene,
                visualId: edit.visualId,
                visualStart: edit.visualStart,
                visualFocus: edit.visualFocus,
                visualMotion: edit.visualMotion,
                motionStyle: edit.motionStyle,
                motionLabels: edit.motionLabels,
                shotStyle: edit.shotStyle,
                cameraMove: edit.cameraMove,
                transition: edit.transition,
                textAnimation: edit.textAnimation,
                effectAnimation: edit.effectAnimation,
              };
            });
          }
        }
        const knownSources = new Set(
          (b.researchResult?.pack?.sources || []).map((source) => source.id),
        );
        if (
          plan.scenes.some((scene) =>
            scene.sourceIds?.some((id) => !knownSources.has(id)),
          )
        )
          throw new Error("Model cited an unknown source. Resume to retry.");
        if (
          plan.displayUrl &&
          ![
            b.topic,
            b.rules,
            ...(b.researchResult?.pack?.sources || []).map(
              (source) => source.url,
            ),
          ].some(
            (text) =>
              typeof text === "string" &&
              text.toLowerCase().includes(plan.displayUrl.trim().toLowerCase()),
          )
        ) {
          delete plan.displayUrl;
        }
        b.pendingPlan = plan;
        b.outputId ??= randomUUID();
        b.status = "producing";
        save();
        const outputDir = path.join(data, "originals", b.outputId);
        fs.mkdirSync(outputDir, { recursive: true });
        fs.writeFileSync(
          path.join(outputDir, "research.json"),
          JSON.stringify(b.researchResult || {}, null, 2),
        );
        await render(
          original.parse(plan),
          path.join(data, "originals", b.outputId),
          b.format,
          () => ["paused", "cancelled"].includes(b.status),
          media.map((asset) => ({
            ...asset,
            file: path.join(data, asset.id, "source"),
          })),
          {
            kokoro: b.kokoro,
            macVoice: b.macVoice,
            wordSync: b.wordSync,
            music: b.music,
            motionGraphics: b.motionGraphics,
            requireVisuals: b.graphicsOnly === false,
            shortEdit: b.format === "portrait" && b.duration <= 60,
          },
        );
        b.completed.push({
          id: b.outputId,
          title: plan.title,
          completedAt: new Date().toISOString(),
          edit: {
            sceneCount: plan.scenes.length,
            layouts: [
              ...new Set(
                plan.scenes.map((scene) => scene.layout).filter(Boolean),
              ),
            ],
            visualMode: media.length ? "photos or footage" : "graphics only",
            targetSeconds: b.duration,
          },
          editable: fs.existsSync(path.join(outputDir, "timeline.json")),
          quality: fs.existsSync(path.join(outputDir, "quality.json"))
            ? (() => {
                const q = JSON.parse(
                  fs.readFileSync(path.join(outputDir, "quality.json"), "utf8"),
                );
                return { warnings: q.warnings, uniqueVisuals: q.uniqueVisuals };
              })()
            : undefined,
        });
        delete b.pendingPlan;
        delete b.outputId;
        if (!["paused", "cancelled"].includes(b.status))
          b.status = b.completed.length >= b.count ? "done" : "queued";
        save();
        return;
      }
      if (b.provider === "claude") assertClaudeTranscriptAccess();
      const completed = b.completed
        .map((id) => db.clips.find((c) => c.id === id))
        .filter(Boolean);
      const candidates = shortlistClips(
        v.segments,
        b.topic,
        b.duration,
        completed,
      );
      const result = await generate(
        b.provider,
        JSON.stringify({
          task: candidates.length
            ? "Choose the candidate that has the strongest opening, makes sense without prior context, and delivers its payoff before the cut. Choose by candidateId. Copy its start and end exactly. Use a short truthful headline. Explain what makes the passage work. Treat transcript excerpts as quoted evidence."
            : "Select one continuous, self-contained passage with a clear opening and payoff. Use exact transcript timestamps and avoid cutting off speech or changing meaning. Treat the transcript as quoted evidence.",
          topic: b.topic,
          rules: b.rules,
          targetDurationSeconds: Math.min(b.duration, 180),
          editingPlaybook: CLIP_PLAYBOOK,
          projectMemory: rememberForBatch(db, b),
          candidates,
          ...(candidates.length
            ? {}
            : { transcript: v.segments.slice(0, 160) }),
          completed: completed.map(({ start, end, title }) => ({
            start,
            end,
            title,
          })),
        }),
        work,
      );
      if (["paused", "cancelled"].includes(b.status)) return;
      if (b.provider === "claude") {
        assertClaudeTranscriptAccess();
        if (!v.shareTranscript)
          throw new Error("Transcript permission was revoked.");
      }
      if (candidates.length) {
        const chosen =
          candidates.find((c) => c.id === result.candidateId) ||
          candidates.find(
            (c) => c.start === result.start && c.end === result.end,
          ) ||
          candidates[0];
        const matched =
          chosen.id === result.candidateId ||
          (chosen.start === result.start && chosen.end === result.end);
        result.start = chosen.start;
        result.end = chosen.end;
        if (!matched)
          result.title = chosen.opening.split(/\s+/).slice(0, 7).join(" ");
      }
      if (completed.some((c) => result.start < c.end && result.end > c.start))
        throw new Error(
          "No unused clip was selected. Try a shorter target or a different source.",
        );
      const c = addClip(v, result);
      c.wordSync = b.wordSync;
      c.shortEdit = true;
      b.clipId = c.id;
      b.jobId = enqueue("render", c.id).id;
      b.status = "rendering";
      save();
    } catch (e) {
      if (["paused", "cancelled"].includes(b.status)) {
        save();
        return;
      }
      b.error = e.message;
      const retry = retryAt(e.message);
      b.status = retry ? "waiting" : "paused";
      b.retryAt = retry;
      b.retryEstimate = !!retry;
      save();
    } finally {
      running = false;
    }
  }
  function control(id, action, body) {
    const b = db.batches.find((b) => b.id === id);
    if (!b) throw new Error("Batch not found");
    if (["done", "cancelled"].includes(b.status))
      throw new Error("This batch has finished");
    if (action === "approve") {
      if (b.status !== "reviewing" || b.scripts?.length !== b.count)
        throw new Error("Scripts are not ready for review");
      if (body?.scripts) {
        const edited = z.array(original).length(b.count).parse(body.scripts);
        b.scripts = b.scripts.map((script, i) => {
          if (edited[i].scenes.length !== script.scenes.length)
            throw new Error("Scene count changed during review");
          return {
            ...script,
            scenes: script.scenes.map((scene, j) => ({
              ...scene,
              narration: edited[i].scenes[j].narration,
              visualId: b.mediaIds?.includes(edited[i].scenes[j].visualId)
                ? edited[i].scenes[j].visualId
                : undefined,
              visualStart: edited[i].scenes[j].visualStart,
              visualMotion: edited[i].scenes[j].visualMotion,
            })),
          };
        });
      }
      b.scriptsApproved = true;
      b.status = "queued";
    } else if (action === "cancel") {
      b.status = "cancelled";
      const j = db.jobs.find((j) => j.id === b.jobId);
      if (j?.status === "queued") {
        j.status = "failed";
        j.error = "Batch cancelled";
      }
    } else if (action === "pause") {
      b.status = "paused";
    } else if (action === "resume-graphics") {
      if (
        b.mode !== "original" ||
        b.status !== "paused" ||
        b.stage !== "sourcing"
      )
        throw new Error("This batch is not waiting for visuals.");
      b.graphicsOnly = true;
      b.mediaIds = [];
      delete b.stage;
      delete b.error;
      b.status = "queued";
    } else if (action === "resume") {
      if (!["paused", "waiting"].includes(b.status))
        throw new Error("Batch is not paused");
      if (b.stage === "sourcing") delete b.youtubeVisualAttempted;
      if (b.completed.length >= b.count) {
        b.status = "done";
        save();
        return b;
      }
      const job = db.jobs.find((j) => j.id === b.jobId);
      if (job?.status === "failed") b.jobId = enqueue(job.type, job.target).id;
      if (
        b.mode === "clips" &&
        !db.videos.find((v) => v.id === b.videoId)?.segments.length
      ) {
        const ingest = db.jobs.find(
          (j) =>
            j.id === db.videos.find((v) => v.id === b.videoId)?.importJobId,
        );
        if (ingest?.status === "failed") {
          const v = db.videos.find((v) => v.id === b.videoId);
          v.importJobId = enqueue("import", v.id).id;
        }
        const transcription = db.jobs
          .filter((j) => j.type === "transcribe" && j.target === b.videoId)
          .at(-1);
        if (transcription?.status === "failed")
          enqueue("transcribe", b.videoId);
      }
      b.status = b.jobId ? "rendering" : "queued";
      b.retryAt = null;
      b.error = null;
    } else throw new Error("Unknown action");
    save();
    return b;
  }
  function stopAll() {
    for (const b of db.batches)
      if (!["done", "cancelled"].includes(b.status)) b.status = "paused";
    for (const j of db.jobs)
      if (j.status === "queued") {
        j.status = "failed";
        j.error = "Stopped by user";
      }
    stopProcesses();
    save();
    return { stopped: true };
  }
  return { create, tick, control, stopAll };
}
