import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import net from "node:net";
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import { run } from "../lib/core.mjs";
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
test(
  "two original videos run sequentially through Claude adapter, local speech, captions and export; settings survive restart",
  { timeout: 180000, skip: process.platform !== "darwin" },
  async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "studio-batch-"));
    const data = path.join(dir, ".data");
    const port = await new Promise((resolve) => {
      const s = net.createServer();
      s.listen(0, "127.0.0.1", () => {
        const p = s.address().port;
        s.close(() => resolve(p));
      });
    });
    const base = `http://127.0.0.1:${port}`;
    const request = (url, options = {}) =>
      fetch(base + url, {
        ...options,
        headers: { "X-Studio-Session": "batch-test", ...options.headers },
      });
    const post = async (url, body) => {
      const r = await request(url, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-Studio-Client": "local",
        },
        body: JSON.stringify(body),
      });
      const result = await r.json();
      assert.ok(r.ok, JSON.stringify(result));
      return result;
    };
    let child;
    const fake = path.join(dir, "fake-claude");
    fs.writeFileSync(
      fake,
      `#!${process.execPath}\nconst fs=require('node:fs');let input='';process.stdin.on('data',d=>input+=d);process.stdin.on('end',()=>{const p=JSON.parse(input);if(p.previous.length){const last=p.previous.at(-1);if(!fs.existsSync(${JSON.stringify(data)}+'/originals/'+last.id+'/output.mp4'))process.exit(2);}fs.appendFileSync(${JSON.stringify(path.join(dir, "calls"))},String(p.previous.length)+'\\n');console.log(JSON.stringify({is_error:false,structured_output:{title:'Local film '+(p.previous.length+1),scenes:[{narration:'The sun is a star. Earth travels around the sun. This video was made locally on this computer.',caption:'Earth and the sun',visualId:p.localMedia[p.previous.length].id,visualStart:0}]}}));});`,
      { mode: 0o700 },
    );
    const env = {
      ...Object.fromEntries(
        ["HOME", "PATH", "TMPDIR", "LANG"]
          .filter((k) => process.env[k])
          .map((k) => [k, process.env[k]]),
      ),
      NODE_ENV: "production",
      STUDIO_DESKTOP_TOKEN: "batch-test",
      PORT: String(port),
      STUDIO_DATA_DIR: data,
      CLAUDE_BIN: fake,
    };
    // Exercise real local speech recognition when the installed model is available.
    const model = process.env.WHISPER_MODEL || path.join(root, "models/ggml-base.en.bin");
    if (
      fs.existsSync(model) &&
      fs.existsSync(process.env.WHISPER_BIN || "/opt/homebrew/bin/whisper-cli")
    ) {
      env.WHISPER_MODEL = model;
      env.WHISPER_BIN = process.env.WHISPER_BIN || "/opt/homebrew/bin/whisper-cli";
    }
    async function start() {
      child = spawn(process.execPath, ["server.mjs"], {
        cwd: root,
        env,
        stdio: ["ignore", "inherit", "inherit"],
      });
      for (let i = 0; i < 150; i++) {
        try {
          if ((await request("/api/state")).ok) return;
        } catch {}
        if (child.exitCode !== null) throw new Error("Server stopped");
        await sleep(100);
      }
      throw new Error("Server startup timed out");
    }
    async function stop() {
      if (!child || child.exitCode !== null) return;
      const exited = new Promise((resolve) => child.once("exit", resolve));
      child.kill("SIGTERM");
      await exited;
    }
    try {
      await start();
      const prefs = {
        count: 2,
        provider: "claude",
        rules: "Use simple factual statements.",
        research: false,
        duration: 30,
        channels: "",
      };
      await post("/api/preferences", prefs);
      const invalid = await request("/api/preferences", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-Studio-Client": "local",
        },
        body: JSON.stringify({ ...prefs, CLAUDE_BIN: "/tmp/evil" }),
      });
      assert.equal(invalid.status, 400);
      async function upload(name, args, endpoint) {
        const file = path.join(dir, name);
        await run("ffmpeg", ["-y", "-f", "lavfi", "-i", ...args, file]);
        const body = new FormData();
        body.append("video", new Blob([fs.readFileSync(file)]), name);
        const response = await request(endpoint, {
          method: "POST",
          headers: { "X-Studio-Client": "local" },
          body,
        });
        const asset = await response.json();
        assert.ok(response.ok, JSON.stringify(asset));
        assert.deepEqual(
          fs.readFileSync(path.join(data, asset.id, "source")),
          fs.readFileSync(file),
        );
        return asset;
      }
      const still = await upload(
        "Red image 日本語.png",
        ["color=red:size=160x90", "-frames:v", "1"],
        "/api/upload/image",
      );
      const footage = await upload(
        "Blue footage.mp4",
        ["color=blue:size=160x90:rate=24", "-t", "1", "-c:v", "libx264"],
        "/api/upload",
      );
      assert.equal(still.kind, "image");
      const batch = await post("/api/batches", {
        ...prefs,
        topic: "The sun",
        mode: "original",
        mediaIds: [still.id, footage.id],
        format: "portrait",
      });
      let finished;
      for (let i = 0; i < 1200; i++) {
        const state = await (await request("/api/state")).json();
        const b = state.batches.find((x) => x.id === batch.id);
        if (b.status === "paused") throw new Error(b.error);
        if (b.status === "done") {
          finished = b;
          break;
        }
        await sleep(100);
      }
      assert.ok(finished, "Batch completed within two minutes");
      assert.equal(finished.completed.length, 2);
      const feedbackId = finished.completed[0].id;
      const memorySettings = {
        enabled: true,
        shareWithClaude: false,
        instructions: "Open on the strongest visual.",
      };
      await post("/api/memory/settings", memorySettings);
      await post("/api/memory/feedback/" + feedbackId, {
        rating: "keep",
        note: "Keep the opening.",
      });
      assert.equal(fs.readFileSync(path.join(dir, "calls"), "utf8"), "0\n1\n");
      for (const [index, output] of finished.completed.entries()) {
        const response = await request(
          `/api/originals/${output.id}?download=1`,
        );
        assert.equal(response.status, 200);
        assert.match(response.headers.get("content-disposition"), /attachment/);
        assert.equal(
          (await request(`/api/originals/${output.id}/poster`)).status,
          200,
        );
        assert.equal(
          (
            await request(`/api/originals/${output.id}`, {
              headers: { Range: "bytes=0-99" },
            })
          ).status,
          206,
        );
        const outDir = path.join(data, "originals", output.id);
        const saved = Buffer.from(await response.arrayBuffer());
        assert.deepEqual(
          saved,
          fs.readFileSync(path.join(outDir, "output.mp4")),
        );
        const colorFile = path.join(dir, `color-${index}.rgb`);
        await run("ffmpeg", [
          "-y",
          "-i",
          path.join(outDir, "output.mp4"),
          "-frames:v",
          "1",
          "-vf",
          "crop=100:100:0:900,scale=1:1",
          "-pix_fmt",
          "rgb24",
          "-f",
          "rawvideo",
          colorFile,
        ]);
        const [red, , blue] = fs.readFileSync(colorFile);
        assert.ok(
          index === 0 ? red > 200 && blue < 40 : blue > 200 && red < 40,
          "Uploaded media fills the edge of the portrait frame",
        );
        const probe = JSON.parse(
          await run("ffprobe", [
            "-v",
            "error",
            "-show_streams",
            "-of",
            "json",
            path.join(outDir, "output.mp4"),
          ]),
        );
        const video = probe.streams.find((s) => s.codec_type === "video");
        assert.equal(video.width, 1080);
        assert.equal(video.height, 1920);
        assert.equal(video.r_frame_rate, "60/1");
        assert.ok(probe.streams.some((s) => s.codec_type === "audio"));
        const timing = JSON.parse(
          fs.readFileSync(path.join(outDir, "timeline.json"), "utf8"),
        );
        assert.equal(
          timing.scenes[0].renderer,
          "motion",
          "The new renderer must not silently fall back",
        );
        assert.ok(fs.existsSync(path.join(outDir, "plan.json")));
        assert.equal(
          timing.scenes[0].cueAt,
          0,
          "The headline is visible from frame zero",
        );
        const quality = JSON.parse(
          fs.readFileSync(path.join(outDir, "quality.json"), "utf8"),
        );
        assert.equal(quality.technical.audio, true);
        assert.equal(quality.uniqueVisuals, 1);
        if (env.WHISPER_MODEL)
          assert.ok(fs.existsSync(path.join(outDir, "timing0.json")));
      }
      await stop();
      await start();
      assert.deepEqual(await (await request("/api/preferences")).json(), prefs);
      const restored = (await (await request("/api/state")).json()).memory;
      assert.equal(restored.instructions, memorySettings.instructions);
      assert.equal(restored.feedback[0].note, "Keep the opening.");
      await post("/api/memory/clear");
      const cleared = await (await request("/api/state")).json();
      assert.equal(cleared.memory.enabled, false);
      assert.deepEqual(cleared.memory.feedback, []);
      assert.equal(cleared.batches[0].completed.length, 2);
      assert.equal(
        (await (await request("/api/state")).json()).batches[0].status,
        "done",
      );
      await sleep(1200);
      assert.equal(fs.readFileSync(path.join(dir, "calls"), "utf8"), "0\n1\n");
    } finally {
      await stop();
      fs.rmSync(dir, { recursive: true, force: true });
    }
  },
);
