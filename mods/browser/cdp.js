import { WebSocket } from "websocket";

export class Cdp {
  constructor(socket) {
    this.socket = socket;
    this.serial = 0;
    this.pending = new Map();
    this.listeners = new Map();
    this.closed = false;
  }

  static async connect(url) {
    return new Cdp(await WebSocket.connect(url));
  }

  on(method, handler) {
    this.listeners.set(method, handler);
  }

  send(method, params = {}) {
    if (this.closed) return Promise.reject(new Error("The browser connection closed."));
    const id = ++this.serial;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.socket.write(JSON.stringify({ id, method, params })).catch(error => {
        this.pending.delete(id);
        reject(error);
      });
    });
  }

  fire(method, params = {}) {
    this.send(method, params).catch(() => {});
  }

  async pump() {
    try {
      for (;;) {
        const raw = await this.socket.read();
        if (raw === null || raw === undefined) break;
        const message = JSON.parse(typeof raw === "string" ? raw : new TextDecoder().decode(raw));
        if (message.id) {
          const waiter = this.pending.get(message.id);
          if (!waiter) continue;
          this.pending.delete(message.id);
          if (message.error) waiter.reject(new Error(message.error.message || "DevTools request failed."));
          else waiter.resolve(message.result || {});
        } else {
          const handler = this.listeners.get(message.method);
          if (handler) await handler(message.params || {});
        }
      }
    } finally {
      this.closed = true;
      for (const waiter of this.pending.values()) waiter.reject(new Error("The browser connection closed."));
      this.pending.clear();
    }
  }

  close() {
    this.closed = true;
    this.socket.close().catch(() => {});
  }
}
