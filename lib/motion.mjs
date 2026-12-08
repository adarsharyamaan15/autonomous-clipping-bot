import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
export const MOTION_FPS = 60;
export function prepareMotionFonts(dir) {
  const target = path.join(dir, "fonts");
  fs.mkdirSync(target, { recursive: true });
  fs.copyFileSync(
    fileURLToPath(new URL("../Geist-OFL.txt", import.meta.url)),
    path.join(target, "OFL.txt"),
  );
  fs.copyFileSync(
    fileURLToPath(
      new URL(
        "../node_modules/next/dist/compiled/@vercel/og/Geist-Regular.ttf",
        import.meta.url,
      ),
    ),
    path.join(target, "Geist-Regular.ttf"),
  );
}
export const CANVAS = "0xF7F9FC";
const INK = "30150B",
  BLUE = "EB6325",
  GREEN = "81B910",
  CANVAS_ASS = "FCF9F7",
  SKY = "FFE8DC",
  MINT = "EAF5D9";
const ACTS = [
  "DISCOVER",
  "FIND",
  "LEARN",
  "BUILD",
  "CONTROL",
  "DELIVER",
  "NEXT",
];
const assTime = (seconds) => {
  const n = Math.round(Math.max(0, seconds) * 100);
  return `${Math.floor(n / 360000)}:${String(Math.floor(n / 6000) % 60).padStart(2, "0")}:${String(Math.floor(n / 100) % 60).padStart(2, "0")}.${String(n % 100).padStart(2, "0")}`;
};
const clean = (text) =>
  String(text || "")
    .replace(/[{}\\\r\n]/g, " ")
    .trim();
const line = (layer, start, end, content) =>
  `Dialogue: ${layer},${assTime(start)},${assTime(end)},Default,,0,0,0,,${content}`;
const rect = (x, y, w, h) =>
  `m ${x} ${y} l ${x + w} ${y} ${x + w} ${y + h} ${x} ${y + h} ${x} ${y}`;
