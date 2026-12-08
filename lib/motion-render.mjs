import { TRANSITION_FILTERS } from "./motion-catalog.mjs";
import fs from "node:fs";
import path from "node:path";
import {
  CANVAS,
  cropToFrame,
  MOTION_FPS,
  motionAss,
  motionFilter,
  motionFrame,
} from "./motion.mjs";
import { mixMotionAudio } from "./motion-audio.mjs";
import { run } from "./core.mjs";
import { renderBrowserScene } from "./motion-browser.mjs";

export async function renderMotionScene(
  dir,
  plan,
  timeline,
  scene,
  visual,
  cancelled = () => false,
) {
  if (scene.renderer === "motion") {
    try {
      await renderBrowserScene(dir, plan, timeline, scene, visual, cancelled);
      return;
    } catch (error) {
      if (cancelled()) throw error;
      scene.renderer = "classic";
      scene.renderWarning = `Motion renderer unavailable; used classic rendering. ${error.message.slice(0, 250)}`;
    }
  }
  const { width, height } = timeline;
  const {
    index,
    duration,
    head,
    visualStart,
    visualKind,
    visualMotion,
    visualFocus,
    words,
    segments,
    wordHighlights,
    cueAt,
  } = scene;
  const fullBleed = !!visual && scene.shortEdit && height > width;
  const focus = Number.isFinite(visualFocus)
    ? Math.max(0, Math.min(1, visualFocus))
    : 0.5;
  const { caption } = plan.scenes[index];
  const ass = `scene${index}.ass`;
  fs.writeFileSync(
    path.join(dir, ass),
    motionAss({
      width,
      height,
      duration,
      headline: caption,
      layout: plan.scenes[index].layout,
      brand: plan.brand || plan.title,
      tagline: plan.tagline,
      cta: plan.cta,
      displayUrl: plan.displayUrl,
      act: index,
      final: index === plan.scenes.length - 1,
      media: !!visual,
      segments,
      words: wordHighlights ? words : [],
      cueAt,
      fullBleed,
      immediateHook: scene.shortEdit && index === 0,
    }),
  );
  const input = visual
    ? [
        ...(visualKind === "video" ? ["-ss", String(visualStart || 0)] : []),
        "-i",
        visual,
      ]
    : [
        "-f",
        "lavfi",
        "-i",
        `color=c=${CANVAS}:s=${width}x${height}:r=${MOTION_FPS}`,
      ];
  const stillMotion =
    visual && visualKind === "image" && visualMotion && visualMotion !== "hold";
  const frames = Math.ceil(duration * MOTION_FPS);
  const card = fullBleed
    ? { x: 0, y: 0, w: width, h: height }
    : motionFrame(width, height);
  const zoom =
    visualMotion === "pull" ? `1.14-0.14*on/${frames}` : `1+0.14*on/${frames}`;
  const pad = fullBleed
    ? ""
    : `pad=${width}:${height}:${card.x}:${card.y}:${CANVAS},`;
  const filter = stillMotion
    ? `${cropToFrame(card.w * 2, card.h * 2, focus)},zoompan=z='${zoom}':x='(iw-iw/zoom)*${focus}':y='ih/2-ih/zoom/2':d=${frames}:s=${card.w}x${card.h}:fps=${MOTION_FPS},${pad}${motionFilter(width, height, false, duration, ass)}`
    : visual
      ? `${cropToFrame(card.w, card.h, focus)},${pad}${motionFilter(width, height, false, duration, ass, true)}`
      : motionFilter(width, height, false, duration, ass);
  await run(
    "ffmpeg",
    [
      "-y",
      ...input,
      "-i",
      `voice${index}.wav`,
      "-t",
      String(duration),
      "-map",
      "0:v:0",
      "-map",
      "1:a:0",
      "-vf",
      filter,
      "-af",
      `adelay=${Math.round(head * 1000)}:all=1,highpass=f=90,acompressor=threshold=0.125:ratio=2,apad`,
      "-ar",
      "48000",
      "-r",
      String(MOTION_FPS),
      "-c:v",
      "libx264",
      "-preset",
      "veryfast",
      "-pix_fmt",
      "yuv420p",
      "-c:a",
      "aac",
      `scene${index}.mp4`,
    ],
    { cwd: dir },
  );
}

export async function assembleMotion(dir, scenes, music = true) {
  const files = [];
  const transitions = TRANSITION_FILTERS;
  for (const [index, scene] of scenes.entries()) {
    const original = `scene${scene.index}.mp4`,
      type = transitions[scene.transition];
    if (index === 0 || !type) {
      files.push(original);
      continue;
    }
    const duration = Math.min(
      0.24,
      scene.duration / 4,
      scenes[index - 1].duration / 4,
    );
    const rendered = `transition${scene.index}.mp4`;
    // Composite the outgoing tail over the incoming opening. The incoming
    // narration starts at its original time; no speech is shortened or overlapped.
    await run(
      "ffmpeg",
      [
        "-y",
        "-v",
        "error",
        "-sseof",
        String(-duration),
        "-i",
        `scene${scenes[index - 1].index}.mp4`,
        "-i",
        original,
        "-filter_complex_threads",
        "1",
        "-filter_complex",
        `[0:v]settb=AVTB,setpts=PTS-STARTPTS,fps=60,tpad=stop_mode=clone:stop_duration=0.1,trim=duration=${duration}[out];[1:v]settb=AVTB,setpts=PTS-STARTPTS,fps=60[in];[out][in]xfade=transition=${type}:duration=${duration}:offset=0,format=yuv420p[v]`,
        "-map",
        "[v]",
        "-map",
        "1:a",
        "-t",
        String(scene.duration),
        "-c:v",
        "libx264",
        "-preset",
        "veryfast",
        "-c:a",
        "copy",
        rendered,
      ],
      { cwd: dir },
    );
    files.push(rendered);
  }
  fs.writeFileSync(
    path.join(dir, "concat.txt"),
    files.map((file) => `file '${file}'`).join("\n"),
  );
  await run(
    "ffmpeg",
    [
      "-y",
      "-f",
      "concat",
      "-safe",
      "1",
      "-i",
      "concat.txt",
      "-c",
      "copy",
      "-movflags",
      "+faststart",
      "picture-and-voice.mp4",
    ],
    { cwd: dir },
  );
  const starts = [],
    cues = [];
  let duration = 0;
  for (const scene of scenes) {
    starts.push(duration);
    cues.push(duration + (scene.cueAt || 0));
    duration += scene.duration;
  }
  if (music)
    await mixMotionAudio(
      dir,
      duration,
      starts,
      cues,
      scenes.map((s) => s.motionStyle),
      scenes.map((s) => s.transition),
    );
  else
    await run(
      "ffmpeg",
      [
        "-y",
        "-i",
        "picture-and-voice.mp4",
        "-c:v",
        "copy",
        "-af",
        "loudnorm=I=-14:TP=-1.8:LRA=11",
        "-c:a",
        "aac",
        "-b:a",
        "256k",
        "-ar",
        "48000",
        "-movflags",
        "+faststart",
        "output.partial.mp4",
      ],
      { cwd: dir },
    );
  fs.renameSync(
    path.join(dir, "output.partial.mp4"),
    path.join(dir, "output.mp4"),
  );
}
