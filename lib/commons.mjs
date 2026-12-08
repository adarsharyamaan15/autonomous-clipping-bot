import fs from "node:fs";
import path from "node:path";
import { randomUUID, createHash } from "node:crypto";
import { run } from "./core.mjs";
import { findNasaMedia } from "./nasa-media.mjs";

const headers = {
  "User-Agent": "LocalClippingStudio/0.1 (Wikimedia Commons media import)",
};
const types = {
  image: /^image\/(jpeg|png|webp)(?:;|$)/i,
  video: /^video\/(webm|mp4|ogg)(?:;|$)/i,
};

export function searchSubject(topic) {
  const cleaned = topic
    .trim()
    .replace(/^(?:(?:can|could|would)\s+(?:you|we)\s+|please\s+)*/i, "")
    .replace(
      /^(?:make|create|generate|write|give me|find)\s+(?:(?:me|us)\s+)?(?:(?:a|an|some)\s+)?(?:video|short|reel|images?|footage)\s+(?:on|about|of|for)\s+/i,
      "",
    )
    .replace(/[?!]+$/, "")
    .replace(/\s+(?:for (?:me|us)|please)$/i, "")
    .replace(
      /^(?:make|create|generate|write)\s+(?:(?:me|us)\s+)?(?:(?:a|an)\s+)?(.+?)\s+(?:video|short|reel)$/i,
      "$1",
    )
    .replace(/^(?:research|look up|tell me about|find out about)\s+/i, "")
    .trim();
  return cleaned || topic.trim();
}

export function mediaSearchTerms(topic) {
  const subject = searchSubject(topic);
  const cleaned = subject
    .replace(/\s+(?:leaks?|rumou?rs?|news|updates?|explained)$/i, "")
    .replace(
      /^(?:latest|new(?!\s+(?:york|jersey|mexico|zealand|delhi|orleans|hampshire|england|brunswick|caledonia)\b))\s+/i,
      "",
    )
    .replace(/\s+/g, " ")
    .trim();
  return cleaned || subject;
}

export async function findCommonsMedia(topic, kind, count, request = fetch) {
  const subject = mediaSearchTerms(topic);
  const matchesSubject =
    subject.toLowerCase().match(/[\p{L}\p{N}]{3,}/gu) || [];
  const search = new URL("https://commons.wikimedia.org/w/api.php");
  search.search = new URLSearchParams({
    action: "query",
    format: "json",
    generator: "search",
    gsrsearch: `${subject} filetype:${kind === "image" ? "bitmap" : "video"}`,
    gsrnamespace: "6",
    gsrlimit: "40",
    prop: "imageinfo",
    iiprop: "url|extmetadata|mime|size",
    ...(kind === "image" ? { iiurlwidth: "1920" } : {}),
  });
  const api = await request(search, {
    headers,
    signal: AbortSignal.timeout(20000),
    redirect: "error",
  });
  if (!api.ok) throw new Error(`Wikimedia search returned ${api.status}`);
  const result = await api.json();
  if (result.error)
    throw new Error("Wikimedia could not process the media search.");
  const limit = (kind === "image" ? 15 : 50) * 1024 ** 2;
  const items = [];
  const pages = Object.values(result.query?.pages || {});
  const titleMatches = (page) =>
    matchesSubject.filter((word) => page.title?.toLowerCase().includes(word))
      .length;
  const strongest = Math.max(0, ...pages.map(titleMatches));
  for (const page of pages.sort(
    (a, b) =>
      titleMatches(b) - titleMatches(a) || (a.index ?? 0) - (b.index ?? 0),
  )) {
    // When a specific subject appears in titles, skip looser description-only matches.
    if (strongest && titleMatches(page) < Math.max(1, strongest - 1)) continue;
    const info = page.imageinfo?.[0];
    const metadata = info?.extmetadata;
    const license = metadata?.LicenseShortName?.value || "";
    if (!info?.url) continue;
    if (
      kind === "image" &&
      (Math.max(info.width || 0, info.height || 0) < 1000 ||
        Math.min(info.width || 0, info.height || 0) < 500)
    )
      continue;
    if (
      kind === "video" &&
      (info.size > limit || !types.video.test(info.mime || ""))
    )
      continue;
    const candidate = new URL(
      kind === "image" &&
        (info.size > limit || !types.image.test(info.mime || ""))
        ? info.thumburl || info.url
        : info.url,
    );
    if (
      candidate.hostname !== "upload.wikimedia.org" ||
      candidate.protocol !== "https:" ||
      candidate.username ||
      candidate.password ||
      candidate.port
    )
      continue;
    try {
      const response = await request(candidate, {
        headers,
        signal: AbortSignal.timeout(25000),
        redirect: "error",
      });
      if (response.status === 429) {
        await response.body?.cancel();
        break;
      }
      if (
        !response.ok ||
        !types[kind].test(response.headers.get("content-type") || "") ||
        Number(response.headers.get("content-length")) > limit ||
        !response.body
      ) {
        await response.body?.cancel();
        continue;
      }
      const reader = response.body.getReader();
      const chunks = [];
      let size = 0;
      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        size += value.length;
        if (size > limit) {
          await reader.cancel();
          break;
        }
        chunks.push(value);
      }
      if (!size || size > limit) continue;
      items.push({
        name: String(page.title || `${kind} from Wikimedia`)
          .replace(/^File:/i, "")
          .slice(0, 200),
        bytes: Buffer.concat(chunks),
        credit: {
          source: info.descriptionurl,
          license,
          artist: String(metadata?.Artist?.value || "")
            .replace(/<[^>]*>/g, "")
            .slice(0, 300),
          image: candidate.href,
        },
      });
      if (items.length === count) break;
    } catch {
      /* Try the next file if a thumbnail or download is unavailable. */
    }
  }
  return items;
}

