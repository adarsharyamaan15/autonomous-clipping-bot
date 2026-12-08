import { test } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { approvedResearchUrl } from "../lib/research.mjs";
const { validConfig } = createRequire(import.meta.url)(
  "../desktop/settings.cjs",
);
test("settings reject arbitrary commands, prototype keys and malformed identities", () => {
  for (const input of [
    { CLAUDE_BIN: "/tmp/evil" },
    { TELEGRAM_USER_ID: "name" },
    { TELEGRAM_BOT_TOKEN: "wrong" },
    { TELEGRAM_ALLOW_MAKE: "yes" },
    JSON.parse('{"__proto__":"x"}'),
    { YOUTUBE_API_KEY: "x".repeat(1025) },
  ])
    assert.throws(() => validConfig(input));
  assert.deepEqual(
    validConfig({ TELEGRAM_USER_ID: "123", TELEGRAM_ALLOW_MAKE: "0" }),
    { TELEGRAM_USER_ID: "123", TELEGRAM_ALLOW_MAKE: "0" },
  );
});
test("article navigation only accepts approved HTTPS hosts", () => {
  assert.equal(approvedResearchUrl("https://science.nasa.gov/article"), true);
  for (const url of [
    "http://nasa.gov",
    "https://nasa.gov.evil.test",
    "https://nasa.gov@127.0.0.1",
    "file:///etc/passwd",
    "https://127.0.0.1",
    "https://evil.test/?url=nasa.gov",
  ])
    assert.equal(approvedResearchUrl(url), false);
});
import { canonicalYouTubeUrl } from "../lib/importer.mjs";
test("video import canonicalizes only explicit YouTube video IDs", () => {
  assert.equal(
    canonicalYouTubeUrl("https://youtu.be/abcdefghijk?si=test"),
    "https://www.youtube.com/watch?v=abcdefghijk",
  );
  for (const url of [
    "https://youtube.com.evil.test/watch?v=abcdefghijk",
    "http://youtube.com/watch?v=abcdefghijk",
    "https://youtube.com/playlist?list=PL123",
    "https://youtube.com@127.0.0.1/watch?v=abcdefghijk",
    "https://127.0.0.1/video",
    "file:///tmp/video",
  ])
    assert.throws(() => canonicalYouTubeUrl(url));
});

import { channelReference, youtubeResearch } from "../lib/research.mjs";
test("channel discovery resolves handles and excludes other channels", async () => {
  assert.deepEqual(
    channelReference("https://www.youtube.com/@example/videos"),
    { forHandle: "@example" },
  );
  assert.throws(() =>
    channelReference("https://youtube.com.evil.test/@example"),
  );
  const previous = process.env.YOUTUBE_API_KEY;
  process.env.YOUTUBE_API_KEY = "test-only";
  const channel = "UC" + "a".repeat(22);
  try {
    const result = await youtubeResearch("space", "@example", async (url) => ({
      ok: true,
      json: async () =>
        url.pathname.endsWith("/channels")
          ? { items: [{ id: channel }] }
          : {
              items: [
                {
                  id: { videoId: "abcdefghijk" },
                  snippet: {
                    channelId: channel,
                    title: "Space",
                    channelTitle: "Example",
                  },
                },
                {
                  id: { videoId: "badbadbadba" },
                  snippet: { channelId: "another", title: "Wrong" },
                },
              ],
            },
    }));
    assert.equal(result.length, 1);
    assert.equal(result[0].channelId, channel);
  } finally {
    if (previous === undefined) delete process.env.YOUTUBE_API_KEY;
    else process.env.YOUTUBE_API_KEY = previous;
  }
});

import { searchResultUrl } from "../lib/research.mjs";
test("search redirects unwrap only to approved source hosts", () => {
  const source = "https://science.nasa.gov/moon/";
  assert.equal(
    searchResultUrl(
      "https://duckduckgo.com/l/?uddg=" + encodeURIComponent(source),
    ),
    source,
  );
  assert.equal(
    searchResultUrl(
      "https://www.bing.com/ck/a?u=a1" +
        Buffer.from(source).toString("base64url"),
    ),
    source,
  );
  assert.equal(
    searchResultUrl("https://duckduckgo.com/l/?uddg=http%3A%2F%2F127.0.0.1"),
    null,
  );
});
