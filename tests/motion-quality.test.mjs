import { presetIds } from "../lib/motion-catalog.mjs";
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { auditPlan } from "../lib/video-quality.mjs";
import { renderBrowserScene } from "../lib/motion-browser.mjs";
import { prepareMotionFonts } from "../lib/motion.mjs";
import { run } from "../lib/core.mjs";
import { assembleMotion } from "../lib/motion-render.mjs";
import { narrationTiming, phraseCaptions } from "../lib/word-timing.mjs";
test("uncertain word recognition never counts as complete script alignment", () => {
  const approved = "Weather and geology hide old craters.";
  const result = narrationTiming(
    {
      transcription: [
        {
          offsets: { from: 0, to: 1000 },
          text: "Whether and geology hide old craters.",
          tokens: [
            " Whether",
            " and",
            " geology",
            " hide",
            " old",
            " craters.",
          ].map((text, i) => ({
            text,
            offsets: { from: i * 150, to: (i + 1) * 150 },
          })),
        },
      ],
    },
    approved,
    0.1,
  );
  assert.equal(result.complete, false);
  const captions = phraseCaptions(approved, 0.1, 1.1);
  assert.equal(captions.map((s) => s.text).join(" "), approved);
  assert.equal(captions[0].start, 0.1);
  assert.equal(captions.at(-1).end, 1.1);
});
test("quality review flags repeated stills and missing media without claiming engagement", () => {
  const scenes = Array.from({ length: 5 }, (_, i) => ({
    index: i,
    visualId: i === 4 ? undefined : "same",
    visualKind: "image",
  }));
  const report = auditPlan(
    { scenes: scenes.map(() => ({ caption: "Evidence" })) },
    { scenes },
    true,
  );
  assert.equal(report.uniqueVisuals, 1);
  assert.ok(report.warnings.some((x) => x.includes("repeat")));
  assert.ok(report.warnings.some((x) => x.includes("no source")));
});
test(
  "browser renderer encodes media and three-dimensional graphics with audio",
  { timeout: 120000 },
  async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "studio-motion-test-"));
    try {
      prepareMotionFonts(dir);
      await run("ffmpeg", [
        "-y",
        "-f",
        "lavfi",
        "-i",
        "sine=frequency=220:duration=0.6",
        "-ar",
        "48000",
        path.join(dir, "voice0.wav"),
      ]);
      const timed = {
        index: 0,
        duration: 0.8,
        head: 0,
        cueAt: 0,
        visualKind: "image",
        visualMotion: "push",
        segments: [],
        words: [],
      };
      for (const style of ["depth", "diagram", "kinetic"]) {
        const info = await renderBrowserScene(
          dir,
          {
            scenes: [
              {
                caption: "Built in layers",
                motionStyle: style,
                motionLabels: ["Observe", "Explain", "Reveal"],
              },
            ],
          },
          { width: 360, height: 640 },
          timed,
        );
        assert.equal(info.style, style);
        assert.equal(info.titleFits, true);
        const probe = JSON.parse(
          await run("ffprobe", [
            "-v",
            "error",
            "-show_streams",
            "-of",
            "json",
            path.join(dir, "scene0.mp4"),
          ]),
        );
        assert.equal(probe.streams[0].width, 360);
        assert.ok(probe.streams.some((s) => s.codec_type === "audio"));
      }
      await run("ffmpeg", [
        "-y",
        "-f",
        "lavfi",
        "-i",
        "color=red:s=640x360",
        "-frames:v",
        "1",
        path.join(dir, "image.png"),
      ]);
      await renderBrowserScene(
        dir,
        {
          scenes: [
            {
              caption: "Real evidence",
              motionStyle: "evidence",
              sourceIds: ["S1"],
            },
          ],
        },
        { width: 360, height: 640 },
        timed,
        path.join(dir, "image.png"),
      );
      await renderBrowserScene(
        dir,
        { scenes: [{ caption: "Layered photo", motionStyle: "editorial" }] },
        { width: 360, height: 640 },
        { ...timed, shotStyle: "photo-card", cameraMove: "pan-left" },
        path.join(dir, "image.png"),
      );
      fs.copyFileSync(
        path.join(dir, "scene0.mp4"),
        path.join(dir, "scene1.mp4"),
      );
      for (const transition of presetIds("transition")) {
        await assembleMotion(
          dir,
          [
            { index: 0, duration: 0.8 },
            { index: 1, duration: 0.8, transition },
          ],
          false,
        );
        const seconds = Number(
          await run("ffprobe", [
            "-v",
            "error",
            "-show_entries",
            "format=duration",
            "-of",
            "default=nw=1:nk=1",
            path.join(dir, "output.mp4"),
          ]),
        );
        assert.ok(
          Math.abs(seconds - 1.6) < 0.12,
          "Transitions must preserve narration duration",
        );
      }
      await assert.rejects(
        () =>
          renderBrowserScene(
            dir,
            { scenes: [{ caption: "Stop" }] },
            { width: 360, height: 640 },
            timed,
            undefined,
            () => true,
          ),
        /Stopped/,
      );
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  },
);
