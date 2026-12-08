import { spawn } from "node:child_process";
let cached,
  checked = 0,
  checking,
  login;
const command = () => process.env.CLAUDE_BIN || "claude";
const environment = () =>
  Object.fromEntries(
    ["HOME", "PATH", "TMPDIR", "LANG"]
      .filter((k) => process.env[k])
      .map((k) => [k, process.env[k]]),
  );
export async function connectionStatus() {
  if (Date.now() - checked < 10000) return cached;
  if (checking) return checking;
  checking = new Promise((resolve) => {
    let text = "";
    const child = spawn(command(), ["auth", "status"], {
      env: environment(),
      stdio: ["ignore", "pipe", "ignore"],
    });
    const timer = setTimeout(() => child.kill("SIGTERM"), 8000);
    const finish = (value) => {
      clearTimeout(timer);
      cached = {
        claude: value,
        telegram: !!(
          process.env.TELEGRAM_BOT_TOKEN &&
          process.env.TELEGRAM_USER_ID &&
          process.env.TELEGRAM_CHAT_ID
        ),
      };
      checked = Date.now();
      checking = null;
      resolve(cached);
    };
    child.stdout.on("data", (d) => (text = (text + d).slice(-20000)));
    child.on("error", () => finish(false));
    child.on("close", (code) => {
      try {
        const result = JSON.parse(text);
        finish(code === 0 && result.loggedIn === true);
      } catch {
        finish(false);
      }
    });
  });
  return checking;
}
export function connectClaude() {
  if (login) return Promise.resolve({ started: true });
  return new Promise((resolve, reject) => {
    const child = spawn(command(), ["auth", "login"], {
      env: environment(),
      stdio: "ignore",
    });
    login = child;
    const timer = setTimeout(() => child.kill("SIGTERM"), 10 * 60 * 1000);
    timer.unref();
    child.on("spawn", () => resolve({ started: true }));
    child.on("error", () => {
      clearTimeout(timer);
      login = null;
      checked = 0;
      reject(
        new Error("Claude could not start. Check the local installation."),
      );
    });
    child.on("close", () => {
      clearTimeout(timer);
      login = null;
      checked = 0;
    });
  });
}
