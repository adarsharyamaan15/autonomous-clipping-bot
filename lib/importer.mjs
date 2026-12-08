import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { run } from "./core.mjs";
export function canonicalYouTubeUrl(value) {
  let url;
  try {
    url = new URL(value);
  } catch {
    throw new Error("Enter a valid YouTube video link");
  }
  if (url.protocol !== "https:" || url.username || url.password || url.port)
    throw new Error("Use a public HTTPS YouTube video link");
  let id;
  if (url.hostname === "youtu.be") id = url.pathname.slice(1);
  else if (
    ["youtube.com", "www.youtube.com", "m.youtube.com"].includes(url.hostname)
  ) {
    if (url.pathname === "/watch") id = url.searchParams.get("v");
    else if (/^\/(shorts|live)\//.test(url.pathname))
      id = url.pathname.split("/")[2];
  }
  if (!/^[A-Za-z0-9_-]{11}$/.test(id || ""))
    throw new Error("Use a single video link, not a channel or playlist");
  return "https://www.youtube.com/watch?v=" + id;
}
export async function importYouTube(video, dir) {
  const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
  await run(
    process.env.YTDLP_BIN ||
      (fs.existsSync(path.join(root, ".media-tools/bin/yt-dlp"))
        ? path.join(root, ".media-tools/bin/yt-dlp")
        : "yt-dlp"),
    [
      "--ignore-config",
      "--no-plugin-dirs",
      "--no-remote-components",
      "--js-runtimes",
      "node",
      "--no-playlist",
      "--no-cookies",
      "--no-cookies-from-browser",
      "--no-cache-dir",
      "--no-progress",
      "--retries",
      "2",
      "--fragment-retries",
      "2",
      "--socket-timeout",
      "20",
      "--max-filesize",
      "2G",
      "--match-filter",
      "duration <= 7200 & !is_live",
      "-f",
      "bv*[height<=1080]+ba/b[height<=1080]",
      "--merge-output-format",
      "mp4",
      "--remux-video",
      "mp4",
      "--write-info-json",
      "-o",
      "source.%(ext)s",
      "--",
      canonicalYouTubeUrl(video.sourceUrl),
    ],
    { cwd: dir, timeout: 1800000 },
  );
  const source = path.join(dir, "source.mp4");
  if (!fs.existsSync(source))
    throw new Error(
      "No video was downloaded. The source may require sign-in, exceed limits, or disallow access.",
    );
  fs.renameSync(source, path.join(dir, "source"));
  const probe = JSON.parse(
    await run(
      "ffprobe",
      ["-v", "error", "-show_streams", "-show_format", "-of", "json", "source"],
      { cwd: dir, timeout: 60000 },
    ),
  );
  const stream = probe.streams.find((s) => s.codec_type === "video"),
    duration = Number(probe.format.duration);
  if (!stream || !Number.isFinite(duration) || duration <= 0)
    throw new Error("Downloaded file is not a usable video");
  let title = "Imported YouTube video";
  try {
    title =
      JSON.parse(fs.readFileSync(path.join(dir, "source.info.json"), "utf8"))
        .title || title;
  } catch {}
  Object.assign(video, {
    name: String(title).slice(0, 200),
    duration,
    width: stream.width,
    height: stream.height,
    hasAudio: probe.streams.some((s) => s.codec_type === "audio"),
    imported: true,
    credit: {
      source: video.sourceUrl,
      artist: video.discovery?.artist || "",
    },
  });
  // Raw extractor metadata may contain temporary signed URLs. Retain only provenance.
  fs.rmSync(path.join(dir, "source.info.json"), { force: true });
  fs.writeFileSync(
    path.join(dir, "source-provenance.json"),
    JSON.stringify(
      {
        source: video.sourceUrl,
        discovery: video.discovery || {},
        authorizedAt: video.authorizedAt,
        importedAt: new Date().toISOString(),
      },
      null,
      2,
    ),
  );
}
