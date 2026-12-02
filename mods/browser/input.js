const SPECIAL = {
  enter: { key: "Enter", code: "Enter", keyCode: 13, text: "\r" },
  backspace: { key: "Backspace", code: "Backspace", keyCode: 8 },
  tab: { key: "Tab", code: "Tab", keyCode: 9 },
  escape: { key: "Escape", code: "Escape", keyCode: 27 },
  space: { key: " ", code: "Space", keyCode: 32, text: " " },
  left: { key: "ArrowLeft", code: "ArrowLeft", keyCode: 37 },
  up: { key: "ArrowUp", code: "ArrowUp", keyCode: 38 },
  right: { key: "ArrowRight", code: "ArrowRight", keyCode: 39 },
  down: { key: "ArrowDown", code: "ArrowDown", keyCode: 40 },
  delete: { key: "Delete", code: "Delete", keyCode: 46 },
  home: { key: "Home", code: "Home", keyCode: 36 },
  end: { key: "End", code: "End", keyCode: 35 },
  pageup: { key: "PageUp", code: "PageUp", keyCode: 33 },
  pagedown: { key: "PageDown", code: "PageDown", keyCode: 34 },
};

const EDIT_COMMANDS = {
  "cmd-a": "selectAll",
  "cmd-z": "undo",
  "cmd-shift-z": "redo",
  "cmd-left": "moveToBeginningOfLine",
  "cmd-right": "moveToEndOfLine",
  "cmd-up": "moveToBeginningOfDocument",
  "cmd-down": "moveToEndOfDocument",
  "cmd-shift-left": "moveToBeginningOfLineAndModifySelection",
  "cmd-shift-right": "moveToEndOfLineAndModifySelection",
  "alt-left": "moveWordLeft",
  "alt-right": "moveWordRight",
  "alt-shift-left": "moveWordLeftAndModifySelection",
  "alt-shift-right": "moveWordRightAndModifySelection",
  "alt-backspace": "deleteWordBackward",
  "cmd-backspace": "deleteToBeginningOfLine",
};

export function modifierMask(modifiers = {}) {
  return (modifiers.alt ? 1 : 0) | (modifiers.control ? 2 : 0) | (modifiers.platform ? 4 : 0) | (modifiers.shift ? 8 : 0);
}

function codeFor(char) {
  if (/^[a-z]$/i.test(char)) return { code: `Key${char.toUpperCase()}`, keyCode: char.toUpperCase().charCodeAt(0) };
  if (/^[0-9]$/.test(char)) return { code: `Digit${char}`, keyCode: char.charCodeAt(0) };
  return { code: "", keyCode: 0 };
}

export function keyEvents(event) {
  const modifiers = modifierMask(event.modifiers);
  const command = EDIT_COMMANDS[event.keystroke];
  const special = SPECIAL[event.key];
  if (special) {
    const text = event.modifiers?.platform || event.modifiers?.control ? undefined : special.text;
    const down = {
      type: text ? "keyDown" : "rawKeyDown", key: special.key, code: special.code,
      windowsVirtualKeyCode: special.keyCode, nativeVirtualKeyCode: special.keyCode, modifiers,
      ...(text ? { text, unmodifiedText: text } : {}),
      ...(command ? { commands: [command] } : {}),
    };
    return [down, { type: "keyUp", key: special.key, code: special.code, windowsVirtualKeyCode: special.keyCode, nativeVirtualKeyCode: special.keyCode, modifiers }];
  }
  const char = event.key_char ?? (event.key?.length === 1 ? event.key : undefined);
  if (!char) return [];
  const { code, keyCode } = codeFor(event.key?.length === 1 ? event.key : char);
  const typing = !event.modifiers?.platform && !event.modifiers?.control;
  const down = {
    type: typing ? "keyDown" : "rawKeyDown", key: char, code,
    windowsVirtualKeyCode: keyCode, nativeVirtualKeyCode: keyCode, modifiers,
    ...(typing ? { text: char, unmodifiedText: char } : {}),
    ...(command ? { commands: [command] } : {}),
  };
  return [down, { type: "keyUp", key: char, code, windowsVirtualKeyCode: keyCode, nativeVirtualKeyCode: keyCode, modifiers }];
}

export function normalizeUrl(input) {
  const text = (input ?? "").trim();
  if (!text) return "about:blank";
  if (/^[a-z][a-z0-9+.-]*:/i.test(text) && !/^localhost:\d/i.test(text)) return text;
  if (/^(localhost|127\.0\.0\.1|\[::1\]|0\.0\.0\.0)(:\d+)?(\/|$)/i.test(text)) return `http://${text}`;
  if (/^:\d+(\/|$)/.test(text)) return `http://localhost${text}`;
  if (/^\d+$/.test(text) && Number(text) > 0 && Number(text) < 65536) return `http://localhost:${text}`;
  if (text.startsWith("/")) return `file://${text}`;
  if (!/\s/.test(text) && /^[^/]+\.[a-z]{2,}(:\d+)?(\/.*)?$/i.test(text)) return `https://${text}`;
  return `https://www.google.com/search?q=${encodeURIComponent(text)}`;
}
