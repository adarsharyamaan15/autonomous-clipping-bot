import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { spawn } from "node:child_process";
import { run } from "./core.mjs";
import { activeProcesses } from "./processes.mjs";

export const LOCAL_MODEL = "qwen3:4b";
const endpoint = "http://127.0.0.1:11434";
const script = fileURLToPath(
  new URL("../scripts/kokoro-voice.py", import.meta.url),
);
const tools = () =>
  process.env.STUDIO_TOOLS_DIR ||
  path.join(process.env.HOME || "", "Library/Application Support/Studio/Tools");
function kokoroFiles() {
  return {
    python:
      process.env.KOKORO_PYTHON || path.join(tools(), "kokoro/bin/python"),
    models: process.env.KOKORO_MODELS || path.join(tools(), "models"),
  };
}
export function narrationEngine() {
  const { python, models } = kokoroFiles();
  return fs.existsSync(python) &&
    ["kokoro-v1.0.onnx", "voices-v1.0.bin"].every((name) =>
      fs.existsSync(path.join(models, name)),
    )
    ? "Kokoro"
    : "macOS";
}
export async function narrate(
  source,
  target,
  cwd,
  useKokoro = true,
  cancelled = () => false,
  macVoice = "Samantha",
) {
  const engine = useKokoro ? narrationEngine() : "macOS";
  const output = path.join(cwd, target);
  fs.rmSync(output, { force: true });
  let kokoroFailure;
  if (engine === "Kokoro") {
    const { python, models } = kokoroFiles();
    try {
      await run(python, [script, models, source, target], {
        cwd,
        timeout: 120000,
      });
      if (!(fs.statSync(output).size > 44))
        throw new Error("Kokoro returned no audio.");
      return engine;
    } catch (error) {
      if (cancelled()) throw error;
      kokoroFailure = error;
      fs.rmSync(output, { force: true });
    }
  }
  if (cancelled()) throw new Error("Stopped by user");
  const aiff = target.replace(/\.wav$/, ".aiff");
  const intermediate = path.join(cwd, aiff);
  fs.rmSync(intermediate, { force: true });
  try {
    if (!["Samantha", "Daniel", "Karen"].includes(macVoice))
      throw new Error("Choose a supported Mac voice.");
    await run(
      "/usr/bin/say",
      ["-v", macVoice, "-r", "175", "-f", source, "-o", aiff],
      {
        cwd,
        timeout: 120000,
      },
    );
    await run("ffmpeg", ["-y", "-i", aiff, "-c:a", "pcm_s16le", target], {
      cwd,
      timeout: 30000,
    });
    if (!(fs.statSync(output).size > 44))
      throw new Error("macOS returned no audio.");
  } catch (error) {
    if (!kokoroFailure || cancelled()) throw error;
    throw new Error(
      `Kokoro narration failed. macOS fallback also failed: ${error.message}`,
      {
        cause: kokoroFailure,
      },
    );
  } finally {
    fs.rmSync(intermediate, { force: true });
  }
  return "macOS";
}
async function modelList() {
  try {
    const response = await fetch(endpoint + "/api/tags", {
      signal: AbortSignal.timeout(1500),
      redirect: "error",
    });
    if (response.ok) return (await response.json()).models || [];
  } catch {}
  return null;
}
export async function localStatus() {
  const models = await modelList();
  const model = process.env.OLLAMA_MODEL || LOCAL_MODEL;
  return {
    ollama: models !== null,
    model,
    modelReady: !!models?.some(
      (item) =>
        (item.name === model || item.name === `${model}:latest`) &&
        !item.remote_host &&
        !item.remote_model,
    ),
    narration: narrationEngine(),
    whisper: !!process.env.WHISPER_MODEL,
  };
}
let starting;
async function startOllama() {
  if (starting) return starting;
  starting = (async () => {
    const child = spawn("ollama", ["serve"], {
      env: {
        HOME: process.env.HOME,
        PATH: process.env.PATH,
        OLLAMA_HOST: "127.0.0.1:11434",
        OLLAMA_NO_CLOUD: "1",
      },
      stdio: "ignore",
    });
    activeProcesses.add(child);
    let failed = false;
    child.once("error", () => {
      failed = true;
      activeProcesses.delete(child);
    });
    child.once("exit", () => {
      failed = true;
      activeProcesses.delete(child);
    });
    for (let i = 0; i < 25 && !failed; i++) {
      if ((await modelList()) !== null) return;
      await new Promise((resolve) => setTimeout(resolve, 250));
    }
    throw new Error(
      "Ollama is unavailable. Run Setup Local Tools, then try again.",
    );
  })();
  try {
    await starting;
  } finally {
    starting = null;
  }
}
export async function connectLocal() {
  if ((await modelList()) === null) await startOllama();
  return localStatus();
}
export async function askLocal(prompt, schema) {
  const model = process.env.OLLAMA_MODEL || LOCAL_MODEL;
  if (/:cloud$|cloud/i.test(model))
    throw new Error("Choose a downloaded local Ollama model.");
  if (!(await connectLocal()).modelReady)
    throw new Error(
      `Install the local model with ollama pull ${model}, then resume.`,
    );
  const response = await fetch(endpoint + "/api/generate", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      model,
      system:
        "Return only the requested structured object. Omit optional fields when unknown. Never fill sourceIds or visualId with placeholders. If no evidence sources are supplied, omit sourceIds. Use only the motion styles explicitly described in the request.",
      prompt,
      format: schema,
      stream: false,
      think: false,
      options: { num_ctx: 8192, temperature: 0.35 },
    }),
    signal: AbortSignal.timeout(900000),
    redirect: "error",
  });
  if (!response.ok)
    throw new Error(
      `Ollama could not generate a response (${response.status}). Check the local model and available memory.`,
    );
  const body = await response.json();
  if (
    body.remote_host ||
    body.remote_model ||
    typeof body.response !== "string"
  )
    throw new Error("Ollama did not return a local response.");
  return body.response;
}
