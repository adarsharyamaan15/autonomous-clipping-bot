import { test } from "node:test";
import assert from "node:assert/strict";
import { validateClip, captions, segmentsFromWhisper } from "../lib/core.mjs";
test("rejects invalid and overlong clip intervals", () => {
  for (const c of [
    { start: -1, end: 5 },
    { start: 4, end: 2 },
    { start: 0, end: 181 },
    { start: NaN, end: 5 },
    { start: 0, end: 501 },
  ])
    assert.throws(() => validateClip({ duration: 500 }, c));
  assert.equal(
    validateClip({ duration: 50 }, { start: 2, end: 10, title: "Hello" }).end,
    10,
  );
});
test("Whisper millisecond offsets become seconds", () =>
  assert.deepEqual(
    segmentsFromWhisper({
      transcription: [{ offsets: { from: 1000, to: 2500 }, text: " Hello " }],
    }),
    [{ start: 1, end: 2.5, text: "Hello" }],
  ));
test("captions clip overlap, rebase timestamps and neutralize ASS overrides", () => {
  const s = captions(
    [
      { start: 5, end: 12, text: "{\\pos(0,0)}hello" },
      { start: 40, end: 50, text: "outside" },
    ],
    10,
    20,
  );
  assert.match(s, /0:00:00.00,0:00:02.00/);
  assert.ok(!s.includes("outside"));
  assert.ok(!s.includes("{\\pos"));
});
