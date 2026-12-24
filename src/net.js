import { PROTOCOL_VERSION } from "../server/protocol.js";
const hostname = globalThis.location?.hostname || "localhost";
export const DEFAULT_RELAY =
  import.meta.env?.VITE_RELAY_URL ||
  (["localhost", "127.0.0.1"].includes(hostname) ||
  /^192\.168\.|^10\./.test(hostname)
    ? `ws://${hostname}:8787`
    : null);

const SEAT = "vesper-seat";
/** As long as the relay keeps an empty seat. */
const SEAT_LIFE = 600000;
/** Milliseconds between two signs of life, and without any before giving up. */
const PULSE = 4000,
  SILENCE = 12000;
const RETRIES = [250, 700, 1500, 2500, 4000];

const sessionStore = () => {
  try {
    return globalThis.sessionStorage ?? null;
  } catch {
    return null;
  }
};

/**
 * Connection owns its socket and handshake; rooms and runs have separate
 * lifetimes. The seat it was given in a room survives a lost connection, and
 * even a reload of the page: it is taken again without asking the player.
 *
 * Emits what the relay says, and three events of its own: "interrupted",
 * "resumed" (`live`: the run this page holds is still on) and "close", when
 * there is nothing to come back to.
 */
export class Net {
  constructor(
    url = DEFAULT_RELAY,
    {
      WebSocketImpl = globalThis.WebSocket,
      timeout = 6000,
      storage = sessionStore(),
      retries = RETRIES,
    } = {},
  ) {
    Object.assign(this, { url, WebSocketImpl, timeout, storage, retries });
    this.socket = null;
    this.connecting = null;
    this.id = null;
    this.room = null;
    this.seat = null;
    /** The run this page plays or loads, 0 outside of one. */
    this.run = 0;
    /** Number of the last lasting event received. */
    this.got = 0;
    this.lostAt = 0;
    this.polite = false;
    this.handlers = new Map();
    const page = globalThis.document;
    page?.addEventListener("visibilitychange", () => {
      this.send({ t: "view", hidden: page.hidden });
      if (!page.hidden) this.wake();
    });
    globalThis.addEventListener?.("online", () => this.wake());
  }
  on(type, handler) {
    if (!this.handlers.has(type)) this.handlers.set(type, new Set());
    this.handlers.get(type).add(handler);
    return () => this.handlers.get(type)?.delete(handler);
  }
  emit(type, payload) {
    for (const handler of this.handlers.get(type) || []) handler(payload);
  }
  get interrupted() {
    return this.lostAt > 0;
  }
  connect() {
    if (this.connecting) return this.connecting;
    if (this.socket?.readyState === 1 && this.greeted) return Promise.resolve();
    if (!this.url) return Promise.reject(new Error("relay-not-configured"));
    this.connecting = new Promise((resolve, reject) => {
      const socket = new this.WebSocketImpl(this.url);
      this.socket = socket;
      this.greeted = null;
      let settled = false;
      const finish = (error) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        this.connecting = null;
        if (!error) return resolve();
        reject(error);
        this.drop(socket);
      };
      const timer = setTimeout(
        () => finish(new Error("relay-unreachable")),
        this.timeout,
      );
      const fail = () => finish(new Error("relay-unreachable"));
      socket.addEventListener("error", fail, { once: true });
      socket.addEventListener("close", () => {
        fail();
        this.drop(socket);
      });
      socket.addEventListener("message", (event) => {
        if (this.socket !== socket) return;
        this.heard = Date.now();
        let message;
        try {
          message = JSON.parse(event.data);
        } catch {
          return;
        }
        if (!message || typeof message.t !== "string") return;
        if (message.t === "hello") {
          if (message.version !== PROTOCOL_VERSION) {
            // This page is out of date: no use in trying again.
            if (this.seat) this.giveUp();
            return finish(new Error("version-mismatch"));
          }
          this.greeted = message.id;
          if (this.seat) this.resume();
          else this.id = message.id;
          this.listen(socket);
          return finish();
        }
        if (settled && this.greeted !== null) this.receive(message);
      });
    });
    return this.connecting;
  }
  receive(m) {
    switch (m.t) {
      case "seat":
        this.id = m.id;
        if (this.seat?.token !== m.token) this.got = 0;
        this.seat = { code: m.code, id: m.id, token: m.token };
        this.remember();
        break;
      case "room":
        this.room = m.code ? m : null;
        if (!m.code) this.forget();
        break;
      case "start":
        if (this.room) Object.assign(this.room, { started: true, run: m.run });
        break;
      case "host":
        if (this.room) this.room.host = m.id;
        break;
      case "ev":
        // Handed over again after an interruption: once is enough.
        if (m.seq <= this.got) return;
        if (m.seq) this.got = m.seq;
        break;
      case "resumed":
        this.lostAt = 0;
        this.polite = false;
        if (globalThis.document?.hidden) this.send({ t: "view", hidden: true });
        break;
      case "error":
        if (!this.lostAt) break;
        if (m.code !== "busy") return this.giveUp();
        // The tab before this one is still closing. Wait for its last breath.
        this.timer = setTimeout(() => this.resume(), 3000);
        if (Date.now() - this.lostAt > 40000) this.giveUp();
        return;
    }
    this.emit(m.t, m);
  }
  /** Both ends say that they are there, and a silent line is a dead one. */
  listen(socket) {
    clearInterval(this.pulse);
    this.pulse = setInterval(() => {
      if (this.socket !== socket) return clearInterval(this.pulse);
      if (Date.now() - this.heard > SILENCE) return this.drop(socket);
      this.send({ t: "ping", got: this.got });
      if (this.seat) this.remember();
    }, PULSE);
    this.pulse.unref?.();
  }
  /** Something should have come by now: ask, and do not wait long. */
  probe(patience = 2000) {
    const { socket, heard } = this;
    if (this.probing === socket || !this.greeted || !socket) return;
    this.probing = socket;
    this.send({ t: "ping", got: this.got });
    const timer = setTimeout(() => {
      this.probing = null;
      if (this.socket === socket && this.heard === heard) this.drop(socket);
    }, patience);
    timer.unref?.();
  }
  /** The page or the network is back. */
  wake() {
    if (!this.lostAt) return this.probe();
    this.attempt = 0;
    this.retry();
  }
  /** This connection is over, whether or not the browser knows it yet. */
  drop(socket) {
    if (this.socket !== socket) return;
    this.socket = this.probing = null;
    clearInterval(this.pulse);
    socket.close();
    if (!this.seat) {
      this.room = this.id = null;
      // A relay that never answered is told by connect().
      if (this.greeted) this.emit("close");
      return;
    }
    if (!this.lostAt) {
      this.lostAt = Date.now();
      this.attempt = 0;
      this.emit("interrupted");
    }
    if (Date.now() - this.lostAt > SEAT_LIFE) return this.giveUp();
    clearTimeout(this.timer);
    const pause =
      this.retries[Math.min(this.attempt++, this.retries.length - 1)];
    this.timer = setTimeout(() => this.retry(), pause);
  }
  retry() {
    clearTimeout(this.timer);
    // A failed attempt drops its socket, which plans the next one.
    if (this.lostAt) this.connect().catch(() => {});
  }
  resume() {
    this.send({
      t: "resume",
      version: PROTOCOL_VERSION,
      code: this.seat.code,
      token: this.seat.token,
      run: this.run,
      got: this.got,
      ...(this.polite ? { polite: true } : {}),
    });
  }
  /** After a reload: the seat this tab had, if there is one. */
  recall() {
    let seat = null;
    try {
      seat = JSON.parse(this.storage?.getItem(SEAT));
    } catch {}
    if (this.seat || !seat?.token || !(Date.now() - seat.at < SEAT_LIFE))
      return false;
    this.seat = seat;
    this.id = seat.id;
    this.polite = true;
    this.lostAt = Date.now();
    this.attempt = 0;
    this.retry();
    return true;
  }
  remember() {
    try {
      this.storage?.setItem(
        SEAT,
        JSON.stringify({ ...this.seat, at: Date.now() }),
      );
    } catch {}
  }
  forget() {
    clearTimeout(this.timer);
    this.seat = null;
    this.lostAt = 0;
    this.polite = false;
    this.room = null;
    this.id = this.greeted;
    try {
      this.storage?.removeItem(SEAT);
    } catch {}
  }
  giveUp() {
    this.forget();
    this.emit("close");
  }
  send(message) {
    if (this.socket?.readyState === 1)
      this.socket.send(JSON.stringify(message));
  }
  create(name, map, difficulty = "normal") {
    this.send({
      t: "create",
      name,
      map,
      difficulty,
      version: PROTOCOL_VERSION,
    });
  }
  join(code, name) {
    this.send({ t: "join", code, name, version: PROTOCOL_VERSION });
  }
  leave() {
    this.send({ t: "leave" });
    this.forget();
  }
  settings(map, difficulty) {
    this.send({ t: "settings", map, difficulty });
  }
  start() {
    this.send({ t: "start" });
  }
  /** Asks to join the run the others are playing. */
  enter() {
    this.send({ t: "enter" });
  }
  ready(run, phone = false) {
    this.send({ t: "ready", run, phone });
  }
  /** Back in the lobby while the others go on. */
  out(run) {
    if (this.run === run) this.run = 0;
    this.send({ t: "out", run });
  }
  relay(to, m) {
    this.send({ t: "relay", to, m, run: this.room?.run });
  }
  close() {
    const { socket } = this;
    this.forget();
    if (socket) this.drop(socket);
  }
}
