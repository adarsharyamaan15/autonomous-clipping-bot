import fs from "node:fs";
import path from "node:path";
import { run } from "./core.mjs";

export function auditPlan(plan, timeline, requireVisuals = false) {
  const warnings = [];
  if (timeline.scenes.some((s) => s.narrationFallback))
    warnings.push(
      "Kokoro was unavailable or failed. The entire video uses the macOS voice for consistency.",
    );
  const ids = timeline.scenes.map((s) => s.visualId).filter(Boolean);
  if (requireVisuals && ids.length < timeline.scenes.length)
    warnings.push("Some scenes have no source visual.");
  const unique = new Set(ids).size;
  if (ids.length >= 4 && unique < Math.ceil(ids.length * 0.65))
    warnings.push(
      `${unique} different visuals cover ${ids.length} scenes. More relevant assets would improve variety.`,
    );
  timeline.scenes.forEach((s, i) => {
    if (
      i &&
      s.visualKind === "image" &&
      s.visualId &&
      s.visualId === timeline.scenes[i - 1].visualId
    )
      warnings.push(`Scenes ${i} and ${i + 1} repeat the same still.`);
    if (s.renderWarning) warnings.push(`Scene ${i + 1}: ${s.renderWarning}`);
    if (s.captionTiming === "estimated phrases")
      warnings.push(
        `Scene ${i + 1} uses exact script text with approximate phrase timing; word alignment was unavailable or disabled.`,
      );
    if (plan.scenes[i].caption.length > 100)
      warnings.push(`Scene ${i + 1} has a long headline.`);
    if (
      plan.scenes[i].motionStyle === "diagram" &&
      !plan.scenes[i].motionLabels?.length
    )
      warnings.push(`Scene ${i + 1} requests a diagram without labels.`);
  });
  return {
    uniqueVisuals: unique,
    sceneCount: timeline.scenes.length,
    warnings,
  };
}

// Measure motion over time, as in reference-based animation review. This is a
// technical activity measurement, not an aesthetic/virality score.
export async function measureActivity(file, dir, { seconds = 60 } = {}) {
  const raw = path.join(dir, "activity.gray");
  try {
    await run(
      "ffmpeg",
      [
        "-y",
        "-v",
        "error",
        "-i",
        file,
        "-t",
        String(Math.min(120, seconds)),
        "-vf",
        "fps=3,scale=160:90",
        "-pix_fmt",
        "gray",
        "-f",
        "rawvideo",
        raw,
      ],
      { timeout: 120000 },
    );
    const bytes = fs.readFileSync(raw),
      size = 160 * 90,
      curve = [];
    for (let frame = 1; frame < Math.floor(bytes.length / size); frame++) {
      let diff = 0;
      for (let p = 0; p < size; p++)
        diff += Math.abs(
          bytes[frame * size + p] - bytes[(frame - 1) * size + p],
        );
      curve.push({
        time: frame / 3,
        change: Math.round((diff / size / 255) * 10000) / 10000,
      });
    }
    return curve;
  } finally {
    fs.rmSync(raw, { force: true });
  }
}

export async function auditVideo(
  dir,
  plan,
  timeline,
  { requireVisuals = false, cancelled = () => false } = {},
) {
  if (cancelled()) throw new Error("Stopped by user");
  const report = auditPlan(plan, timeline, requireVisuals);
  const probe = JSON.parse(
    await run("ffprobe", [
      "-v",
      "error",
      "-show_streams",
      "-show_format",
      "-of",
      "json",
      path.join(dir, "output.mp4"),
    ]),
  );
  const v = probe.streams.find((s) => s.codec_type === "video"),
    a = probe.streams.find((s) => s.codec_type === "audio");
  const expected = timeline.scenes.reduce((sum, s) => sum + s.duration, 0),
    actual = Number(probe.format.duration);
  if (
    !v ||
    !a ||
    v.width !== timeline.width ||
    v.height !== timeline.height ||
    !Number.isFinite(actual) ||
    Math.abs(actual - expected) > 0.5
  )
    throw new Error(
      "Rendered video failed validation: dimensions, audio or duration do not match its timeline.",
    );
  report.technical = {
    width: v.width,
    height: v.height,
    duration: actual,
    audio: true,
  };
  const qa = path.join(dir, "qa");
  fs.mkdirSync(qa, { recursive: true });
  try {
    for (const [i, s] of timeline.scenes.entries()) {
      if (cancelled()) throw new Error("Stopped by user");
      await run(
        "ffmpeg",
        [
          "-y",
          "-v",
          "error",
          "-ss",
          String((s.start || 0) + Math.min(s.duration * 0.5, 1.3)),
          "-i",
          path.join(dir, "output.mp4"),
          "-frames:v",
          "1",
          "-vf",
          "scale=270:-2",
          path.join(qa, `scene-${String(i).padStart(2, "0")}.jpg`),
        ],
        { timeout: 30000 },
      );
    }
    await run(
      "ffmpeg",
      [
        "-y",
        "-v",
        "error",
        "-i",
        path.join(qa, "scene-%02d.jpg"),
        "-vf",
        `tile=3x${Math.ceil(timeline.scenes.length / 3)}:padding=8:margin=8:color=0x151719`,
        "-frames:v",
        "1",
        path.join(qa, "contact-sheet.jpg"),
      ],
      { timeout: 30000 },
    );
    report.activity = await measureActivity(path.join(dir, "output.mp4"), qa, {
      seconds: actual,
    });
    report.lowActivityScenes = timeline.scenes.flatMap((s, i) => {
      const inside = report.activity.filter(
        (f) => f.time > s.start + 0.5 && f.time < s.start + s.duration - 0.2,
      );
      return inside.length >= 3 && inside.every((f) => f.change < 0.002)
        ? [i + 1]
        : [];
    });
    if (report.lowActivityScenes.length)
      report.warnings.push(
        `Little visible movement in scenes ${report.lowActivityScenes.join(", ")}. Review intentional holds.`,
      );
    const loudness = await run(
      "ffmpeg",
      [
        "-v",
        "info",
        "-i",
        path.join(dir, "output.mp4"),
        "-af",
        "astats=metadata=1:reset=0,ametadata=print:file=audio-stats.txt",
        "-f",
        "null",
        "-",
      ],
      { cwd: qa, timeout: 120000 },
    );
    void loudness;
    const stats = fs.readFileSync(path.join(qa, "audio-stats.txt"), "utf8");
    const peaks = [...stats.matchAll(/Overall.Peak_level=([-\d.]+)/g)].map(
      (m) => Number(m[1]),
    );
    report.audio = { peakDb: peaks.length ? Math.max(...peaks) : null };
    if (report.audio.peakDb !== null && report.audio.peakDb >= 0)
      report.warnings.push(
        "Audio reaches full scale; review possible clipping.",
      );
    fs.rmSync(path.join(qa, "audio-stats.txt"), { force: true });
  } catch (error) {
    if (cancelled()) throw error;
    report.warnings.push(
      `Additional quality checks incomplete: ${error.message.slice(0, 180)}`,
    );
  }
  report.note =
    "Technical checks and review aids only. These do not certify factual accuracy, image relevance or audience engagement.";
  fs.writeFileSync(
    path.join(dir, "quality.json"),
    JSON.stringify(report, null, 2),
  );
  return report;
}
