import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import { renderOriginal } from "../lib/original.mjs";
import { run } from "../lib/core.mjs";
test(
  "original narration renders locally to a landscape video",
  { timeout: 60000, skip: process.platform !== "darwin" },
  async () => {
    const dir = fs.mkdtempSync(os.tmpdir() + "/original-test-");
    try {
      await renderOriginal(
        {
          title: "Test",
          scenes: [
            {
              narration: "This is a local rendering test.",
              caption: "Local rendering test",
            },
          ],
        },
        dir,
        "landscape",
      );
      const result = JSON.parse(
        await run("ffprobe", [
          "-v",
          "error",
          "-show_streams",
          "-of",
          "json",
          dir + "/output.mp4",
        ]),
      );
      assert.equal(
        result.streams.find((x) => x.codec_type === "video").width,
        1920,
      );
      assert.equal(
        result.streams.find((x) => x.codec_type === "video").height,
        1080,
      );
      assert.ok(result.streams.some((x) => x.codec_type === "audio"));
      assert.deepEqual(JSON.parse(fs.readFileSync(dir + "/credits.json")), []);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  },
);
