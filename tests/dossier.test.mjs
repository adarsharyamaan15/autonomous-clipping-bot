import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import { researchDossier } from "../lib/dossier.mjs";
import { createAutomation } from "../lib/automation.mjs";
const plannedSearch = {
  subject: "Moon craters",
  references: ["Moon impact evidence", "NASA crater research"],
  news: "Moon crater research",
  discussion: "Moon craters",
  imageQuery: "Moon craters",
  videoQuery: "Moon craters",
};
test("research deduplicates, bounds evidence and reuses a fresh local dossier", async () => {
  const data = fs.mkdtempSync(os.tmpdir() + "/dossier-");
  let calls = 0;
  let closed = 0;
  const searches = [];
  try {
    const options = {
      open: async () => async () => {
        closed++;
      },
      search: async (query) => {
        searches.push(query);
        calls++;
        return {
          provider: "Test",
          retrievedAt: new Date().toISOString(),
          sources: [
            {
              title: "Moon",
              url: "https://science.nasa.gov/moon/",
              text: "Moon craters preserve evidence of impacts because the surface has no wind or liquid water.\n".repeat(
                100,
              ),
            },
          ],
        };
      },
    };
    const request = "Make a Moon craters video for me";
    const d = await researchDossier(request, data, options);
    assert.equal(calls, 8);
    assert.equal(closed, 1);
    assert.equal(searches[0], "Moon craters");
    assert.ok(searches.every((query) => !/make a|for me/i.test(query)));
    assert.equal(d.sources.length, 1);
    assert.equal(d.pack.sources[0].id, "S1");
    assert.ok(d.stats.packedCharacters < d.stats.rawCharacters);
    assert.equal((await researchDossier(request, data, options)).cached, true);
    assert.equal(calls, 8);
    await researchDossier(request, data, {
      ...options,
      plan: {
        subject: "Lunar impact craters",
        references: ["NASA lunar impact study"],
        news: "Lunar craters news",
        discussion: "Lunar impacts",
      },
    });
    assert.equal(searches[8], "Lunar impact craters");
    assert.equal(searches[9], "NASA lunar impact study");
    assert.ok(searches.includes("Lunar impacts site:reddit.com"));
  } finally {
    fs.rmSync(data, { recursive: true, force: true });
  }
});
test("researched originals write all scripts once, wait for review, then render without more model calls", async () => {
  const data = fs.mkdtempSync(os.tmpdir() + "/scripts-");
  let calls = 0,
    renders = 0;
  const db = { videos: [], jobs: [], clips: [], batches: [] };
  try {
    const automation = createAutomation({
      findWebMedia: async () => [],
      data,
      db,
      save() {},
      enqueue() {},
      addClip() {},
      generate: async (provider, prompt, cwd, mode) => {
        if (mode === "researchPlan") return plannedSearch;
        calls++;
        assert.equal(mode, "scripts");
        assert.ok(JSON.parse(prompt).evidence);
        return {
          scripts: [1, 2].map((i) => ({
            title: "Angle " + i,
            scenes: [
              {
                narration: "Example narration",
                caption: "Example",
                sourceIds: ["S1"],
              },
            ],
          })),
        };
      },
      render: async () => {
        renders++;
      },
    });
    const b = automation.create({
      topic: "Moon",
      mode: "original",
      research: true,
      count: 2,
      provider: "claude",
    });
    b.researchResult = {
      pack: { sources: [{ id: "S1", excerpts: ["Evidence"] }] },
    };
    await automation.tick();
    assert.equal(b.status, "reviewing");
    assert.equal(renders, 0);
    assert.equal(calls, 1);
    const edited = structuredClone(b.scripts);
    edited[0].scenes[0].narration = "Revised narration";
    automation.control(b.id, "approve", { scripts: edited });
    assert.equal(b.scripts[0].scenes[0].narration, "Revised narration");
    assert.deepEqual(b.scripts[0].scenes[0].sourceIds, ["S1"]);
    await automation.tick();
    await automation.tick();
    assert.equal(b.status, "done");
    assert.equal(renders, 2);
    assert.equal(calls, 1);
  } finally {
    fs.rmSync(data, { recursive: true, force: true });
  }
});

