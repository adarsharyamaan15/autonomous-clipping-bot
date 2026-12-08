import { presetIds } from "./motion-catalog.mjs";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { spawn } from "node:child_process";
import { chromium } from "playwright-core";
import { activeProcesses } from "./processes.mjs";
import { run } from "./core.mjs";
import { cropToFrame } from "./motion.mjs";
const root = fileURLToPath(new URL("../", import.meta.url));
export function cameraFilter(
  width,
  height,
  frames,
  focus,
  move = "push-in",
  fps = 30,
) {
  const p = `min(1,on/${Math.max(1, frames - 1)})`,
    ease = `(1-pow(1-${p},3))`;
  const zoom =
    move === "hold"
      ? "1.04"
      : move === "pull-back"
        ? `1.24-0.2*${ease}`
        : (move.startsWith("pan-") || move.startsWith("tilt-") || move === "arc")
          ? "1.22"
          : move === "punch-in" ? "1.04+0.2*(1-pow(1-min(1,on/9),4))" : `1.04+0.2*${ease}`;
  const x =
    move === "pan-left"
      ? `(iw-iw/zoom)*(0.7-0.4*${ease})`
      : move === "pan-right"
        ? `(iw-iw/zoom)*(0.3+0.4*${ease})`
        : move === "arc" ? `(iw-iw/zoom)*(0.5+0.18*sin(${p}*PI))` : `(iw-iw/zoom)*${focus}`;
  const y = move === "tilt-up" ? `(ih-ih/zoom)*(0.7-0.4*${ease})` : move === "tilt-down" ? `(ih-ih/zoom)*(0.3+0.4*${ease})` : move === "arc" ? `(ih-ih/zoom)*(0.35+0.3*${p})` : "(ih-ih/zoom)/2";
  return `${cropToFrame(width * 2, height * 2, focus)},zoompan=z='${zoom}':x='${x}':y='${y}':d=1:s=${width}x${height}:fps=${fps}`;
}

