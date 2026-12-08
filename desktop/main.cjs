const {
  app,
  BrowserWindow,
  dialog,
  ipcMain,
  safeStorage,
  powerSaveBlocker,
} = require("electron");
const { spawn } = require("node:child_process");
const path = require("node:path"),
  fs = require("node:fs"),
  net = require("node:net");
const { randomBytes } = require("node:crypto");
let backend, window, origin, keepAwake;
let stoppingBackend = false;
const root = path.resolve(__dirname, "..");
const { validConfig } = require("./settings.cjs");
app.setName("Studio");
const packaged =
  app.isPackaged || path.resolve(process.resourcesPath, "app") === root;
const studioSupport = path.join(app.getPath("appData"), "Studio");
const dataDir = packaged
  ? path.join(studioSupport, "Data")
  : path.join(root, ".data");
const desktopProfile = packaged
  ? studioSupport
  : path.join(dataDir, "desktop-profile");
fs.mkdirSync(desktopProfile, { recursive: true, mode: 0o700 });
app.setPath("userData", desktopProfile);
const toolsDir =
  process.env.STUDIO_TOOLS_DIR || path.join(studioSupport, "Tools");
const vault = path.join(dataDir, "connections.enc");
let config = {};
function fromStudio(event) {
  if (
    !window ||
    event.sender !== window.webContents ||
    event.senderFrame !== window.webContents.mainFrame ||
    new URL(event.senderFrame.url).origin !== origin
  )
    throw new Error("Untrusted settings request");
}
if (!app.requestSingleInstanceLock()) app.quit();
else
  app.whenReady().then(async () => {
    try {
      if (fs.existsSync(vault)) {
        if (!safeStorage.isEncryptionAvailable())
          throw new Error("Secure storage is unavailable");
        config = validConfig(
          JSON.parse(safeStorage.decryptString(fs.readFileSync(vault))),
        );
      }
      const port = await new Promise((resolve, reject) => {
        const s = net.createServer();
        s.on("error", reject);
        s.listen(0, "127.0.0.1", () => {
          const p = s.address().port;
          s.close(() => resolve(p));
        });
      });
      const sessionToken = randomBytes(32).toString("hex");
      origin = `http://127.0.0.1:${port}`;
      const env = {
        ...process.env,
        ...config,
        STUDIO_DESKTOP_TOKEN: sessionToken,
        STUDIO_DATA_DIR: dataDir,
        STUDIO_TOOLS_DIR: toolsDir,
        ELECTRON_RUN_AS_NODE: "1",
        NODE_ENV: "production",
        PORT: String(port),
        PATH: `${root}/node_modules/.bin:${process.env.HOME}/.local/bin:/opt/homebrew/bin:/usr/local/bin:${process.env.PATH}`,
      };
      const models = [
        path.join(toolsDir, "models", "ggml-base.en.bin"),
        path.join(root, "models", "ggml-base.en.bin"),
      ];
      if (!env.WHISPER_MODEL)
        env.WHISPER_MODEL = models.find((model) => fs.existsSync(model)) || "";
      backend = spawn(process.execPath, [path.join(root, "server.mjs")], {
        cwd: root,
        env,
        stdio: ["ignore", "ignore", "pipe", "ipc"],
        detached: true,
      });
      let startupError = "";
      let spawnFailed = false;
      backend.stderr.on("data", (chunk) => {
        startupError = (startupError + chunk).slice(-4000);
      });
      backend.on("error", () => {
        spawnFailed = true;
      });
      let ready = false;
      for (let i = 0; i < 150; i++) {
        if (
          spawnFailed ||
          backend.exitCode !== null ||
          backend.signalCode !== null
        ) {
          if (startupError.includes("already owns this data directory"))
            throw new Error(
              "Another Studio window is using these projects. Open that window or quit it before launching this copy.",
            );
          throw new Error(
            "Studio's background service stopped while starting. Check the Desktop installation and try again.",
          );
        }
        try {
          if (
            (
              await fetch(origin + "/api/state", {
                headers: { "X-Studio-Session": sessionToken },
                signal: AbortSignal.timeout(1000),
              })
            ).ok
          ) {
            ready = true;
            break;
          }
        } catch {}
        await new Promise((r) => setTimeout(r, 200));
      }
      if (!ready)
        throw new Error(
          "The studio could not start. Check the local installation.",
        );
      ipcMain.handle("studio:save-settings", (event, input) => {
        fromStudio(event);
        validConfig(input);
        if (!safeStorage.isEncryptionAvailable())
          throw new Error(
            "Secure storage unavailable. Settings were not saved.",
          );
        const next = { ...config, ...input };
        fs.mkdirSync(path.dirname(vault), { recursive: true, mode: 0o700 });
        fs.writeFileSync(
          vault + ".tmp",
          safeStorage.encryptString(JSON.stringify(next)),
          { mode: 0o600 },
        );
        fs.renameSync(vault + ".tmp", vault);
        config = next;
        backend.send({ type: "settings", values: next });
        return { saved: true };
      });
      ipcMain.handle("studio:settings-status", (event) => {
        fromStudio(event);
        return {
          encrypted: safeStorage.isEncryptionAvailable(),
          telegram: !!config.TELEGRAM_BOT_TOKEN,
          youtube: !!config.YOUTUBE_API_KEY,
          remoteMake: config.TELEGRAM_ALLOW_MAKE === "1",
          remoteResearch: config.TELEGRAM_RESEARCH === "1",
          model: config.OLLAMA_MODEL || "qwen3:4b",
        };
      });
      window = new BrowserWindow({
        width: 1280,
        height: 900,
        minWidth: 650,
        minHeight: 650,
        title: "Studio",
        backgroundColor: "#080808",
        webPreferences: {
          preload: path.join(__dirname, "preload.cjs"),
          nodeIntegration: false,
          contextIsolation: true,
          sandbox: true,
        },
      });
      window.webContents.session.webRequest.onBeforeSendHeaders(
        (details, cb) => {
          if (new URL(details.url).origin === origin)
            details.requestHeaders["X-Studio-Session"] = sessionToken;
          cb({ requestHeaders: details.requestHeaders });
        },
      );
      window.webContents.session.webRequest.onBeforeRequest((details, cb) =>
        cb({ cancel: new URL(details.url).origin !== origin }),
      );
      window.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
      window.webContents.on("will-navigate", (e, target) => {
        if (new URL(target).origin !== origin) e.preventDefault();
      });
      window.webContents.session.setPermissionRequestHandler((_wc, _p, cb) =>
        cb(false),
      );
      keepAwake = powerSaveBlocker.start("prevent-app-suspension");
      await window.loadURL(origin);
      backend.once("exit", () => {
        if (stoppingBackend || !window || window.isDestroyed()) return;
        dialog.showErrorBox(
          "Studio",
          "The background service stopped. Reopen Studio to continue.",
        );
        app.quit();
      });
    } catch (e) {
      dialog.showErrorBox("Studio", e.message);
      app.quit();
    }
  });
app.on("second-instance", () => {
  if (!window || window.isDestroyed()) return;
  if (window.isMinimized()) window.restore();
  window.show();
  window.focus();
});
app.on("window-all-closed", () => app.quit());
app.on("before-quit", (event) => {
  if (keepAwake !== undefined) {
    powerSaveBlocker.stop(keepAwake);
    keepAwake = undefined;
  }
  if (!backend?.pid || backend.exitCode !== null || backend.signalCode !== null)
    return;
  event.preventDefault();
  if (stoppingBackend) return;
  stoppingBackend = true;
  const timeout = setTimeout(() => {
    try {
      process.kill(-backend.pid, "SIGKILL");
    } catch {
      backend.kill("SIGKILL");
    }
  }, 1500);
  backend.once("exit", () => {
    clearTimeout(timeout);
    app.quit();
  });
  try {
    process.kill(-backend.pid, "SIGTERM");
  } catch {
    backend.kill("SIGTERM");
  }
});

process.on("SIGTERM", () => app.quit());
process.on("SIGINT", () => app.quit());
