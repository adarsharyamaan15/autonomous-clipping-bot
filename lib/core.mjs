import { activeProcesses } from "./processes.mjs";
import { spawn } from "node:child_process";
export function run(bin, args, { cwd, timeout = 7200000 } = {}) {
  return new Promise((resolve, reject) => {
    let out = "",
      err = "";
    const p = spawn(bin, args, {
      cwd,
      env: Object.fromEntries(
        ["HOME", "PATH", "TMPDIR", "LANG"]
          .filter((k) => process.env[k])
          .map((k) => [k, process.env[k]]),
      ),
      stdio: ["ignore", "pipe", "pipe"],
    });
    activeProcesses.add(p);
    p.on("close", () => activeProcesses.delete(p));
    p.on("error", () => activeProcesses.delete(p));
    let timedOut = false;
    const timer = setTimeout(() => {
      timedOut = p.kill("SIGKILL");
    }, timeout);
    p.stdout.on("data", (d) => (out = (out + d).slice(-4000000)));
    p.stderr.on("data", (d) => (err = (err + d).slice(-8000)));
    p.on("error", (e) => {
      clearTimeout(timer);
      reject(e);
    });
    p.on("close", (code, signal) => {
      clearTimeout(timer);
      if (code === 0) return resolve(out);
      const status = timedOut
        ? `timed out after ${Math.ceil(timeout / 1000)}s`
        : signal
          ? `stopped by ${signal}`
          : `exit code ${code}`;
      const details = err.trim().slice(-1600);
      reject(
        new Error(`${bin} failed (${status})${details ? ": " + details : ""}`),
      );
    });
  });
}
export function validateClip(video, clip) {
  const { start, end, title } = clip;
  if (
    !Number.isFinite(start) ||
    !Number.isFinite(end) ||
    start < 0 ||
    end > video.duration ||
    end <= start ||
    end - start > 180
  )
    throw new Error(
      "Choose a valid interval of up to 180 seconds within the video.",
    );
  return { start, end, title: String(title || "Untitled clip").slice(0, 120) };
}
export function segmentsFromWhisper(json) {
  return (json.transcription || [])
    .map((s) => ({
      start: s.offsets.from / 1000,
      end: s.offsets.to / 1000,
      text: s.text.trim(),
    }))
    .filter((s) => Number.isFinite(s.start) && s.end > s.start && s.text);
}
function stamp(n) {
  const cs = Math.round(Math.max(0, n) * 100);
  return `${Math.floor(cs / 360000)}:${String(Math.floor(cs / 6000) % 60).padStart(2, "0")}:${String(Math.floor(cs / 100) % 60).padStart(2, "0")}.${String(cs % 100).padStart(2, "0")}`;
}
export function captions(segments, start, end) {
  const header =
    "[Script Info]\nScriptType: v4.00+\nPlayResX: 1080\nPlayResY: 1920\n[V4+ Styles]\nFormat: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding\nStyle: Default,Arial,64,&H00FFFFFF,&H000000FF,&H00000000,&H80000000,-1,0,0,0,100,100,0,0,1,4,1,2,80,80,240,1\n[Events]\nFormat: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text\n";
  return (
    header +
    segments
      .filter((s) => s.end > start && s.start < end)
      .map(
        (s) =>
          `Dialogue: 0,${stamp(Math.max(s.start, start) - start)},${stamp(Math.min(s.end, end) - start)},Default,,0,0,0,,${s.text.replace(/[{}\\\r\n]/g, " ")}`,
      )
      .join("\n")
  );
}
