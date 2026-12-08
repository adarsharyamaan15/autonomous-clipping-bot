import { test } from "node:test";
import assert from "node:assert/strict";
import { findNasaMedia } from "../lib/nasa-media.mjs";
test("NASA is topic-scoped and downloads only suitably sized catalogue assets", async () => {
  let calls = 0;
  const request = async (url) => {
    calls++;
    if (String(url).startsWith("https://images-api.nasa.gov/search"))
      return new Response(
        JSON.stringify({
          collection: {
            items: [
              {
                data: [{ nasa_id: "moon", title: "Lunar surface" }],
                links: [
                  {
                    href: "https://evil.example/a.jpg",
                    render: "image",
                    width: 1920,
                    height: 1080,
                  },
                  {
                    href: "https://images-assets.nasa.gov/a.jpg",
                    render: "image",
                    width: 1920,
                    height: 1080,
                  },
                ],
              },
            ],
          },
        }),
      );
    assert.equal(String(url), "https://images-assets.nasa.gov/a.jpg");
    return new Response("image", { headers: { "content-type": "image/jpeg" } });
  };
  assert.deepEqual(
    await findNasaMedia("coffee brewing", "image", 8, request),
    [],
  );
  assert.equal(calls, 0);
  const result = await findNasaMedia("lunar surface", "image", 8, request);
  assert.equal(result.length, 1);
  assert.match(result[0].credit.source, /images.nasa.gov/);
  assert.equal(calls, 2);
});
test("NASA stops download attempts when the service rate limits requests", async () => {
  let calls = 0;
  const request = async (url) => {
    calls++;
    return calls === 1
      ? new Response(
          JSON.stringify({
            collection: {
              items: [1, 2, 3].map((i) => ({
                data: [{ nasa_id: String(i) }],
                links: [
                  {
                    href: `https://images-assets.nasa.gov/${i}.jpg`,
                    render: "image",
                    width: 1200,
                    height: 800,
                  },
                ],
              })),
            },
          }),
        )
      : new Response("", { status: 429 });
  };
  assert.deepEqual(await findNasaMedia("Moon", "image", 8, request), []);
  assert.equal(calls, 2);
});
