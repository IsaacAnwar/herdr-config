import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";

process.env.HERDR_SIDE_SECRETS = JSON.stringify({ names: [".env", ".env.*", "*.pem"], home: [".ssh"] });
const tools = await import("./pi-extension/side-tools.ts");

function load() {
  const handlers = {};
  tools.default({ on: (name, handler) => { handlers[name] = handler; }, registerTool: () => {} });
  return handlers;
}

test("secret files are blocked, including through links and letter case", () => {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), "side-tools-"));
  fs.writeFileSync(path.join(folder, ".env"), "SECRET=1");
  fs.symlinkSync(path.join(folder, ".env"), path.join(folder, "plain.txt"));
  const { tool_call } = load();
  const call = (toolName, file) => tool_call({ toolName, input: { path: file } }, { cwd: folder });
  for (const file of [".env", "@.env", ".ENV", ".env.local", "plain.txt", "~/.ssh/config", "a/b.pem"]) {
    assert.equal(call("read", file)?.block, true, file);
  }
  assert.equal(call("read", "main.js"), undefined);
  assert.equal(call("grep", undefined), undefined);
  fs.rmSync(folder, { recursive: true });
});

test("search results hide lines from secret files", () => {
  const text = "main.js:3: ok\n.env:1: SECRET=1\nsub/.env.local-2- SECRET=2\nnotes.md:1: see .env";
  assert.equal(tools.hideSecretLines(text, "/work"), "main.js:3: ok\nnotes.md:1: see .env");
});
