import test from "node:test";
import assert from "node:assert/strict";
import { keyEvents, modifierMask, normalizeUrl } from "./input.js";

const mods = (extra = {}) => ({ shift: false, control: false, alt: false, platform: false, function: false, ...extra });

test("addresses become urls the way a browser bar treats them", () => {
  assert.equal(normalizeUrl("example.com"), "https://example.com");
  assert.equal(normalizeUrl("localhost:3000"), "http://localhost:3000");
  assert.equal(normalizeUrl("3000"), "http://localhost:3000");
  assert.equal(normalizeUrl(":8080/api"), "http://localhost:8080/api");
  assert.equal(normalizeUrl("/tmp/report.html"), "file:///tmp/report.html");
  assert.equal(normalizeUrl("https://github.com"), "https://github.com");
  assert.equal(normalizeUrl("how do terminals work"), "https://www.google.com/search?q=how%20do%20terminals%20work");
  assert.equal(normalizeUrl(""), "about:blank");
});

test("modifier masks match the DevTools protocol bits", () => {
  assert.equal(modifierMask(mods({ alt: true })), 1);
  assert.equal(modifierMask(mods({ control: true })), 2);
  assert.equal(modifierMask(mods({ platform: true })), 4);
  assert.equal(modifierMask(mods({ shift: true })), 8);
});

test("typed characters carry text, shortcuts do not", () => {
  const [down, up] = keyEvents({ key: "a", key_char: "a", keystroke: "a", modifiers: mods() });
  assert.equal(down.type, "keyDown");
  assert.equal(down.text, "a");
  assert.equal(down.code, "KeyA");
  assert.equal(up.type, "keyUp");
  const [shortcut] = keyEvents({ key: "a", key_char: "a", keystroke: "cmd-a", modifiers: mods({ platform: true }) });
  assert.equal(shortcut.type, "rawKeyDown");
  assert.equal(shortcut.text, undefined);
  assert.deepEqual(shortcut.commands, ["selectAll"]);
});

test("special keys map to DOM keys", () => {
  const [enter] = keyEvents({ key: "enter", keystroke: "enter", modifiers: mods() });
  assert.equal(enter.key, "Enter");
  assert.equal(enter.text, "\r");
  const [left] = keyEvents({ key: "left", keystroke: "alt-left", modifiers: mods({ alt: true }) });
  assert.equal(left.key, "ArrowLeft");
  assert.deepEqual(left.commands, ["moveWordLeft"]);
  const [back] = keyEvents({ key: "backspace", keystroke: "backspace", modifiers: mods() });
  assert.equal(back.type, "rawKeyDown");
  assert.equal(back.windowsVirtualKeyCode, 8);
});
