import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { fileURLToPath } from "node:url";
import { execFileSync } from "node:child_process";
const root = fileURLToPath(new URL("../", import.meta.url));
if (process.platform !== "darwin")
  throw new Error("Build the Studio package on macOS.");
const destination = path.resolve(process.argv[2] || path.join(root, "dist"));
fs.mkdirSync(destination, { recursive: true });
const temporary = fs.mkdtempSync(path.join(os.tmpdir(), "studio-package-"));
const folder = path.join(temporary, "Studio for macOS");
const bundle = path.join(folder, "Studio.app");
const resources = path.join(bundle, "Contents/Resources/app");
const archive = path.join(destination, `Studio-macOS-${process.arch}.zip`);
const pendingArchive = `${archive}.${process.pid}.tmp`;
const run = (bin, args, options = {}) =>
  execFileSync(bin, args, { stdio: "inherit", ...options });
try {
  fs.mkdirSync(folder);
  run("/usr/bin/ditto", [
    path.join(root, "node_modules/electron/dist/Electron.app"),
    bundle,
  ]);
  fs.mkdirSync(resources, { recursive: true });
  for (const name of [
    "app",
    "Geist-OFL.txt",
    "desktop",
    "lib",
    "vendor",
    "public",
    "scripts",
    "package.json",
    "package-lock.json",
    "server.mjs",
  ])
    fs.cpSync(path.join(root, name), path.join(resources, name), {
      recursive: true,
    });
  fs.cpSync(path.join(root, ".next"), path.join(resources, ".next"), {
    recursive: true,
    filter: (source) => !/[\\/](cache|dev)$/.test(source),
  });
  const installed = execFileSync(
    "npm",
    ["ls", "--omit=dev", "--all", "--parseable"],
    {
      cwd: root,
      encoding: "utf8",
    },
  );
  for (const dependency of installed.trim().split(/\r?\n/)) {
    const relative = path.relative(root, dependency);
    if (!relative) continue;
    if (
      !relative.startsWith(`node_modules${path.sep}`) ||
      fs.realpathSync(dependency) !== dependency
    ) {
      throw new Error(`Cannot package external dependency: ${dependency}`);
    }
    fs.cpSync(dependency, path.join(resources, relative), {
      recursive: true,
      filter: (source) =>
        source === dependency || path.basename(source) !== "node_modules",
    });
  }
  for (const name of ["LICENSE", "LICENSES.chromium.html"])
    fs.copyFileSync(
      path.join(root, "node_modules/electron/dist", name),
      path.join(folder, "Electron-" + name),
    );
  fs.renameSync(
    path.join(bundle, "Contents/MacOS/Electron"),
    path.join(bundle, "Contents/MacOS/Studio"),
  );
  const info = path.join(bundle, "Contents/Info.plist");
  for (const [key, value] of [
    ["CFBundleExecutable", "Studio"],
    ["CFBundleDisplayName", "Studio"],
    ["CFBundleName", "Studio"],
    ["CFBundleIdentifier", "org.localclipping.studio"],
  ])
    run("/usr/bin/plutil", ["-replace", key, "-string", value, info]);
  run("/usr/bin/codesign", ["--force", "--deep", "--sign", "-", bundle]);
  fs.copyFileSync(
    path.join(root, "Setup Local Tools.command"),
    path.join(folder, "Setup Local Tools.command"),
  );
  fs.chmodSync(path.join(folder, "Setup Local Tools.command"), 0o755);
  for (const name of ["GETTING_STARTED.txt", "THIRD_PARTY_NOTICES.txt"])
    fs.copyFileSync(path.join(root, name), path.join(folder, name));
  run("/usr/bin/ditto", [
    "-c",
    "-k",
    "--sequesterRsrc",
    "--keepParent",
    folder,
    pendingArchive,
  ]);
  fs.renameSync(pendingArchive, archive);
  console.log(archive);
} finally {
  fs.rmSync(pendingArchive, { force: true });
  fs.rmSync(temporary, { recursive: true, force: true });
}
