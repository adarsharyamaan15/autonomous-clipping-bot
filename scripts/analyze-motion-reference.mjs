import fs from "node:fs";
import path from "node:path";
import { measureActivity } from "../lib/video-quality.mjs";
import { run } from "../lib/core.mjs";
const [reference, output, comparison] = process.argv.slice(2);
if (!reference || !output)
  throw new Error(
    "Usage: node scripts/analyze-motion-reference.mjs reference.mp4 output-directory [generated.mp4]",
  );
fs.mkdirSync(output, { recursive: true });
const activity = await measureActivity(path.resolve(reference), output);
const report = {
  reference: path.basename(reference),
  activity,
  cutCandidates: activity.filter((f) => f.change > 0.12),
  note: "Pixel activity identifies candidate cuts, not subjects or a guaranteed style match. Compare equivalent clips only. Local files stay local.",
};
if (comparison) {
  report.generated = await measureActivity(path.resolve(comparison), output);
  const n = Math.min(activity.length, report.generated.length);
  report.meanActivityDifference = n
    ? activity
        .slice(0, n)
        .reduce(
          (sum, f, i) => sum + Math.abs(f.change - report.generated[i].change),
          0,
        ) / n
    : null;
}
await run("ffmpeg", [
  "-y",
  "-i",
  path.resolve(reference),
  "-vf",
  "fps=1/2,scale=270:-2,tile=4x4:padding=8:margin=8",
  "-frames:v",
  "1",
  path.join(output, "reference-sheet.jpg"),
]);
fs.writeFileSync(
  path.join(output, "reference.json"),
  JSON.stringify(report, null, 2),
);
console.log(path.resolve(output, "reference.json"));
