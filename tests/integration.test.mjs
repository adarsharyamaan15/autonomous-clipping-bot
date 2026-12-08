import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { run } from "../lib/core.mjs";
const rawFetch = globalThis.fetch;
const fetch = (url, options = {}) =>
  rawFetch(url, {
    ...options,
    headers: { "X-Studio-Session": "test-session", ...options.headers },
  });
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
test(
  "local upload, queue, render, export and consent-gated MCP",
  { timeout: 90000 },
  async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "clipping-test-"));
    const port = 33219,
      base = `http://127.0.0.1:${port}`;
    let child, client;
    try {
      const fixture = path.join(dir, "fixture.mp4");
      await run("ffmpeg", [
        "-y",
        "-f",
        "lavfi",
        "-i",
        "testsrc2=size=640x360:rate=24",
        "-f",
        "lavfi",
        "-i",
        "sine=frequency=440",
        "-t",
        "3",
        "-c:v",
        "libx264",
        "-c:a",
        "aac",
        fixture,
      ]);
      // Deliberate test double exercises the adapter, not speech recognition accuracy.
      const fake = path.join(dir, "fake-whisper");
      fs.writeFileSync(
        fake,
        `#!${process.execPath}\nrequire('fs').writeFileSync('transcript.json',JSON.stringify({transcription:[{offsets:{from:0,to:2800},text:'Synthetic caption test'}]}));\n`,
        { mode: 0o700 },
      );
      const env = {
        ...Object.fromEntries(
          ["HOME", "PATH", "TMPDIR", "LANG"]
            .filter((k) => process.env[k])
            .map((k) => [k, process.env[k]]),
        ),
        NODE_ENV: "production",
        STUDIO_DESKTOP_TOKEN: "test-session",
        PORT: String(port),
        STUDIO_DATA_DIR: path.join(dir, "data"),
        WHISPER_BIN: fake,
        WHISPER_MODEL: path.join(dir, "fake-model"),
      };
      child = spawn(process.execPath, ["server.mjs"], {
        cwd: root,
        env,
        stdio: ["ignore", "inherit", "inherit"],
      });
      for (let i = 0; i < 100; i++) {
        try {
          if ((await fetch(base + "/api/state")).ok) break;
        } catch {}
        await new Promise((r) => setTimeout(r, 100));
      }
      const post = async (url, body) => {
        const r = await fetch(base + url, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "X-Studio-Client": "local",
          },
          body: JSON.stringify(body || {}),
        });
        const d = await r.json();
        assert.ok(r.ok, JSON.stringify(d));
        return d;
      };
      assert.equal((await rawFetch(base + "/api/state")).status, 401);
      assert.equal((await fetch(base)).status, 200);
      assert.equal(
        (
          await fetch(base + "/api/state", {
            headers: { Origin: "https://example.com" },
          })
        ).status,
        403,
      );
      assert.equal(
        (await fetch(base + "/api/upload", { method: "POST" })).status,
        403,
      );
      assert.equal(
        (
          await fetch(base + "/api/mcp", {
            method: "POST",
            headers: {
              "X-Studio-Client": "local",
              "Content-Type": "application/json",
            },
            body: "{}",
          })
        ).status,
        401,
      );
      const form = new FormData();
      form.append(
        "video",
        new Blob([fs.readFileSync(fixture)], { type: "video/mp4" }),
        "My video 日本語 (final).mp4",
      );
      const upload = await fetch(base + "/api/upload", {
        method: "POST",
        headers: { "X-Studio-Client": "local" },
        body: form,
      });
      assert.equal(upload.status, 200);
      const v = await upload.json();
      assert.equal(v.name, "My video 日本語 (final).mp4");
      assert.deepEqual(
        fs.readFileSync(path.join(dir, "data", v.id, "source")),
        fs.readFileSync(fixture),
      );
      const invalidForm = new FormData();
      invalidForm.append("video", new Blob(["not a video"]), "broken.mp4");
      assert.equal(
        (
          await fetch(base + "/api/upload", {
            method: "POST",
            headers: { "X-Studio-Client": "local" },
            body: invalidForm,
          })
        ).status,
        400,
      );
      assert.equal(
        (await (await fetch(base + "/api/state")).json()).videos.length,
        1,
      );
      assert.equal(
        (
          await fetch(base + "/api/media/" + v.id, {
            headers: { Range: "bytes=0-99" },
          })
        ).status,
        206,
      );
      client = new Client({ name: "test-client", version: "1.0.0" });
      await client.connect(
        new StdioClientTransport({
          command: process.execPath,
          args: [path.join(root, "scripts/mcp.mjs")],
          env,
        }),
      );
      const call = async (name, args = {}) =>
        client.callTool({ name, arguments: args });
      const value = (r) => JSON.parse(r.content[0].text);
      assert.deepEqual(value(await call("list_videos")), []);
      assert.equal(
        (await call("get_transcript", { videoId: v.id })).isError,
        true,
      );
      const waitJob = async (id) => {
        for (let i = 0; i < 300; i++) {
          const s = await (await fetch(base + "/api/state")).json();
          const j = s.jobs.find((x) => x.id === id);
          if (j.status === "failed") throw new Error(j.error);
          if (j.status === "done") return;
          await new Promise((r) => setTimeout(r, 100));
        }
        throw new Error("Job timeout");
      };
      const transcription = await post(`/api/videos/${v.id}/transcribe`);
      await waitJob(transcription.id);
      await post(`/api/videos/${v.id}/consent`, { enabled: true });
      assert.equal(
        value(await call("get_transcript", { videoId: v.id })).segments[0].text,
        "Synthetic caption test",
      );
      await post("/api/security", { chrome: false, claudeTranscripts: false });
      const lockedChrome = await fetch(base + "/api/research/open", {
        method: "POST",
        headers: { "X-Studio-Client": "local" },
      });
      assert.equal(lockedChrome.status, 400);
      assert.match((await lockedChrome.json()).error, /Chrome access is off/);
      assert.equal(
        (await call("get_transcript", { videoId: v.id })).isError,
        true,
      );
      await post("/api/security", { chrome: true, claudeTranscripts: true });
      const c = value(
        await call("propose_clip", {
          videoId: v.id,
          start: 0,
          end: 2.5,
          title: "Test short",
        }),
      );
      const job = await post(`/api/clips/${c.id}/render`);
      await waitJob(job.id);
      const exported = await fetch(base + `/api/exports/${c.id}?download=1`);
      assert.equal(exported.status, 200);
      assert.match(exported.headers.get("content-disposition"), /attachment/);
      assert.equal(
        (await fetch(base + `/api/exports/${c.id}/poster`)).status,
        200,
      );
      const rendered = path.join(dir, "export.mp4");
      fs.writeFileSync(rendered, Buffer.from(await exported.arrayBuffer()));
      const probe = JSON.parse(
        await run("ffprobe", [
          "-v",
          "error",
          "-show_streams",
          "-of",
          "json",
          rendered,
        ]),
      );
      const vs = probe.streams.find((s) => s.codec_type === "video");
      assert.equal(vs.width, 1080);
      assert.equal(vs.height, 1920);
      await post(`/api/videos/${v.id}/consent`, { enabled: false });
      assert.equal(
        (await call("get_transcript", { videoId: v.id })).isError,
        true,
      );
      assert.equal(
        (
          await call("propose_clip", {
            videoId: v.id,
            start: 0,
            end: 1,
            title: "Blocked",
          })
        ).isError,
        true,
      );
      await post(`/api/clips/${c.id}/edit`, {
        start: 1,
        end: 2,
        title: "Edited",
      });
      assert.equal((await fetch(base + `/api/exports/${c.id}`)).status, 400);
      const projectData = path.join(dir, "data");
      fs.writeFileSync(path.join(projectData, "connections.enc"), "fixture");
      await post("/api/memory/settings", {
        enabled: true,
        shareWithClaude: true,
        instructions: "Default project preference.",
      });
      const projects = await post("/api/projects", {
        action: "create",
        name: "Second project",
      });
      const second = projects.activeId;
      assert.notEqual(second, "default");
      const getState = async () => (await fetch(base + "/api/state")).json();
      assert.equal((await getState()).videos.length, 0);
      assert.equal((await getState()).memory.instructions, "");
      assert.equal((await getState()).memory.shareWithClaude, false);
      assert.equal((await fetch(base + `/api/media/${v.id}`)).status, 400);
      assert.deepEqual(value(await call("list_videos")), []);
      assert.equal(
        (
          await fetch(base + "/api/state", {
            headers: { "X-Studio-Project": "default" },
          })
        ).status,
        409,
      );
      const secondForm = new FormData();
      secondForm.append(
        "video",
        new Blob([fs.readFileSync(fixture)]),
        "Second.mp4",
      );
      const secondUpload = await fetch(base + "/api/upload", {
        method: "POST",
        headers: { "X-Studio-Client": "local", "X-Studio-Project": second },
        body: secondForm,
      });
      assert.equal(secondUpload.status, 200);
      const secondVideo = await secondUpload.json();
      assert.ok(
        fs.existsSync(
          path.join(projectData, "projects", second, secondVideo.id, "source"),
        ),
      );
      await post("/api/projects", { action: "switch", id: "default" });
      assert.equal(
        (await getState()).memory.instructions,
        "Default project preference.",
      );
      assert.deepEqual(
        (await getState()).videos.map((item) => item.id),
        [v.id],
      );
      assert.equal(
        (await fetch(base + `/api/media/${secondVideo.id}`)).status,
        400,
      );
      const rejected = await fetch(base + "/api/projects", {
        method: "POST",
        headers: {
          "X-Studio-Client": "local",
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ action: "clear", id: "default" }),
      });
      assert.equal(rejected.status, 400);
      assert.equal((await getState()).videos.length, 1);
      await post("/api/projects", {
        action: "clear",
        id: "default",
        confirmation: "CLEAR",
      });
      assert.equal((await getState()).videos.length, 0);
      assert.equal(fs.existsSync(path.join(projectData, v.id)), false);
      await post("/api/projects", { action: "switch", id: second });
      assert.deepEqual(
        (await getState()).videos.map((item) => item.id),
        [secondVideo.id],
      );
      const cleared = await post("/api/projects", {
        action: "clear-all",
        confirmation: "CLEAR ALL",
      });
      assert.deepEqual(
        cleared.projects.map((item) => item.id),
        ["default"],
      );
      assert.equal(
        fs.existsSync(path.join(projectData, "projects", second)),
        false,
      );
      assert.equal(
        fs.readFileSync(path.join(projectData, "connections.enc"), "utf8"),
        "fixture",
      );
    } finally {
      if (client) await client.close();
      if (child) {
        child.kill("SIGTERM");
        await new Promise((r) => child.once("exit", r));
      }
      fs.rmSync(dir, { recursive: true, force: true });
    }
  },
);
