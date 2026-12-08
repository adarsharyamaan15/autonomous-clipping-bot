import { selectMotionPresets } from "./motion-catalog.mjs";
import {
  narrationTiming,
  headlineCue,
  phraseCaptions,
} from "./word-timing.mjs";
import { narrate } from "./local-tools.mjs";
import { MOTION_FPS, prepareMotionFonts } from "./motion.mjs";
import { renderMotionScene, assembleMotion } from "./motion-render.mjs";
import fs from "node:fs";
import path from "node:path";
import { run } from "./core.mjs";
import { auditVideo } from "./video-quality.mjs";
export async function renderOriginal(
  plan,
  dir,
  format,
  cancelled = () => false,
  media = [],
  {
    kokoro = true,
    macVoice = "Samantha",
    wordSync = true,
    music = true,
    requireVisuals = false,
    shortEdit = false,
    motionGraphics = true,
  } = {},
) {
  if (requireVisuals && !media.length)
    throw new Error("This video needs at least one image or video.");
  const assignment = plan.scenes.map(
    (scene, i) =>
      media.find((asset) => asset.id === scene.visualId) ||
      media[i % media.length],
  );
  if (requireVisuals && assignment.length > 1) {
    for (const kind of ["image", "video"]) {
      const available = media.find((asset) => (asset.kind || "video") === kind);
      if (
        !available ||
        assignment.some((asset) => (asset?.kind || "video") === kind)
      )
        continue;
      const slot = plan.scenes.findIndex(
        (scene, index) =>
          index > 0 && !media.some((asset) => asset.id === scene.visualId),
      );
      if (slot !== -1) assignment[slot] = available;
    }
  }
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, "plan.json"), JSON.stringify(plan, null, 2));
  const wide = format === "landscape";
  const width = wide ? 1920 : 1080,
    height = wide ? 1080 : 1920;
  prepareMotionFonts(dir);
  const credits = [];
  const timeline = [];
  let totalDuration = 0;
  let useKokoro = kokoro;
  const voices = [];
  for (let i = 0; i < plan.scenes.length; i++) {
    if (cancelled()) throw new Error("Stopped by user");
    fs.writeFileSync(
      path.join(dir, `speech${i}.txt`),
      plan.scenes[i].narration,
    );
    voices[i] = await narrate(
      `speech${i}.txt`,
      `voice${i}.wav`,
      dir,
      useKokoro,
      cancelled,
      macVoice,
    );
    if (voices[i] === "macOS" && useKokoro) {
      useKokoro = false;
      // Avoid a narrator change mid-film if the preferred local voice fails.
      for (let previous = 0; previous < i; previous++)
        voices[previous] = await narrate(
          `speech${previous}.txt`,
          `voice${previous}.wav`,
          dir,
          false,
          cancelled,
          macVoice,
        );
    }
  }
  for (let i = 0; i < plan.scenes.length; i++) {
    if (cancelled()) throw new Error("Stopped by user");
    const scene = plan.scenes[i],
      voice = `voice${i}.wav`,
      engine = voices[i];
    const speechDuration = Number(
      await run(
        "ffprobe",
        [
          "-v",
          "error",
          "-show_entries",
          "format=duration",
          "-of",
          "default=nw=1:nk=1",
          voice,
        ],
        { cwd: dir },
      ),
    );
    if (!Number.isFinite(speechDuration) || speechDuration <= 0)
      throw new Error(
        `${engine} returned no audio. Check the local voice installation and try again.`,
      );
    const final = i === plan.scenes.length - 1;
    const head = i === 0 ? 0.25 : 0.08;
    const duration =
      Math.ceil(
        (head +
          speechDuration +
          (final ? (shortEdit ? 0.6 : 2) : shortEdit ? 0.1 : 0.29)) *
          MOTION_FPS,
      ) / MOTION_FPS;
    const sceneStart = totalDuration;
    totalDuration += duration;
    const local = assignment[i];
    const video = local && local.kind !== "image";
    if (local)
      credits.push({
        scene: i,
        localMediaId: local.id,
        kind: local.kind || "video",
        ...local.credit,
      });
    if (cancelled()) throw new Error("Stopped by user");
    let segments = phraseCaptions(scene.narration, head, speechDuration + head);
    let words = [],
      complete = false;
    if (process.env.WHISPER_MODEL) {
      await run(
        "ffmpeg",
        ["-y", "-i", voice, "-ar", "16000", "-ac", "1", `align${i}.wav`],
        { cwd: dir },
      );
      await run(
        process.env.WHISPER_BIN || "whisper-cli",
        [
          "-m",
          process.env.WHISPER_MODEL,
          "-f",
          `align${i}.wav`,
          "-ojf",
          "-ng",
          "-of",
          `timing${i}`,
          "-l",
          "auto",
        ],
        { cwd: dir },
      );
      const timing = narrationTiming(
        JSON.parse(fs.readFileSync(path.join(dir, `timing${i}.json`), "utf8")),
        scene.narration,
        head,
      );
      words = wordSync ? timing.words : [];
      complete = wordSync && timing.complete;
      // Keep approved words; uncertain recognition must not rewrite the script.
      fs.rmSync(path.join(dir, `align${i}.wav`), { force: true });
    }
    const cueAt = Math.min(
      Math.max(0, duration - 0.65),
      i === 0 && shortEdit
        ? 0
        : headlineCue(
            scene.cueWord || scene.caption,
            words,
            head,
            scene.cueWord ? 1 : 4,
          ),
    );
    const start = video
      ? Math.max(
          0,
          Math.min(
            (local.id === scene.visualId ? scene.visualStart : undefined) ?? 0,
            local.duration - Math.min(duration, local.duration),
          ),
        )
      : 0;
    const timedScene = {
      index: i,
      renderer: motionGraphics ? "motion" : "classic",
      motionStyle: scene.motionStyle || (local ? "editorial" : "kinetic"),
      start: sceneStart,
      duration,
      head,
      engine,
      voiceName: engine === "macOS" ? macVoice : "Kokoro",
      ...selectMotionPresets(scene, i, {seed: path.basename(dir), kind: local?.kind, previous: timeline.at(-1)}),
      ...(!motionGraphics ? {transition: "cut"} : {}),
      narrationFallback: kokoro && engine === "macOS",
      visualId: local?.id,
      visualStart: start,
      visualFocus:
        local && local.id === scene.visualId ? scene.visualFocus : undefined,
      shortEdit,
      visualMotion: scene.visualMotion || (i % 2 ? "pull" : "push"),
      visualKind: local?.kind || (local ? "video" : undefined),
      words,
      segments,
      wordHighlights: complete,
      captionTiming: complete ? "aligned words" : "estimated phrases",
      cueAt,
    };
    timeline.push(timedScene);
    await renderMotionScene(
      dir,
      plan,
      { width, height },
      timedScene,
      local?.file,
      cancelled,
    );
  }
  if (cancelled()) throw new Error("Stopped by user");
  await assembleMotion(dir, timeline, music);
  await auditVideo(
    dir,
    plan,
    { width, height, scenes: timeline },
    { requireVisuals, cancelled },
  );
  fs.writeFileSync(
    path.join(dir, "timeline.json"),
    JSON.stringify(
      { version: 1, width, height, fps: MOTION_FPS, music, scenes: timeline },
      null,
      2,
    ),
  );
  fs.writeFileSync(
    path.join(dir, "credits.json"),
    JSON.stringify(credits, null, 2),
  );
  try {
    await run(
      "ffmpeg",
      [
        "-y",
        "-i",
        "output.mp4",
        "-frames:v",
        "1",
        "-vf",
        "scale=480:-2",
        "cover.jpg",
      ],
      { cwd: dir, timeout: 60000 },
    );
  } catch {}
  return credits;
}