// Explicit time sampling and fixed local scripts; no model-generated HTML or JS.
export async function renderBrowserScene(
  dir,
  plan,
  timeline,
  scene,
  visual,
  cancelled = () => false,
) {
  const { width, height } = timeline,
    fps = 30,
    frames = Math.ceil(scene.duration * fps);
  const overlay = path.join(dir, `motion${scene.index}.mov`);
  const photoFile = path.join(dir, `motion-photo${scene.index}.jpg`);
  let photoData;
  let browser,
    encoder,
    stderr = "",
    encoderFailure;
  try {
    const env = Object.fromEntries(
      ["HOME", "PATH", "TMPDIR", "LANG"]
        .filter((key) => process.env[key])
        .map((key) => [key, process.env[key]]),
    );
    browser = await chromium.launch({
      channel: "chrome",
      headless: true,
      chromiumSandbox: true,
      env,
    });
    const context = await browser.newContext({
      viewport: { width, height },
      serviceWorkers: "block",
    });
    await context.route("**/*", (route) => route.abort());
    const page = await context.newPage();
    if (
      visual &&
      scene.visualKind === "image" &&
      presetIds("composition").includes(scene.shotStyle)
    ) {
      await run(
        "ffmpeg",
        [
          "-y",
          "-v",
          "error",
          "-i",
          visual,
          "-vf",
          "scale=1600:1600:force_original_aspect_ratio=decrease",
          "-frames:v",
          "1",
          photoFile,
        ],
        { timeout: 30000 },
      );
      photoData =
        "data:image/jpeg;base64," +
        fs.readFileSync(photoFile).toString("base64");
    }
    await page.setContent(
      '<html><body style="margin:0;background:transparent"><canvas></canvas></body></html>',
    );
    await page.evaluate(
      async ({ width, height, font }) => {
        const canvas = document.querySelector("canvas");
        canvas.width = width;
        canvas.height = height;
        const face = new FontFace(
          "Studio",
          `url(data:font/ttf;base64,${font})`,
        );
        document.fonts.add(await face.load());
        window.U = {
          clamp: (x, a = 0, b = 1) => Math.max(a, Math.min(b, x)),
          lerp: (a, b, p) => a + (b - a) * p,
        };
      },
      {
        width,
        height,
        font: fs
          .readFileSync(path.join(dir, "fonts/Geist-Regular.ttf"))
          .toString("base64"),
      },
    );
    for (const name of [
      "motion.js",
      "typo.js",
      ...(plan.scenes[scene.index].motionStyle === "depth" && !visual
        ? ["three.min.js"]
        : []),
    ])
      await page.addScriptTag({
        content: fs.readFileSync(
          path.join(root, "vendor/huashu", name),
          "utf8",
        ),
      });
    await page.addScriptTag({content: fs.readFileSync(path.join(root, "lib/motion-presets.js"), "utf8")});
    await page.addScriptTag({
      content: fs.readFileSync(path.join(root, "lib/motion-canvas.js"), "utf8"),
    });
    const info = await page.evaluate(
      async (spec) => {
        if (spec.photoData) {
          const img = new Image();
          img.src = spec.photoData;
          await img.decode();
          spec.photo = img;
        }
        window.motion = createStudioMotion(
          document.querySelector("canvas"),
          spec,
        );
        return { style: motion.style, titleFits: motion.titleFits };
      },
      {
        scene: plan.scenes[scene.index],
        timed: scene,
        hasMedia: !!visual,
        photoData,
      },
    );
    if (!info.titleFits) throw new Error("Headline does not fit the frame");
    encoder = spawn(
      "ffmpeg",
      [
        "-y",
        "-v",
        "error",
        "-f",
        "image2pipe",
        "-framerate",
        String(fps),
        "-i",
        "pipe:0",
        "-an",
        "-c:v",
        "qtrle",
        overlay,
      ],
      { stdio: ["pipe", "ignore", "pipe"], env },
    );
    activeProcesses.add(encoder);
    encoder.stderr.on("data", (d) => (stderr = (stderr + d).slice(-2000)));
    encoder.stdin.on("error", (e) => {
      encoderFailure = e;
    });
    const done = new Promise((resolve, reject) => {
      encoder.once("error", reject);
      encoder.once("close", (code) =>
        code === 0
          ? resolve()
          : reject(new Error(`Motion encoding failed: ${stderr}`)),
      );
    });
    // Attach immediately so an early process failure cannot become unhandled.
    done.catch((e) => {
      encoderFailure = e;
    });
    for (let frame = 0; frame < frames; frame++) {
      if (cancelled()) throw new Error("Stopped by user");
      if (encoderFailure) throw encoderFailure;
      const png = await page.evaluate((t) => {
        motion.render(t);
        return document
          .querySelector("canvas")
          .toDataURL("image/png")
          .split(",")[1];
      }, frame / fps);
      await new Promise((resolve, reject) =>
        encoder.stdin.write(Buffer.from(png, "base64"), (e) =>
          e ? reject(e) : resolve(),
        ),
      );
    }
    encoder.stdin.end();
    await done;
    await page.evaluate(() => motion.dispose());
    await browser.close();
    browser = null;
    if (cancelled()) throw new Error("Stopped by user");
    const focus = Math.max(0, Math.min(1, scene.visualFocus ?? 0.5));
    let args = ["-y"];
    if (visual)
      args.push(
        ...(scene.visualKind === "image"
          ? ["-loop", "1"]
          : ["-ss", String(scene.visualStart || 0)]),
        "-i",
        visual,
      );
    args.push("-i", overlay, "-i", path.join(dir, `voice${scene.index}.wav`));
    let filter;
    if (visual) {
      const move =
        scene.cameraMove ||
        (scene.visualMotion === "pull"
          ? "pull-back"
          : scene.visualMotion === "hold"
            ? "hold"
            : "push-in");
      filter =
        scene.visualKind === "image"
          ? cameraFilter(width, height, frames, focus, move, fps)
          : `${cropToFrame(width, height, focus)},fps=${fps},tpad=stop_mode=clone:stop_duration=${scene.duration}`;
      if (photoData)
        filter += ",boxblur=18:2,eq=brightness=-0.2:saturation=0.65";
      filter = `[0:v]${filter}[base];[base][1:v]overlay=shortest=1,format=yuv420p[v]`;
    } else filter = "[0:v]format=yuv420p[v]";
    args.push(
      "-filter_complex",
      filter,
      "-map",
      "[v]",
      "-map",
      `${visual ? 2 : 1}:a`,
      "-t",
      String(scene.duration),
      "-af",
      `adelay=${Math.round(scene.head * 1000)}:all=1,highpass=f=90,acompressor=threshold=0.125:ratio=2,apad`,
      "-ar",
      "48000",
      "-r",
      "60",
      "-c:v",
      "libx264",
      "-preset",
      "veryfast",
      "-pix_fmt",
      "yuv420p",
      "-c:a",
      "aac",
      path.join(dir, `scene${scene.index}.mp4`),
    );
    await run("ffmpeg", args, { cwd: dir });
    return info;
  } finally {
    if (encoder) {
      activeProcesses.delete(encoder);
      if (encoder.exitCode === null) encoder.kill("SIGKILL");
    }
    await browser?.close().catch(() => {});
    fs.rmSync(overlay, { force: true });
    fs.rmSync(photoFile, { force: true });
  }
}