function circle(x, y, r) {
  const c = Math.round(r * 0.5523);
  return `m ${x + r} ${y} b ${x + r} ${y + c} ${x + c} ${y + r} ${x} ${y + r} b ${x - c} ${y + r} ${x - r} ${y + c} ${x - r} ${y} b ${x - r} ${y - c} ${x - c} ${y - r} ${x} ${y - r} b ${x + c} ${y - r} ${x + r} ${y - c} ${x + r} ${y}`;
}
function vector(path, color, extra = "") {
  const placement = extra.includes("\\move(") ? "" : "\\pos(0,0)";
  return `{\\an7${placement}\\bord0\\shad0\\1c&H${color}&${extra}\\p1}${path}{\\p0}`;
}
function wrap(value, max) {
  const lines = [];
  let current = "";
  for (const word of clean(value).split(/\s+/)) {
    if (current && current.length + word.length + 1 > max) {
      lines.push(current);
      current = "";
    }
    current = current ? `${current} ${word}` : word;
  }
  if (current) lines.push(current);
  return lines;
}
export function motionFrame(width, height) {
  return width > height
    ? { x: 1010, y: 200, w: 780, h: 660 }
    : { x: 96, y: 690, w: 888, h: 690 };
}
export function cropToFrame(width, height, focus = 0.5) {
  return `scale=${width}:${height}:force_original_aspect_ratio=increase,crop=${width}:${height}:(iw-ow)*${focus}`;
}
export function motionFilter(
  width,
  height,
  hasMedia,
  duration,
  ass,
  extend = false,
  punchAt,
) {
  const card = motionFrame(width, height);
  const punch = Number.isFinite(punchAt)
    ? `fps=${MOTION_FPS},zoompan=z='1+0.085*exp(-pow((on/${MOTION_FPS}-${punchAt.toFixed(3)})/0.32,2))':x='iw/2-iw/zoom/2':y='ih/2-ih/zoom/2':d=1:s=${card.w}x${card.h}:fps=${MOTION_FPS},`
    : "";
  const frame = hasMedia
    ? `scale=${card.w}:${card.h}:force_original_aspect_ratio=increase,crop=${card.w}:${card.h},${punch}pad=${width}:${height}:${card.x}:${card.y}:${CANVAS},`
    : "";
  return `${frame}setsar=1,fps=${MOTION_FPS},${extend ? `tpad=stop_mode=clone:stop_duration=${duration},` : ""}ass=${ass}:fontsdir=fonts`;
}
export function motionAss({
  width,
  height,
  duration,
  headline,
  brand,
  tagline,
  cta,
  displayUrl,
  act = 0,
  final = false,
  media = false,
  segments = [],
  words = [],
  cueAt = 0,
  transcriptStart = 0,
  layout,
  fullBleed = false,
  immediateHook = false,
}) {
  const wide = width > height,
    x = wide ? 104 : 76,
    y = fullBleed ? 228 : wide ? 300 : 338,
    card = motionFrame(width, height);
  const layouts = {
    radar: 0,
    globe: 1,
    list: 2,
    detail: 3,
    check: 4,
    payoff: 5,
    depth: 7,
  };
  const index = final ? 6 : (layouts[layout] ?? Math.min(act, 5));
  const events = [];
  const draw = (layer, shape, color, extra = "", start = 0, end = duration) =>
    events.push(line(layer, start, end, vector(shape, color, extra)));
  const label = (layer, text, tags, start = 0, end = duration) =>
    events.push(line(layer, start, end, `{${tags}}${text}`));
  if (!fullBleed) {
    const grid = [];
    for (let row = 24; row < height; row += 44)
      for (let col = 24; col < width; col += 44) {
        if (
          media &&
          col > card.x - 18 &&
          col < card.x + card.w + 18 &&
          row > card.y - 18 &&
          row < card.y + card.h + 18
        )
          continue;
        grid.push(rect(col, row, 2, 2));
      }
    draw(
      0,
      grid.join(" "),
      BLUE,
      final ? "\\1a&HD7&" : "\\move(0,0,-12,-12)\\1a&HD7&",
    );
    draw(
      0,
      circle(width - 175, wide ? 110 : 220, 145),
      BLUE,
      "\\1a&HEC&\\blur90",
    );
    draw(0, circle(100, height - 260, 155), GREEN, "\\1a&HEB&\\blur90");
    const markerY = wide ? 165 : 246;
    draw(1, circle(x + 14, markerY, 10), GREEN);
    label(
      2,
      clean(brand).slice(0, 45),
      `\\an4\\pos(${x + 39},${markerY})\\fs${wide ? 25 : 31}\\b1`,
    );
  }
  if (fullBleed) {
    draw(0, rect(0, 130, width, 444), "000000", "\\1a&H68&\\blur54");
    draw(0, rect(0, 1420, width, 160), "000000", "\\1a&H64&\\blur34");
  } else if (media) {
    draw(2, rect(card.x - 6, card.y, 6, card.h), GREEN);
    draw(2, rect(card.x, card.y - 8, card.w, 8), BLUE);
  } else {
    const { x: cx, y: cy, w, h } = card;
    draw(1, rect(cx, cy, w, h), SKY);
    draw(2, rect(cx, cy, 8, h), GREEN);
    const centerX = cx + Math.round(w * 0.5),
      centerY = cy + Math.round(h * 0.46);
    if (index === 7) {
      const faces = [
        [0, 1, 3, 2],
        [4, 6, 7, 5],
        [0, 4, 5, 1],
        [2, 3, 7, 6],
        [0, 2, 6, 4],
        [1, 5, 7, 3],
      ];
      for (let time = 0; time < duration; time += 1 / 30) {
        const angle = time * 0.45;
        const vertices = Array.from({ length: 8 }, (_, i) => {
          const vx = (i & 1 ? 1 : -1) * 100;
          const vy = (i & 2 ? 1 : -1) * 100;
          const vz = (i & 4 ? 1 : -1) * 100;
          const rx = vx * Math.cos(angle) - vz * Math.sin(angle);
          const rz = vx * Math.sin(angle) + vz * Math.cos(angle);
          const ry = vy * Math.cos(0.4) - rz * Math.sin(0.4);
          const z = vy * Math.sin(0.4) + rz * Math.cos(0.4);
          const scale = 700 / (700 + z);
          return { x: centerX + rx * scale, y: centerY + ry * scale, z };
        });
        const sorted = faces
          .map((face, i) => ({
            face,
            i,
            z: face.reduce((sum, v) => sum + vertices[v].z, 0),
          }))
          .sort((a, b) => b.z - a.z);
        for (const { face, i } of sorted) {
          const shape = face
            .map(
              (v, j) =>
                (j ? "l " : "m ") +
                Math.round(vertices[v].x) +
                " " +
                Math.round(vertices[v].y),
            )
            .join(" ");
          draw(
            3,
            shape,
            [BLUE, GREEN, SKY, MINT, BLUE, GREEN][i],
            "",
            time,
            Math.min(duration, time + 1 / 30),
          );
        }
      }
    } else if (index === 0) {
      for (const radius of [180, 133, 86])
        draw(2, circle(centerX, centerY, radius), BLUE, "\\1a&HB8&");
      draw(3, rect(centerX - 175, centerY, 350, 2), BLUE, "\\1a&HA0&");
      draw(3, rect(centerX, centerY - 175, 2, 350), BLUE, "\\1a&HA0&");
      draw(
        3,
        `m ${centerX} ${centerY} l ${centerX + 178} ${centerY} ${centerX + 155} ${centerY - 78} ${centerX} ${centerY}`,
        GREEN,
        `\\1a&HAA&\\org(${centerX},${centerY})\\t(0,${Math.round(duration * 1000)},\\frz360)`,
      );
      draw(4, circle(centerX + 36, centerY - 48, 15), GREEN, "\\fad(320,0)");
    } else if (index === 1) {
      draw(2, circle(centerX, centerY, 168), BLUE, "\\1a&HB0&");
      for (const offset of [-64, 0, 64])
        draw(
          3,
          rect(centerX - 132, centerY + offset, 264, 3),
          BLUE,
          "\\1a&HA0&",
        );
      for (const offset of [-78, 0, 78])
        draw(
          3,
          rect(centerX + offset, centerY - 131, 3, 262),
          BLUE,
          "\\1a&HA0&",
        );
      draw(
        4,
        circle(centerX + 46, centerY - 46, 17),
        GREEN,
        "\\move(-25,10,0,0,0,410)\\fad(280,0)",
      );
    } else if (index === 4 && /approv|review|confirm/i.test(headline)) {
      draw(2, circle(centerX, centerY, 134), MINT);
      draw(
        3,
        `m ${centerX - 78} ${centerY} l ${centerX - 51} ${centerY - 26} ${centerX - 17} ${centerY + 13} ${centerX + 67} ${centerY - 62} ${centerX + 92} ${centerY - 34} ${centerX - 19} ${centerY + 69} ${centerX - 78} ${centerY}`,
        GREEN,
        "\\fad(210,0)",
        0.2,
      );
    } else if (index === 5) {
      draw(
        2,
        `m ${centerX - 135} ${centerY + 38} l ${centerX + 130} ${centerY - 90} ${centerX + 53} ${centerY + 105} ${centerX - 1} ${centerY + 22} ${centerX - 135} ${centerY + 38}`,
        BLUE,
        "\\move(-90,65,0,0,0,520)\\fad(280,0)",
      );
      draw(
        3,
        `m ${centerX - 1} ${centerY + 22} l ${centerX + 130} ${centerY - 90} ${centerX + 28} ${centerY + 57} ${centerX - 1} ${centerY + 22}`,
        GREEN,
        "\\move(-90,65,0,0,0,520)\\fad(280,0)",
      );
    } else if (index === 6) {
      draw(2, circle(centerX, centerY, 155), MINT);
      draw(3, circle(centerX, centerY, 60), GREEN, "\\fad(180,0)");
      draw(4, circle(centerX, centerY, 24), CANVAS_ASS, "\\fad(310,0)");
    } else {
      for (let i = 0; i < 4; i++) {
        const row = cy + 110 + i * 106;
        draw(
          2,
          rect(cx + 55, row, w - 110, 76),
          i === index - 2 ? MINT : CANVAS_ASS,
          "\\fad(180,0)",
          i * 0.09,
        );
        draw(
          3,
          circle(cx + 100, row + 38, 13),
          i === index - 2 ? GREEN : BLUE,
          "\\fad(220,0)",
          i * 0.09,
        );
        draw(
          3,
          rect(cx + 139, row + 32, Math.round(w * (0.53 - i * 0.075)), 12),
          BLUE,
          "\\1a&HA5&\\fad(220,0)",
          i * 0.09,
        );
      }
    }
    label(
      5,
      ACTS[index] || "DETAIL",
      `\\an2\\pos(${centerX},${cy + h - 52})\\fs28\\fsp6\\b1\\1c&H${BLUE}&`,
    );
  }
  const limit = wide ? 17 : 21;
  const lines = wrap(
    clean((final && !immediateHook && !fullBleed && brand) || headline || brand)
      .replace(
        /^(hook|discovery|detail|differentiator|trust|control|payoff|cta):\s*/i,
        "",
      )
      .split(/\s+/)
      .slice(0, 8)
      .join(" "),
    limit,
  ).slice(0, 3);
  const size = Math.max(
    34,
    Math.min(
      wide ? 92 : 120,
      lines.length === 3 ? 84 : 120,
      Math.floor(
        (fullBleed ? 830 : wide ? 815 : 920) /
          (Math.max(1, ...lines.map((v) => v.length)) * 0.68),
      ),
    ),
  );
  const modes = [
    "\\fscx78\\fscy78\\t(0,360,\\fscx100\\fscy100)",
    "\\frx60\\t(0,360,\\frx0)",
    "\\fscx120\\fscy120\\t(0,320,\\fscx100\\fscy100)",
    "\\fax0.16\\t(0,360,\\fax0)",
    "\\blur6\\t(0,280,\\blur0)",
  ];
  const headlineEnd = final ? duration : Math.max(0.2, duration - 0.12);
  for (const [i, value] of lines.entries()) {
    const sy = y + Math.round(i * size * 1.08);
    const [first, ...rest] = value.split(" ");
    label(
      6,
      `{\\1c&H${fullBleed ? "F0DB81" : BLUE}&}${first}{\\1c&H${fullBleed ? "FFFFFF" : INK}&}${rest.length ? ` ${rest.join(" ")}` : ""}`,
      `\\an7\\fs${size}\\b1\\q2${fullBleed ? "\\3c&H000000&\\bord2" : ""}${
        immediateHook
          ? `\\pos(${x},${sy})`
          : `\\move(${x},${sy + 25},${x},${sy},0,230)\\fad(100,${final ? 0 : 160})${modes[index % modes.length]}`
      }`,
      immediateHook ? 0 : Math.min(headlineEnd - 0.04, cueAt + i * 0.1),
      headlineEnd,
    );
  }
  if (!fullBleed)
    draw(
      4,
      rect(
        x,
        wide ? 590 : 626,
        Math.min(wide ? 590 : 630, (lines[0]?.length || 5) * 24),
        7,
      ),
      GREEN,
      "\\fad(220,0)",
      0.24,
      headlineEnd,
    );
  if (final && fullBleed && (cta || displayUrl))
    label(
      6,
      clean([cta, displayUrl].filter(Boolean).join(" · ")).slice(0, 65),
      `\\an2\\pos(${width / 2},1350)\\fs30\\b1\\1c&HFFFFFF&\\3c&H000000&\\bord4`,
    );
  if (final && !media && (tagline || cta || displayUrl)) {
    const center = card.x + card.w / 2;
    if (tagline)
      label(
        6,
        clean(tagline).slice(0, 55),
        `\\an8\\pos(${center},${card.y + 42})\\fs34\\b1\\fad(240,0)`,
      );
    if (cta) {
      draw(5, rect(center - 215, card.y + 455, 430, 75), BLUE, "\\fad(280,0)");
      label(
        6,
        clean(cta).slice(0, 28),
        `\\an5\\pos(${center},${card.y + 492})\\fs32\\b1\\1c&H${CANVAS_ASS}&\\fad(280,0)`,
      );
    }
    if (displayUrl)
      label(
        6,
        clean(displayUrl).slice(0, 50),
        `\\an5\\pos(${center},${card.y + 570})\\fs27\\1c&H${BLUE}&\\fad(300,0)`,
      );
  }
  if (!wide && !final && !fullBleed)
    label(
      1,
      ACTS[index] || "DETAIL",
      `\\an2\\move(590,1490,500,1490)\\fs150\\b1\\1a&HFF&\\3c&H${BLUE}&\\3a&HE4&\\bord2`,
    );
  if (!final && duration > 0.75 && !fullBleed) {
    const trackY = card.y + card.h + 16;
    draw(3, rect(card.x, trackY, card.w, 4), SKY);
    draw(
      4,
      circle(card.x + 6, trackY + 2, 6),
      GREEN,
      `\\move(0,0,${card.w - 12},0,0,${Math.round(duration * 1000)})`,
    );
    const starts = words
      .filter((_, i) => i % 4 === 0)
      .map((word) => word.start);
    const pulses = starts.length
      ? starts
      : Array.from(
          { length: Math.min(16, Math.ceil(duration / 1.2)) },
          (_, i) => i * 1.2,
        );
    for (const [i, start] of pulses.entries()) {
      const end = Math.min(duration, start + 0.34);
      if (end <= start) continue;
      const cornerX = i % 2 === 0 ? card.x : card.x + card.w - 32;
      draw(
        5,
        rect(cornerX, card.y - 5, 32, 5),
        i % 2 === 0 ? GREEN : BLUE,
        "\\fad(45,190)",
        start,
        end,
      );
      if (!media) {
        const token = clean(words[i * 4]?.text);
        if (token.length >= 4 && token.length <= 16)
          label(
            5,
            token.toUpperCase(),
            `\\an9\\move(${card.x + card.w - 28},${card.y + 46},${card.x + card.w - 28},${card.y + 28},0,130)\\fs28\\b1\\1c&H${BLUE}&\\fad(65,130)`,
            start,
            Math.min(duration, start + 0.78),
          );
      }
    }
  }
  const capY = wide ? 960 : 1536;
  const captionStyle = fullBleed
    ? "\\1c&HFFFFFF&\\3c&H000000&\\bord5"
    : `\\3c&H${CANVAS_ASS}&\\bord6`;
  if (words.length) {
    const chunk = fullBleed ? 3 : 4;
    for (let i = 0; i < words.length; i += chunk) {
      const phrase = words.slice(i, i + chunk);
      for (const [index, word] of phrase.entries()) {
        const text = phrase
          .map((item, j) =>
            j === index
              ? `{\\1c&H${fullBleed ? "F0DB81" : BLUE}&}${clean(item.text)}{\\1c&H${fullBleed ? "FFFFFF" : INK}&}`
              : clean(item.text),
          )
          .join(" ");
        label(
          7,
          text,
          `\\an2\\pos(${width / 2},${capY})\\fs${wide ? 35 : 43}\\b1${captionStyle}`,
          word.start,
          Math.min(duration, phrase[index + 1]?.start || word.end + 0.1),
        );
      }
    }
  }
  for (const segment of words.length ? [] : segments) {
    const start = Math.max(0, segment.start - transcriptStart),
      end = Math.min(duration, segment.end - transcriptStart);
    if (end <= start) continue;
    const caption = wrap(segment.text, wide ? 62 : 41)
      .slice(0, 2)
      .join("\\N");
    if (caption)
      label(
        7,
        caption,
        `\\an2\\pos(${width / 2},${capY})\\fs${wide ? 35 : 43}\\b1${captionStyle}`,
        start,
        end,
      );
  }
  return `[Script Info]\nScriptType: v4.00+\nPlayResX: ${width}\nPlayResY: ${height}\nWrapStyle: 2\n[V4+ Styles]\nFormat: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding\nStyle: Default,Geist,40,&H00${INK},&H00${BLUE},&H00${CANVAS_ASS},&H00000000,-1,0,0,0,100,100,0,0,1,0,0,7,0,0,0,1\n[Events]\nFormat: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text\n${events.join("\n")}\n`;
}
