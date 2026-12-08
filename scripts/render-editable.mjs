import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { renderMotionScene, assembleMotion } from "./lib/motion-render.mjs";
const dir = path.dirname(fileURLToPath(import.meta.url));
const read = (name) =>
  JSON.parse(fs.readFileSync(path.join(dir, name), "utf8"));
const plan = read("plan.json"),
  timeline = read("timeline.json");
if (timeline.version !== 1 || timeline.scenes.length !== plan.scenes.length)
  throw new Error("Keep a plan entry and timing entry for each scene.");
for (const [index, scene] of timeline.scenes.entries()) {
  scene.index = index;
  for (const key of ["shotStyle", "cameraMove", "transition", "motionStyle", "textAnimation", "effectAnimation"]) {
    if (plan.scenes[index][key] !== undefined)
      scene[key] = plan.scenes[index][key];
  }
  let source;
  if (scene.visualId) {
    if (!/^[0-9a-f-]{36}$/i.test(scene.visualId))
      throw new Error("Invalid visual ID");
    source = path.join(dir, "visuals", scene.visualId);
  }
  await renderMotionScene(dir, plan, timeline, scene, source);
}
await assembleMotion(dir, timeline.scenes, timeline.music);
console.log(path.join(dir, "output.mp4"));
