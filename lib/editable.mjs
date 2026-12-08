import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { run } from "./core.mjs";
const root = fileURLToPath(new URL("../", import.meta.url));
export async function archiveEditable(data, id, videos) {
  const original = path.join(data, "originals", id);
  if (!fs.existsSync(path.join(original, "timeline.json")))
    throw new Error(
      "Render this video with the current version to create an editable project.",
    );
  const timeline = JSON.parse(
    fs.readFileSync(path.join(original, "timeline.json"), "utf8"),
  );
  const staging = fs.mkdtempSync(path.join(os.tmpdir(), "studio-editable-"));
  const folder = path.join(staging, "Editable Studio Reel"),
    archive = path.join(staging, "Studio-Reel.zip");
  fs.mkdirSync(folder);
  try {
    for (const file of [
      "plan.json",
      "timeline.json",
      "credits.json",
      ...(timeline.music === false ? [] : ["music-and-cues.wav"]),
      ...timeline.scenes.map((_, i) => `voice${i}.wav`),
    ])
      fs.copyFileSync(path.join(original, file), path.join(folder, file));
    fs.cpSync(path.join(original, "fonts"), path.join(folder, "fonts"), {
      recursive: true,
    });
    fs.mkdirSync(path.join(folder, "lib"));
    fs.mkdirSync(path.join(folder, "visuals"));
    for (const name of [
      "core",
      "processes",
      "motion",
      "motion-audio",
      "motion-render",
      "motion-browser",
      "motion-catalog",
    ])
      fs.copyFileSync(
        path.join(root, "lib", name + ".mjs"),
        path.join(folder, "lib", name + ".mjs"),
      );
    fs.copyFileSync(
      path.join(root, "lib/motion-canvas.js"),
      path.join(folder, "lib/motion-canvas.js"),
    );
    fs.copyFileSync(path.join(root, "lib/motion-presets.js"), path.join(folder, "lib/motion-presets.js"));
    fs.mkdirSync(path.join(folder, "vendor"));
    for (const name of ["huashu", "sounds"])
      fs.cpSync(
        path.join(root, "vendor", name),
        path.join(folder, "vendor", name),
        { recursive: true },
      );
    fs.copyFileSync(
      path.join(root, "vendor/earshot/LICENSE"),
      path.join(folder, "vendor/sounds/EARSHOT-LICENSE.txt"),
    );
    fs.writeFileSync(
      path.join(folder, "package.json"),
      JSON.stringify(
        {
          private: true,
          type: "module",
          dependencies: {
            "playwright-core": JSON.parse(
              fs.readFileSync(
                path.join(root, "node_modules/playwright-core/package.json"),
                "utf8",
              ),
            ).version,
          },
        },
        null,
        2,
      ),
    );
    for (const id of new Set(
      timeline.scenes.map((scene) => scene.visualId).filter(Boolean),
    )) {
      if (
        !/^[0-9a-f-]{36}$/i.test(id) ||
        !videos.some((asset) => asset.id === id)
      )
        throw new Error("A reel visual is no longer in the project library.");
      fs.copyFileSync(
        path.join(data, id, "source"),
        path.join(folder, "visuals", id),
      );
    }
    fs.copyFileSync(
      path.join(root, "scripts/render-editable.mjs"),
      path.join(folder, "render.mjs"),
    );
    fs.writeFileSync(
      path.join(folder, "README.txt"),
      "Editable Studio reel\n\nEdit headlines, motionStyle and motionLabels in plan.json. Adjust caption times, visual start times and cue times in timeline.json. Narration changes require replacement voice WAVs and updated timings.\n\nRequires Node.js 22+, FFmpeg with libass, and installed Google Chrome for enhanced motion. Run npm install once, then node render.mjs. Browser rendering is isolated and offline. Set scene renderer to classic in timeline.json to use the original renderer. The music track is regenerated from the edited cues. Keep fonts and vendor licenses with the project.\n",
    );
    await run("/usr/bin/ditto", ["-c", "-k", "--keepParent", folder, archive], {
      timeout: 300000,
    });
    return {
      archive,
      cleanup: () => fs.rmSync(staging, { recursive: true, force: true }),
    };
  } catch (error) {
    fs.rmSync(staging, { recursive: true, force: true });
    throw error;
  }
}
