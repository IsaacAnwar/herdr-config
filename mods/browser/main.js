import { View, div, image } from "gpui-kit";
import { h_flex, v_flex, Input, InputState } from "gpui-base";
import { appHome, exec, nextCommand, props, settings, theme } from "herdr";
import { Buffer } from "buffer";
import { mkdir, readFile, readdir, rmdir, unlink, writeFile } from "fs/promises";
import { Cdp } from "./cdp.js";
import { keyEvents, modifierMask, normalizeUrl } from "./input.js";

const SCALE = 2;
const TOOLBAR = 38;
const KEEP_FRAMES = 3;
const HEARTBEAT = 5000;
const randomId = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36);

export default class Browser extends View {
  init(initial, cx) {
    this.id = randomId();
    this.startUrl = normalizeUrl(initial?.url ?? props()?.url ?? "about:blank");
    this.url = this.startUrl;
    this.owner = initial?.tab ?? props()?.tab ?? null;
    this.title = "";
    this.frames = [];
    this.sequence = 0;
    this.loading = true;
    this.error = "";
    this.size = null;
    this.zoom = 1;
    this.moving = false;
    this.pendingMove = null;
    this.handle = cx.focus_handle();
    this.address = InputState.new({ placeholder: "Search or enter address", value: this.url === "about:blank" ? "" : this.url });
    this.address.on("focus", () => { this.editing = true; });
    this.address.on("blur", () => { this.editing = false; });
    this.address.on("submit", (_event, cx) => {
      this.navigate(normalizeUrl(this.address.value()));
      this.handle.focus();
      cx.notify();
    });
    this.root = `${appHome()}/data/browser`;
    this.folder = `${this.root}/${this.id}`;
    this.registry = `${this.root}/tabs/${this.id}.json`;
    cx.spawn(async cx => {
      for (;;) {
        const command = await nextCommand();
        if (command === "focus") { this.handle.focus(); cx.notify(); }
      }
    });
    cx.spawn(async cx => {
      try {
        await this.start(cx);
      } catch (error) {
        this.error = error?.message ?? String(error);
        this.loading = false;
        cx.notify();
      }
    });
  }

  async start(cx) {
    await mkdir(this.folder, { recursive: true });
    await mkdir(`${this.root}/tabs`, { recursive: true });
    const launched = await exec("python3", [`${appHome()}/mods/browser/chrome.py`, "ensure"], { timeout: 20000 });
    const info = JSON.parse(launched.stdout || "{}");
    if (info.error || !info.port) throw new Error(info.error || launched.stderr || "Chrome did not start.");
    this.port = info.port;
    this.browser = await Cdp.connect(info.browser);
    cx.spawn(async cx => { this.browserCx = cx; await this.browser.pump(); });
    const { targetId } = await this.browser.send("Target.createTarget", { url: "about:blank" });
    this.target = targetId;
    this.browser.on("Target.targetInfoChanged", ({ targetInfo }) => {
      if (targetInfo.targetId !== this.target) return;
      this.title = targetInfo.title;
      if (targetInfo.url !== "about:blank" || this.navigated) this.setUrl(targetInfo.url);
      this.saveRegistry();
      this.notify();
    });
    this.browser.on("Target.targetCreated", ({ targetInfo }) => {
      if (targetInfo.openerId === this.target && targetInfo.type === "page") {
        this.browser.fire("Target.closeTarget", { targetId: targetInfo.targetId });
      }
    });
    await this.browser.send("Target.setDiscoverTargets", { discover: true });
    this.page = await Cdp.connect(`ws://127.0.0.1:${this.port}/devtools/page/${targetId}`);
    this.listen();
    cx.spawn(async cx => {
      this.pageCx = cx;
      await this.page.pump();
      if (!this.closing) { this.error = "The page closed."; cx.notify(); }
    });
    await this.page.send("Page.enable");
    await this.page.send("Runtime.enable");
    this.requestResize();
    this.navigate(this.startUrl);
    this.saveRegistry();
    cx.spawn(async cx => {
      for (;;) {
        await cx.sleep(HEARTBEAT);
        if (this.closing) return;
        this.saveRegistry();
        await this.sweep().catch(() => {});
      }
    });
    this.sweep();
  }

  notify() {
    try { (this.pageCx ?? this.browserCx)?.notify(); } catch {}
  }

