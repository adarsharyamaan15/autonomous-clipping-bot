import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { ask } from "../lib/automation.mjs";
test("Claude adapter passes a schema and keeps unrelated credentials out of the process", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "provider-test-"));
  const oldBin = process.env.CLAUDE_BIN,
    oldToken = process.env.TELEGRAM_BOT_TOKEN;
  try {
    const bin = path.join(dir, "fake-claude");
    fs.writeFileSync(
      bin,
      `#!${process.execPath}\nlet input='';process.stdin.on('data',d=>input+=d);process.stdin.on('end',()=>{if(process.env.TELEGRAM_BOT_TOKEN)process.exit(3);const args=process.argv.slice(2);if(!args.includes('--json-schema')||!args.includes('--safe-mode')||args[args.indexOf('--tools')+1]!=='')process.exit(4);const schema=JSON.parse(args[args.indexOf('--json-schema')+1]);if(schema.$schema!=='http://json-schema.org/draft-07/schema#')process.exit(5);console.log(JSON.stringify({structured_output:{title:'Local test',scenes:[{narration:'This is a test.',caption:'Test'}]}}));});`,
      { mode: 0o700 },
    );
    process.env.CLAUDE_BIN = bin;
    process.env.TELEGRAM_BOT_TOKEN = "must-not-reach-model";
    const result = await ask(
      "claude",
      "Synthetic test prompt",
      dir,
      "original",
    );
    assert.equal(result.title, "Local test");
    assert.equal(result.scenes.length, 1);
  } finally {
    if (oldBin === undefined) delete process.env.CLAUDE_BIN;
    else process.env.CLAUDE_BIN = oldBin;
    if (oldToken === undefined) delete process.env.TELEGRAM_BOT_TOKEN;
    else process.env.TELEGRAM_BOT_TOKEN = oldToken;
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
