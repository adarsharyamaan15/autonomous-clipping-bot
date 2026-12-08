// NASA's public image/video catalogue. Used only for space and Earth-science
// queries; unrelated topics continue through the general web search pipeline.
export async function findNasaMedia(topic, kind, count, request = fetch) {
  if (
    !/\b(moon|lunar|nasa|apollo|artemis|mars|planet|asteroid|nebula|galaxy|satellite|earth|solar|spacecraft|astronaut)\b/i.test(
      topic,
    )
  )
    return [];
  const allowed = (url) => {
    try {
      const u = new URL(url);
      return (
        u.protocol === "https:" &&
        u.hostname === "images-assets.nasa.gov" &&
        !u.username &&
        !u.password &&
        !u.port
      );
    } catch {
      return false;
    }
  };
  const url = new URL("https://images-api.nasa.gov/search");
  url.search = new URLSearchParams({
    q: topic,
    media_type: kind,
    page_size: "30",
  });
  const response = await request(url, {
    signal: AbortSignal.timeout(20000),
    redirect: "error",
  });
  if (!response.ok) return [];
  const json = await response.json(),
    items = [];
  for (const item of (json.collection?.items || []).slice(0, 30)) {
    const meta = item.data?.[0];
    if (!meta?.nasa_id) continue;
    try {
      let candidates = (item.links || []).filter(
        (l) => l.render === kind && allowed(l.href),
      );
      if (kind === "video" && allowed(item.href)) {
        const listing = await request(item.href, {
          signal: AbortSignal.timeout(10000),
          redirect: "error",
        });
        if (listing.ok)
          candidates = (await listing.json())
            .filter((u) => allowed(u) && /\.mp4$/i.test(u))
            .sort(
              (a, b) =>
                Number(b.includes("~medium")) - Number(a.includes("~medium")),
            )
            .map((href) => ({ href }));
      } else
        candidates = candidates
          .filter(
            (l) =>
              Math.max(l.width || 0, l.height || 0) >= 1000 &&
              Math.min(l.width || 0, l.height || 0) >= 500,
          )
          .sort(
            (a, b) =>
              Math.abs(Math.max(a.width, a.height) - 1920) -
              Math.abs(Math.max(b.width, b.height) - 1920),
          );
      const candidate = candidates[0];
      if (!candidate) continue;
      const result = await request(candidate.href, {
        signal: AbortSignal.timeout(25000),
        redirect: "error",
      });
      const limit = (kind === "video" ? 50 : 15) * 1024 * 1024;
      if (result.status === 429) {
        await result.body?.cancel();
        break;
      }
      if (
        !result.ok ||
        !(kind === "video" ? /^video\//i : /^image\/(jpeg|png|webp)/i).test(
          result.headers.get("content-type") || "",
        ) ||
        Number(result.headers.get("content-length")) > limit
      ) {
        await result.body?.cancel();
        continue;
      }
      const chunks = [];
      let size = 0;
      for await (const chunk of result.body) {
        size += chunk.length;
        if (size > limit) break;
        chunks.push(chunk);
      }
      if (!size || size > limit) continue;
      items.push({
        name: String(meta.title || meta.nasa_id).slice(0, 200),
        bytes: Buffer.concat(chunks),
        credit: {
          source: `https://images.nasa.gov/details/${encodeURIComponent(meta.nasa_id)}`,
          image: candidate.href,
          artist:
            meta.secondary_creator ||
            meta.photographer ||
            meta.center ||
            "NASA",
          license: "NASA media usage guidelines; verify item-specific credits",
          description: String(meta.description || "")
            .replace(/<[^>]*>/g, " ")
            .slice(0, 900),
        },
      });
      if (items.length >= count) break;
    } catch {
      /* A missing rendition should not discard the remaining catalogue. */
    }
  }
  return items;
}