  listen() {
    this.page.on("Page.screencastFrame", async ({ data, sessionId }) => {
      const name = `${++this.sequence}.jpg`;
      try {
        await writeFile(`${this.folder}/${name}`, Buffer.from(data, "base64"));
        this.frames.push(name);
        while (this.frames.length > KEEP_FRAMES) unlink(`${this.folder}/${this.frames.shift()}`).catch(() => {});
        this.notify();
      } catch {
      } finally {
        this.page.fire("Page.screencastFrameAck", { sessionId });
      }
    });
    this.page.on("Page.frameStartedLoading", ({ frameId }) => {
      if (frameId === this.target) { this.loading = true; this.notify(); }
    });
    this.page.on("Page.frameStoppedLoading", ({ frameId }) => {
      if (frameId === this.target) { this.loading = false; this.notify(); }
    });
    this.page.on("Page.windowOpen", ({ url }) => {
      if (url) this.navigate(url);
    });
    this.page.on("Page.javascriptDialogOpening", ({ defaultPrompt }) => {
      this.page.fire("Page.handleJavaScriptDialog", { accept: true, promptText: defaultPrompt ?? "" });
    });
  }

  setUrl(url) {
    if (!url || url === this.url) return;
    this.url = url;
    if (!this.editing) this.address.set_value(url === "about:blank" ? "" : url);
  }

  navigate(url) {
    this.error = "";
    this.navigated = true;
    this.setUrl(url);
    this.page?.fire("Page.navigate", { url });
  }

  requestResize() {
    if (this.resizing) { this.resizeAgain = true; return; }
    this.resizing = true;
    this.resize().catch(() => {}).finally(() => {
      this.resizing = false;
      if (this.resizeAgain) { this.resizeAgain = false; this.requestResize(); }
    });
  }

