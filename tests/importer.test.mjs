import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { run } from "../lib/core.mjs";
import { importYouTube } from "../lib/importer.mjs";

test("YouTube adapter works with a PATH downloader and an explicit override", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "studio-import-"));
  const oldPath = process.env.PATH;
  const oldBin = process.env.YTDLP_BIN;
  try {
    const fixture = path.join(dir, "fixture.mp4");
    await run("ffmpeg", ["-y", "-f", "lavfi", "-i", "color=blue:s=160x90", "-t", "0.2", fixture]);
    const downloader = path.join(dir, "yt-dlp");
    fs.writeFileSync(downloader, `#!${process.execPath}\nconst fs=require('node:fs');fs.writeFileSync('args.json',JSON.stringify(process.argv.slice(2)));fs.copyFileSync(${JSON.stringify(fixture)},'source.mp4');fs.writeFileSync('source.info.json',JSON.stringify({title:'Fixture import',url:'temporary-signed-url'}));\n`, { mode: 0o700 });
    process.env.PATH = `${dir}:${oldPath}`;
    for (const explicit of [false, true]) {
      if (explicit) process.env.YTDLP_BIN = downloader;
      else delete process.env.YTDLP_BIN;
      const target = path.join(dir, String(explicit));
      fs.mkdirSync(target);
      const video = { sourceUrl: "https://youtu.be/abcdefghijk", authorizedAt: "test" };
      await importYouTube(video, target);
      assert.equal(video.imported, true);
      assert.equal(video.name, "Fixture import");
      assert.equal(fs.existsSync(path.join(target, "source.info.json")), false);
      const args = JSON.parse(fs.readFileSync(path.join(target, "args.json")));
      assert.equal(args[args.indexOf("--js-runtimes") + 1], "node");
      assert.ok(args.includes("--no-cookies-from-browser"));
      assert.equal(args.at(-1), "https://www.youtube.com/watch?v=abcdefghijk");
      assert.ok(fs.existsSync(path.join(target, "source-provenance.json")));
    }
  } finally {
    if (oldPath === undefined) delete process.env.PATH; else process.env.PATH = oldPath;
    if (oldBin === undefined) delete process.env.YTDLP_BIN; else process.env.YTDLP_BIN = oldBin;
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
