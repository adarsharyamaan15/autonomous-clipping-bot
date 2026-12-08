import fs from "node:fs";
import path from "node:path";
import { run } from "./core.mjs";
import { fileURLToPath } from "node:url";
const soundRoot = fileURLToPath(new URL("../vendor/sounds/", import.meta.url));
function loadEffects() {
  const manifest = JSON.parse(
    fs.readFileSync(path.join(soundRoot, "manifest.json"), "utf8"),
  );
  return Object.fromEntries(
    Object.entries(manifest).map(([name, meta]) => {
      const wav = fs.readFileSync(path.join(soundRoot, name + ".wav"));
      let offset = 12,
        data;
      while (offset + 8 <= wav.length) {
        const size = wav.readUInt32LE(offset + 4);
        if (wav.toString("ascii", offset, offset + 4) === "data") {
          data = wav.subarray(offset + 8, offset + 8 + size);
          break;
        }
        offset += 8 + size + (size % 2);
      }
      if (!data) throw new Error("Invalid bundled sound effect");
      return [name, { bytes: data, peak: meta.peakSeconds || 0 }];
    }),
  );
}

const RATE = 48000;
const TAU = 2 * Math.PI;
const CHORDS = [
  [110, 130.81, 164.81],
  [87.31, 110, 130.81],
  [130.81, 164.81, 196],
  [98, 123.47, 146.83],
];
function soundtrack(duration, starts, cues, styles = [], transitions = []) {
  const effects = loadEffects();
  const events = cues.map((time, i) => {
    const name = styles[i] === "depth" ? "land" : "focus";
    return { time: Math.max(0, time - effects[name].peak), ...effects[name] };
  });
  starts.forEach((time, i) => {
    if (i > 0 && transitions[i] && transitions[i] !== "cut")
      events.push({
        time: Math.max(0, time + 0.12 - effects.reveal.peak),
        ...effects.reveal,
      });
  });
  const frames = Math.ceil(duration * RATE);
  const wav = Buffer.alloc(44 + frames * 2);
  wav.write("RIFF", 0);
  wav.writeUInt32LE(wav.length - 8, 4);
  wav.write("WAVEfmt ", 8);
  wav.writeUInt32LE(16, 16);
  wav.writeUInt16LE(1, 20);
  wav.writeUInt16LE(1, 22);
  wav.writeUInt32LE(RATE, 24);
  wav.writeUInt32LE(RATE * 2, 28);
  wav.writeUInt16LE(2, 32);
  wav.writeUInt16LE(16, 34);
  wav.write("data", 36);
  wav.writeUInt32LE(frames * 2, 40);
  let scene = 0,
    noise = 0x91abc;
  for (let n = 0; n < frames; n++) {
    const t = n / RATE;
    while (scene + 1 < starts.length && t >= starts[scene + 1]) scene++;
    const chord = CHORDS[Math.floor(t / 2) % CHORDS.length];
    const beat = t % 0.5,
      off = (t + 0.25) % 0.5;
    const fade = Math.min(1, t / 0.24, Math.max(0, (duration - t) / 1.2));
    const pulse = 0.55 + 0.45 * Math.min(1, beat / 0.12);
    noise = (Math.imul(noise, 1664525) + 1013904223) >>> 0;
    const random = noise / 2147483648 - 1;
    const bed =
      chord.reduce(
        (sum, f) =>
          sum +
          Math.sin(TAU * f * t) +
          0.16 * Math.sin(TAU * (f * 2 + 0.23) * t),
        0,
      ) *
      0.017 *
      pulse;
    const drums =
      scene === 4
        ? 0
        : 0.08 *
            Math.exp(-beat * 26) *
            Math.sin(TAU * (48 * beat + 2 * (1 - Math.exp(-beat * 40)))) +
          0.012 * random * Math.exp(-off * 54);
    let cue = 0;
    for (const event of events) {
      const frame = Math.floor((t - event.time) * RATE);
      if (frame >= 0 && frame * 2 + 2 <= event.bytes.length)
        cue += event.bytes.readInt16LE(frame * 2) / 32768;
    }
    const bass = 0.032 * Math.sin(TAU * chord[0] * 0.5 * t) * pulse;
    wav.writeInt16LE(
      Math.round(
        Math.max(-1, Math.min(1, (bed + drums + cue + bass) * fade)) * 32767,
      ),
      44 + n * 2,
    );
  }
  return wav;
}
export async function mixMotionAudio(
  dir,
  duration,
  starts,
  cues = starts,
  styles = [],
  transitions = [],
) {
  fs.writeFileSync(
    path.join(dir, "music-and-cues.wav"),
    soundtrack(duration, starts, cues, styles, transitions),
  );
  await run(
    "ffmpeg",
    [
      "-y",
      "-i",
      "picture-and-voice.mp4",
      "-i",
      "music-and-cues.wav",
      "-filter_complex",
      "[0:a]asplit=2[voice][key];[1:a][key]sidechaincompress=threshold=0.025:ratio=6:attack=15:release=250[bed];[voice][bed]amix=inputs=2:duration=first:normalize=0,loudnorm=I=-14:TP=-1.8:LRA=11[mix]",
      "-map",
      "0:v",
      "-map",
      "[mix]",
      "-c:v",
      "copy",
      "-c:a",
      "aac",
      "-b:a",
      "256k",
      "-ar",
      "48000",
      "-movflags",
      "+faststart",
      "output.partial.mp4",
    ],
    { cwd: dir },
  );
}