  async resize() {
    if (!this.page || !this.size) return;
    const width = Math.max(1, Math.round(this.size.width));
    const height = Math.max(1, Math.round(this.size.height));
    await this.page.send("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: SCALE, mobile: false });
    await this.page.send("Page.stopScreencast").catch(() => {});
    await this.page.send("Page.startScreencast", { format: "jpeg", quality: 80, maxWidth: width * SCALE, maxHeight: height * SCALE, everyNthFrame: 1 });
  }

  history(step) {
    this.page?.send("Page.getNavigationHistory").then(({ currentIndex, entries }) => {
      const entry = entries[currentIndex + step];
      if (entry) this.page.fire("Page.navigateToHistoryEntry", { entryId: entry.id });
    }).catch(() => {});
  }

  saveRegistry() {
    if (!this.target || this.closing) return;
    writeFile(this.registry, JSON.stringify({
      id: this.id, port: this.port, target: this.target, tab: this.owner, url: this.url, title: this.title, updated: Date.now(),
    })).catch(() => {});
  }

  async sweep() {
    for (const name of await readdir(`${this.root}/tabs`).catch(() => [])) {
      if (!name.endsWith(".json") || name === `${this.id}.json`) continue;
      const record = await readFile(`${this.root}/tabs/${name}`, "utf8").then(JSON.parse).catch(() => null);
      if (record && Date.now() - record.updated < HEARTBEAT * 3) continue;
      if (record?.target) await this.browser.send("Target.closeTarget", { targetId: record.target }).catch(() => {});
      await unlink(`${this.root}/tabs/${name}`).catch(() => {});
    }
    const live = new Set((await readdir(`${this.root}/tabs`).catch(() => [])).map(name => name.replace(/\.json$/, "")));
    for (const name of await readdir(this.root).catch(() => [])) {
      if (name === "tabs" || live.has(name)) continue;
      for (const file of await readdir(`${this.root}/${name}`).catch(() => [])) await unlink(`${this.root}/${name}/${file}`).catch(() => {});
      await rmdir(`${this.root}/${name}`).catch(() => unlink(`${this.root}/${name}`).catch(() => {}));
    }
  }

  mouse(type, event, extra = {}) {
    const point = event.local_position;
    if (!this.page || !point) return;
    this.page.fire("Input.dispatchMouseEvent", {
      type, x: point.x / this.zoom, y: point.y / this.zoom, modifiers: modifierMask(event.modifiers), ...extra,
    });
  }

  move(event) {
    if (!this.page || !event.local_position) return;
    this.pendingMove = event;
    if (this.moving) return;
    this.moving = true;
    const flush = () => {
      const next = this.pendingMove;
      this.pendingMove = null;
      if (!next) { this.moving = false; return; }
      const button = ["left", "right", "middle"].includes(next.pressed_button) ? next.pressed_button : "none";
      this.page.send("Input.dispatchMouseEvent", {
        type: "mouseMoved", x: next.local_position.x / this.zoom, y: next.local_position.y / this.zoom,
        modifiers: modifierMask(next.modifiers), button, buttons: { left: 1, right: 2, middle: 4 }[button] ?? 0,
      }).catch(() => {}).finally(flush);
    };
    flush();
  }

  async key(event, cx) {
    const chord = event.keystroke;
    if (chord === "cmd-l") { this.address.focus(); return; }
    if (chord === "cmd-r") { this.page?.fire("Page.reload"); return; }
    if (chord === "cmd-[") { this.history(-1); return; }
    if (chord === "cmd-]") { this.history(1); return; }
    if (chord === "cmd-v") {
      const text = cx.read_from_clipboard();
      if (text) this.page?.fire("Input.insertText", { text });
      return;
    }
    if (chord === "cmd-c" || chord === "cmd-x") {
      const result = await this.page?.send("Runtime.evaluate", {
        expression: "(() => { const a = document.activeElement; if (a && 'selectionStart' in a && a.selectionStart !== null) return a.value.slice(a.selectionStart, a.selectionEnd); return String(getSelection()); })()",
        returnByValue: true,
      }).catch(() => null);
      const text = result?.result?.value;
      if (text) cx.write_to_clipboard(text);
      if (chord === "cmd-x" && text) this.page?.fire("Input.insertText", { text: "" });
      return;
    }
    for (const params of keyEvents(event)) this.page?.fire("Input.dispatchKeyEvent", params);
  }

  async close() {
    this.closing = true;
    if (this.target) await this.browser?.send("Target.closeTarget", { targetId: this.target }).catch(() => {});
    this.page?.close();
    this.browser?.close();
    await unlink(this.registry).catch(() => {});
    for (const name of await readdir(this.folder).catch(() => [])) await unlink(`${this.folder}/${name}`).catch(() => {});
    await rmdir(this.folder).catch(() => {});
  }

  button(label, tooltip, action) {
    const t = theme();
    return div().id(`browser-${tooltip}`).flex_none().w(26).h(26).rounded(6).flex().items_center().justify_center()
      .text_color(t.muted).hover(style => style.bg(t.hover).text_color(t.foreground)).cursor_pointer()
      .tooltip(tooltip).on_click((_event, cx) => { action(); cx.notify(); }).child(label);
  }

  render() {
    const t = theme();
    this.zoom = Number(settings()?.zoom) || 1;
    const toolbar = h_flex().id("browser-toolbar").flex_none().h(TOOLBAR).px(8).gap(4).items_center()
      .bg(t.chrome).border_b_1().border_color(t.border)
      .child(this.button("←", "Back", () => this.history(-1)))
      .child(this.button("→", "Forward", () => this.history(1)))
      .child(this.button(this.loading ? "×" : "↻", this.loading ? "Stop" : "Reload",
        () => this.page?.fire(this.loading ? "Page.stopLoading" : "Page.reload")))
      .child(div().flex_1().min_w(0).child(Input.new(this.address)));
    const viewport = div().id("browser-viewport").relative().flex_1().min_h(0).overflow_hidden().bg(t.background)
      .track_focus(this.handle)
      .on_mouse_down("left", (event, cx) => {
        this.handle.focus();
        this.mouse("mousePressed", event, { button: "left", buttons: 1, clickCount: event.click_count });
        cx.notify();
      })
      .on_mouse_up("left", event => this.mouse("mouseReleased", event, { button: "left", buttons: 0, clickCount: event.click_count }))
      .on_mouse_down("right", event => this.mouse("mousePressed", event, { button: "right", buttons: 2, clickCount: 1 }))
      .on_mouse_up("right", event => this.mouse("mouseReleased", event, { button: "right", buttons: 0, clickCount: 1 }))
      .on_mouse_down("back", () => this.history(-1))
      .on_mouse_down("forward", () => this.history(1))
      .on_mouse_move(event => this.move(event))
      .on_scroll_wheel(event => this.mouse("mouseWheel", event, { deltaX: -event.delta.x / this.zoom, deltaY: -event.delta.y / this.zoom }))
      .on_key_down((event, cx) => { cx.stop_propagation(); this.key(event, cx); });
    if (this.size) {
      for (const name of this.frames.slice(-2)) {
        viewport.child(image(`data/browser/${this.id}/${name}`).id(`frame-${name}`).absolute().top(0).left(0).w(this.size.width).h(this.size.height));
      }
    }
    if (this.error) {
      viewport.child(v_flex().absolute().inset_0().items_center().justify_center().gap(6).p(16).text_color(t.foreground)
        .child("The browser hit a problem").child(div().text_color(t.muted).child(this.error)));
    } else if (!this.frames.length) {
      viewport.child(div().absolute().inset_0().flex().items_center().justify_center().text_color(t.muted).child("Starting browser…"));
    }
    return v_flex().id(`browser-${this.id}`).size_full().min_h(0).bg(t.background).text_color(t.foreground).text_size(13)
      .on_size_change((size, cx) => {
        const next = { width: size.width / this.zoom, height: Math.max(1, size.height / this.zoom - TOOLBAR) };
        if (this.size?.width === next.width && this.size?.height === next.height) return;
        this.size = next;
        this.requestResize();
        cx.notify();
      })
      .child(toolbar).child(viewport);
  }
}
