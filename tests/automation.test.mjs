import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import {randomUUID} from 'node:crypto';
import { createAutomation, retryAt, batchInput } from "../lib/automation.mjs";
import { projectMemory, saveFeedback } from "../lib/memory.mjs";
test('visual revision increases variety while preserving the approved spoken script',async()=>{
 const data=fs.mkdtempSync(os.tmpdir()+'/studio-visual-review-');
 try {
  const videos=Array.from({length:4},()=>({id:randomUUID(),kind:'image'}));
  const db={videos,clips:[],jobs:[]};let calls=0,rendered;
  const automation=createAutomation({data,db,save(){},enqueue(){},addClip(){},generate:async()=>{
    calls++;return {title:'Evidence',scenes:Array.from({length:4},(_,i)=>({narration:calls===1?'Keep these words.':'Changed words must not survive.',caption:'Proof',visualId:videos[calls===1?0:i].id,motionStyle:'editorial'}))};
  },render:async plan=>{rendered=plan;}});
  const b=automation.create({topic:'Evidence',mode:'original',provider:'claude',mediaIds:videos.map(v=>v.id),graphicsOnly:false,count:1});
  await automation.tick();assert.equal(b.status,'done',b.error);assert.equal(calls,2);
  assert.equal(new Set(rendered.scenes.map(s=>s.visualId)).size,4);assert.ok(rendered.scenes.every(s=>s.narration==='Keep these words.'));
 }finally{fs.rmSync(data,{recursive:true,force:true});}
});
test("future batches use project feedback and only share memory with opted-in Claude", async () => {
  const data = fs.mkdtempSync(os.tmpdir() + "/studio-memory-");
  try {
    const db = { videos: [], clips: [], jobs: [] };
    const prompts = [];
    const automation = createAutomation({
      data,
      db,
      save() {},
      enqueue() {},
      addClip() {},
      render: async () => {},
      async generate(_provider, prompt) {
        prompts.push(JSON.parse(prompt));
        return {
          title: "A new angle",
          scenes: [
            {
              narration: "A short story.",
              caption: "A short story",
              layout: "detail",
            },
          ],
        };
      },
    });
    const input = {
      topic: "How the Moon formed",
      count: 1,
      mode: "original",
      provider: "ollama",
    };
    const memory = projectMemory(db);
    const first = automation.create(input);
    await automation.tick();
    assert.equal(first.status, "done");
    assert.match(
      prompts.at(-1).editingPlaybook.timing,
      /first headline on frame one/,
    );
    assert.equal(prompts.at(-1).projectMemory, undefined);
    assert.match(prompts.at(-1).editingPlaybook.visuals, /one visual idea/);
    saveFeedback(db, first.completed[0].id, {
      rating: "keep",
      note: "Lead with the impact.",
    });
    memory.instructions = "Keep captions brief.";
    automation.create({ ...input, topic: "Moon craters" });
    await automation.tick();
    const learned = prompts.at(-1).projectMemory;
    assert.deepEqual(learned.recentAngles, ["A new angle"]);
    assert.equal(learned.standingPreferences, memory.instructions);
    assert.equal(learned.feedback[0].note, "Lead with the impact.");
    assert.deepEqual(learned.feedback[0].edit.layouts, ["detail"]);
    automation.create({ ...input, provider: "claude" });
    await automation.tick();
    assert.equal(prompts.at(-1).projectMemory, undefined);
    memory.shareWithClaude = true;
    automation.create({ ...input, provider: "claude" });
    await automation.tick();
    assert.deepEqual(prompts.at(-1).projectMemory, learned);
    Object.assign(memory, {
      clearedAt: Date.now(),
      instructions: "",
      feedback: [],
    });
    automation.create(input);
    await automation.tick();
    assert.equal(prompts.at(-1).projectMemory, undefined);
  } finally {
    fs.rmSync(data, { recursive: true, force: true });
  }
});
test("quota backoff is an estimate and only applies to quota failures", () => {
  assert.equal(retryAt("hit your limit", 1000), 1801000);
  assert.equal(retryAt("login required"), null);
  assert.throws(() =>
    batchInput.parse({ topic: "x", count: 0, provider: "claude" }),
  );
});
test("sequential batch waits for render and respects consent revocation", async () => {
  const data = fs.mkdtempSync(os.tmpdir() + "/batch-");
  try {
    const video = {
      id: "12345678-1234-4234-8234-123456789abc",
      segments: [{ start: 0, end: 3, text: "test" }],
      shareTranscript: true,
    };
    const db = { videos: [video], clips: [], jobs: [] };
    let calls = 0;
    const a = createAutomation({
      data,
      db,
      save() {},
      addClip(v, c) {
        const clip = { ...c, id: "clip" + db.clips.length };
        db.clips.push(clip);
        return clip;
      },
      enqueue(type, target) {
        const job = {
          id: "job" + db.jobs.length,
          type,
          target,
          status: "queued",
        };
        db.jobs.push(job);
        return job;
      },
      async generate() {
        calls++;
        return { title: "test", start: 0, end: 2, reason: "test" };
      },
    });
    const b = a.create({
      topic: "test",
      count: 2,
      provider: "claude",
      videoId: video.id,
    });
    await a.tick();
    assert.equal(b.status, "rendering");
    await a.tick();
    assert.equal(calls, 1);
    db.jobs[0].status = "done";
    await a.tick();
    assert.equal(b.completed.length, 1);
    video.shareTranscript = false;
    await a.tick();
    assert.equal(b.status, "paused");
    assert.equal(calls, 1);
  } finally {
    fs.rmSync(data, { recursive: true, force: true });
  }
});
test("usage failure preserves batch and schedules retry", async () => {
  const data = fs.mkdtempSync(os.tmpdir() + "/batch-");
  try {
    const db = { videos: [], clips: [], jobs: [] };
    const a = createAutomation({
      data,
      db,
      save() {},
      generate: async () => {
        throw new Error("429 rate limit");
      },
      enqueue() {},
      addClip() {},
    });
    const b = a.create({
      topic: "test",
      count: 1,
      provider: "claude",
      mode: "original",
    });
    await a.tick();
    assert.equal(b.status, "waiting");
    assert.ok(b.retryAt > Date.now());
    assert.equal(b.completed.length, 0);
    a.control(b.id, "pause");
    await a.tick();
    assert.equal(b.status, "paused");
  } finally {
    fs.rmSync(data, { recursive: true, force: true });
  }
});
import { authorizedMessage } from "../lib/telegram.mjs";
test("Telegram requires matching numeric user, private chat, and chat ID", () => {
  const m = { chat: { type: "private", id: 12 }, from: { id: 34 } };
  assert.equal(authorizedMessage(m, "34", "12"), true);
  assert.equal(authorizedMessage(m, "35", "12"), false);
  assert.equal(
    authorizedMessage({ ...m, chat: { type: "group", id: 12 } }, "34", "12"),
    false,
  );
  assert.equal(
    authorizedMessage({ ...m, from: { id: 34, is_bot: true } }, "34", "12"),
    false,
  );
});
test("resume retries a failed render and never regenerates a completed batch", async () => {
  const data = fs.mkdtempSync(os.tmpdir() + "/batch-");
  try {
    const db = {
      videos: [],
      clips: [],
      jobs: [{ id: "old", type: "render", target: "clip", status: "failed" }],
      batches: [
        {
          id: "batch",
          status: "paused",
          mode: "original",
          count: 1,
          completed: [],
          jobId: "old",
        },
      ],
    };
    const a = createAutomation({
      data,
      db,
      save() {},
      enqueue(type, target) {
        const j = { id: "new", type, target, status: "queued" };
        db.jobs.push(j);
        return j;
      },
    });
    a.control("batch", "resume");
    assert.equal(db.batches[0].jobId, "new");
    assert.equal(db.batches[0].status, "rendering");
    a.control("batch", "pause");
    db.batches[0].completed.push({ id: "finished" });
    a.control("batch", "resume");
    assert.equal(db.batches[0].status, "done");
    assert.throws(() => a.control("batch", "resume"));
  } finally {
    fs.rmSync(data, { recursive: true, force: true });
  }
});
test("pausing while an original renders preserves its output without creating an extra video", async () => {
  const data = fs.mkdtempSync(os.tmpdir() + "/batch-");
  try {
    const db = { videos: [], clips: [], jobs: [] };
    let finish, started;
    const ready = new Promise((r) => (started = r));
    const a = createAutomation({
      data,
      db,
      save() {},
      generate: async () => ({
        title: "Test",
        scenes: [{ narration: "Hello.", caption: "Hello" }],
      }),
      render: async () => {
        started();
        await new Promise((r) => (finish = r));
      },
    });
    const b = a.create({
      topic: "test",
      count: 1,
      provider: "ollama",
      mode: "original",
    });
    const task = a.tick();
    await ready;
    a.control(b.id, "pause");
    finish();
    await task;
    assert.equal(b.status, "paused");
    assert.equal(b.completed.length, 1);
    a.control(b.id, "resume");
    assert.equal(b.status, "done");
  } finally {
    fs.rmSync(data, { recursive: true, force: true });
  }
});