export async function importCommonsMedia({
  topic,
  kind,
  data,
  videos,
  save,
  downloads: suppliedDownloads,
}) {
  const normalized = topic.trim().toLowerCase();
  const existing = videos.filter(
    (asset) => asset.kind === kind && asset.researchTopic === normalized,
  );
  if (existing.length >= (kind === "image" ? 8 : 2) && !suppliedDownloads)
    return existing;
  let downloads = suppliedDownloads;
  if (!downloads) {
    const target = kind === "image" ? 8 : 2;
    downloads = await findNasaMedia(topic, kind, target).catch(() => []);
    if (downloads.length < target)
      downloads.push(
        ...(await findCommonsMedia(
          topic,
          kind,
          target - downloads.length,
        ).catch(() => [])),
      );
  }
  const imported = [];
  for (const download of downloads) {
    const contentHash = createHash("sha256")
      .update(download.bytes)
      .digest("hex");
    const match = videos.find(
      (asset) =>
        asset.kind === kind &&
        (asset.contentHash === contentHash ||
          (asset.credit?.source &&
            asset.credit.source === download.credit.source)),
    );
    if (match) {
      imported.push(match);
      continue;
    }
    const id = randomUUID(),
      dir = path.join(data, id),
      file = path.join(dir, "source");
    fs.mkdirSync(dir);
    try {
      fs.writeFileSync(file, download.bytes);
      const probe = JSON.parse(
        await run(
          "ffprobe",
          ["-v", "error", "-show_format", "-show_streams", "-of", "json", file],
          { timeout: 20000 },
        ),
      );
      const stream = probe.streams.find((item) => item.codec_type === "video"),
        duration = Number(probe.format.duration);
      if (
        !stream?.width ||
        !stream.height ||
        stream.width * stream.height > 50_000_000 ||
        (kind === "video" && !(duration > 0 && duration <= 1200))
      )
        throw new Error("Unsupported media");
      const asset = {
        contentHash,
        id,
        name: download.name,
        kind,
        width: stream.width,
        height: stream.height,
        duration: kind === "image" ? 0 : duration,
        hasAudio: probe.streams.some((item) => item.codec_type === "audio"),
        segments: [],
        shareTranscript: false,
        researchTopic: normalized,
        credit: download.credit,
      };
      fs.writeFileSync(
        path.join(dir, "source-provenance.json"),
        JSON.stringify(asset.credit, null, 2),
      );
      videos.push(asset);
      try {
        save();
      } catch (error) {
        videos.splice(videos.indexOf(asset), 1);
        throw error;
      }
      imported.push(asset);
    } catch {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  }
  return imported;
}