test("Create researches before sourcing and writing, with a graphics-only override", async () => {
  const data = fs.mkdtempSync(os.tmpdir() + "/visual-pipeline-");
  try {
    for (const mode of ["auto", "graphics", "upload", "empty"]) {
      const calls = [];
      const image = {
        id: "88000000-0000-4000-8000-000000000001",
        kind: "image",
        width: 800,
        height: 600,
        duration: 0,
      };
      const db = {
        videos: mode === "upload" ? [image] : [],
        clips: [],
        jobs: [],
        batches: [],
      };
      const a = createAutomation({
        findWebMedia: async () => [],
        data,
        db,
        save() {},
        enqueue() {},
        addClip() {},
        researchTopic: async () => {
          calls.push("research");
          return {
            sources: [],
            pack: {
              sources: [{ id: "S1", url: "https://science.nasa.gov/moon/" }],
            },
            discussions: ["https://www.reddit.com/r/space/comments/abc/"],
          };
        },
        findMedia: async ({ kind }) => {
          calls.push(kind);
          if (kind === "image" && mode !== "empty") {
            db.videos.push(image);
            return [image];
          }
          return [];
        },
        generate: async (_, prompt, _cwd, generationMode) => {
          if (generationMode === "researchPlan") return plannedSearch;
          calls.push("write");
          const input = JSON.parse(prompt);
          assert.equal(
            input.localMedia.length,
            ["graphics", "empty"].includes(mode) ? 0 : 1,
          );
          assert.equal(input.editorialBrief.discussionLeads.length, 1);
          return {
            title: "Moon craters",
            scenes: [
              {
                narration: "Impacts leave craters.",
                caption: "Impact craters",
              },
            ],
          };
        },
        render: async (_plan, _dir, _format, _cancelled, media) => {
          calls.push("render");
          assert.equal(
            media.length,
            ["graphics", "empty"].includes(mode) ? 0 : 1,
          );
        },
      });
      const b = a.create({
        topic: "Moon craters",
        provider: "ollama",
        count: 1,
        mode: "original",
        research: true,
        reviewScripts: false,
        graphicsOnly: mode === "graphics",
        mediaIds: mode === "upload" ? [image.id] : [],
      });
      await a.tick();
      assert.deepEqual(
        calls,
        mode === "empty"
          ? ["research", "image", "video"]
          : mode === "auto"
            ? ["research", "image", "video", "write", "render"]
            : ["research", "write", "render"],
      );
      assert.equal(b.status, mode === "empty" ? "paused" : "done");
      if (mode === "empty") {
        assert.match(b.error, /No reusable visuals/);
        a.control(b.id, "resume-graphics");
        await a.tick();
        assert.equal(b.status, "done");
        assert.deepEqual(calls, [
          "research",
          "image",
          "video",
          "write",
          "render",
        ]);
      }
    }
  } finally {
    fs.rmSync(data, { recursive: true, force: true });
  }
});

test("Claude supplies search terms and authorized YouTube footage is imported before writing", async () => {
  const data = fs.mkdtempSync(os.tmpdir() + "/studio-visuals-");
  try {
    const image = { id: "88000000-0000-4000-8000-000000000001", kind: "image" };
    const footage = {
      id: "88000000-0000-4000-8000-000000000002",
      importJobId: "import-job",
      kind: "video",
    };
    const job = { id: footage.importJobId, status: "queued" };
    const db = { videos: [], clips: [], jobs: [] };
    const calls = [];
    const a = createAutomation({
      findWebMedia: async () => [],
      data,
      db,
      save() {},
      enqueue() {},
      addClip() {},
      async findMedia({ topic, kind }) {
        if (topic !== "Moon surface" || kind !== "image") return [];
        db.videos.push(image);
        return [image];
      },
      async findYouTube(_topic, channel) {
        calls.push(channel);
        return [{ url: "https://www.youtube.com/watch?v=abcdefghijk" }];
      },
      enqueueYouTube() {
        db.videos.push(footage);
        db.jobs.push(job);
        return footage;
      },
      async generate(_provider, prompt, _cwd, mode) {
        calls.push(mode);
        if (mode === "visualSearch")
          return { imageQuery: "Moon surface", videoQuery: "Moon footage" };
        assert.ok(JSON.parse(prompt).localMedia.length);
        return {
          title: "Moon craters",
          scenes: [
            { caption: "Impact craters", narration: "Impacts leave craters." },
          ],
        };
      },
      async render(_plan, _dir, _format, _cancelled, media) {
        calls.push(media[0].id);
      },
    });
    const input = {
      topic: "Moon craters",
      mode: "original",
      provider: "claude",
      count: 1,
      graphicsOnly: false,
    };
    const first = a.create(input);
    await a.tick();
    assert.equal(first.status, "done");
    assert.deepEqual(calls, ["visualSearch", "original", image.id]);
    calls.length = 0;
    const second = a.create({
      ...input,
      authorizedYouTube: true,
      channelIds: ["@owner"],
    });
    await a.tick();
    await a.tick();
    assert.deepEqual(calls, ["@owner"]);
    assert.equal(second.status, "queued");
    job.status = "done";
    footage.imported = true;
    await a.tick();
    assert.equal(second.status, "done");
    assert.deepEqual(calls, ["@owner", "original", footage.id]);
  } finally {
    fs.rmSync(data, { recursive: true, force: true });
  }
});
