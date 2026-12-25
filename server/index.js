import { randomUUID } from "node:crypto";
import http from "node:http";
import { pathToFileURL } from "node:url";
import { WebSocketServer } from "ws";
import {
  PROTOCOL_VERSION,
  COOP_MAPS,
  LASTING_EVENTS,
  MAX_PLAYERS,
  MAX_MESSAGE_BYTES,
  canRelay,
} from "./protocol.js";
// Nécrose relay server. Rooms of up to four players identified by a short
// code. The server never simulates the game: the host runs it and every
// message is forwarded, so a single small Node process serves many rooms.
//
// A seat outlives its connection. A phone that changes network, a locked
// screen or a reloaded page only leaves the seat empty for a while: whoever
// comes back with its token sits down again, in the lobby or in the middle of
// a run. The code of a room also opens a run that has already begun. And a
// run outlives its host: a teammate takes over, from what they have seen.

const DIFFICULTIES = ["story", "normal", "nightmare"];
const CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ";
const NAMELESS = "Survivant";
/** A burst is what a phone sends when its network wakes up: it is allowed. */
const BUDGET = { burst: 240, perMs: 0.12, abuse: -3000 };
/** Bytes waiting for a slow player: late frames are dropped, then the player. */
const BACKLOG = { frames: 256 * 1024, player: 8 * 1024 * 1024 };
/** Lasting events kept for a player who has not acknowledged them yet. */
const KEPT = 300;

const reachable = (player) => !!player?.socket && !player.hidden;

export function createRelay({
  port = 8787,
  host = "0.0.0.0",
  heartbeatMs = 10000,
  /** Without a sign of life for this long, a connection is a dead one. */
  silenceMs = 35000,
  /** How long an empty seat stays reserved. */
  seatMs = 600000,
  /** How long a run waits for its host before a teammate takes over. */
  hostMs = 15000,
  /** The same, for a host whose phone is locked: it simulates nothing. */
  phoneMs = 2500,
  /** How long the others wait for somebody who is still loading. */
  launchMs = 40000,
} = {}) {
  const rooms = new Map();
  let nextId = 1;

  const makeCode = () => {
    let code;
    do {
      code = Array.from(
        { length: 4 },
        () => CODE_ALPHABET[Math.floor(Math.random() * CODE_ALPHABET.length)],
      ).join("");
    } while (rooms.has(code));
    return code;
  };
  const newPlayer = (socket) => ({
    id: nextId++,
    name: NAMELESS,
    token: randomUUID(),
    socket,
    room: null,
    seat: 0,
    away: false,
    /**
     * Their page is behind another one. A computer still simulates there, for
     * as long as its browser lets it; a phone does not.
     */
    hidden: false,
    /** When they stopped being there, by either way. */
    absentAt: 0,
    phone: false,
    timer: null,
    /** Lasting events, numbered, until the page says it has them. */
    kept: [],
    sequence: 0,
  });

  // ---------- sending ----------
  const write = (socket, data, frame = false) => {
    if (socket?.readyState !== 1) return;
    if (socket.bufferedAmount > BACKLOG.player) return socket.terminate();
    if (frame && socket.bufferedAmount > BACKLOG.frames) return;
    socket.send(data);
  };
  const send = (socket, message) => write(socket, JSON.stringify(message));
  const broadcast = (room, message, except = null) => {
    const data = JSON.stringify(message);
    for (const p of room.players) if (p !== except) write(p.socket, data);
  };
  /** A message of the game, for some of those who are in the run. */
  const deliver = (players, message) => {
    const lasting = message.t === "ev" && LASTING_EVENTS.has(message.k);
    const data = lasting ? null : JSON.stringify(message);
    for (const p of players) {
      if (!lasting) {
        write(p.socket, data, message.t === "state");
        continue;
      }
      const kept = { ...message, seq: ++p.sequence };
      p.kept.push(kept);
      if (p.kept.length > KEPT) p.kept.shift();
      send(p.socket, kept);
    }
  };
  const error = (socket, code) => send(socket, { t: "error", code });

  // ---------- rooms ----------
  const inRun = (room) => room.players.filter((p) => room.ready.has(p.id));
  const card = ({ id, name, seat, away }) => ({ id, name, seat, away });
  const roomInfo = (room) => ({
    t: "room",
    code: room.code,
    host: room.host,
    started: room.started,
    run: room.run,
    map: room.map,
    difficulty: room.difficulty,
    players: room.players.map((p) => ({
      ...card(p),
      in: room.ready.has(p.id),
    })),
  });
  const tell = (room) => broadcast(room, roomInfo(room));
  const greet = ({ socket, id, token, room }) =>
    send(socket, { t: "seat", code: room.code, id, token });

  /** The room is a lobby again. */
  const closeRun = (room) => {
    room.started = room.active = room.overdue = false;
    room.last = null;
    room.ready.clear();
    room.loading.clear();
    clearTimeout(room.launchTimer);
    clearTimeout(room.hostTimer);
    room.hostTimer = null;
  };
  const appoint = (room, player) => {
    room.host = player.id;
    broadcast(room, { t: "host", id: player.id, run: room.run });
    clearTimeout(room.hostTimer);
    room.hostTimer = null;
    watchHost(room);
  };
  const leader = (room) => room.players.find((p) => p.id === room.host);
  /** Somebody simulates the run, or is about to. */
  const led = (room) =>
    reachable(leader(room)) &&
    (room.ready.has(room.host) || room.loading.has(room.host));
  /** Who can carry the run on: present if possible, better on a computer. */
  const successor = (room, anyone = false) =>
    inRun(room)
      .filter((p) => p.id !== room.host && (anyone || reachable(p)))
      .sort(
        (a, b) =>
          reachable(b) - reachable(a) || a.phone - b.phone || a.seat - b.seat,
      )[0];
  /** A run without anybody to simulate it only waits so long. */
  const watchHost = (room) => {
    if (!room.started || led(room)) {
      clearTimeout(room.hostTimer);
      room.hostTimer = null;
      return;
    }
    const { absentAt = 0, phone, socket } = leader(room) || {},
      patience = phone && socket ? phoneMs : hostMs;
    room.hostTimer ??= setTimeout(
      () => {
        room.hostTimer = null;
        const next = successor(room);
        if (!next) return;
        appoint(room, next);
        launchWhenReady(room);
        tell(room);
      },
      Math.max(0, absentAt + patience - Date.now()),
    );
  };
  /** The host has left the run for good, or no longer has it. */
  const succeed = (room) => {
    if (room.started) {
      const next =
        successor(room, true) ??
        // Nobody is in it yet: somebody on their way in will do.
        room.players.find((p) => p.id !== room.host && room.loading.has(p.id));
      if (next) return appoint(room, next);
      const { run } = room;
      closeRun(room);
      broadcast(room, { t: "stop", run });
    }
    if (room.players.some((p) => p.id === room.host)) return;
    appoint(room, room.players.find((p) => p.socket) || room.players[0]);
  };

  // ---------- seats ----------
  const seat = (player, room) => {
    let free = 0;
    while (room.players.some((p) => p.seat === free)) free++;
    player.seat = free;
    player.room = room;
    room.players.push(player);
    room.players.sort((a, b) => a.seat - b.seat);
    greet(player);
  };
  const leave = (player) => {
    const { room } = player;
    if (!room) return;
    clearTimeout(player.timer);
    player.room = null;
    player.away = false;
    player.kept.length = 0;
    room.players = room.players.filter((p) => p !== player);
    room.ready.delete(player.id);
    room.loading.delete(player.id);
    if (!room.players.length) {
      closeRun(room);
      rooms.delete(room.code);
      return;
    }
    broadcast(room, { t: "left", id: player.id, name: player.name });
    if (room.host === player.id) succeed(room);
    launchWhenReady(room);
    tell(room);
  };
  /** The connection is gone, the seat stays. */
  const lose = (player) => {
    player.socket = null;
    const { room } = player;
    if (!room) return;
    player.away = true;
    if (!player.hidden) player.absentAt = Date.now();
    player.timer = setTimeout(() => leave(player), seatMs);
    room.loading.delete(player.id);
    broadcast(room, { t: "away", id: player.id, name: player.name });
    watchHost(room);
    launchWhenReady(room);
    tell(room);
  };
  /**
   * Sits a new connection down in a seat that was already theirs. The run
   * goes on in a page that still holds it; a reloaded page has lost it, and
   * enters again when its player says so.
   */
  const comeBack = (link, player, { run = 0, got = 0 } = {}) => {
    const { room } = player,
      { socket } = link,
      old = player.socket;
    link.player.socket = null;
    link.player = player;
    player.socket = socket;
    player.away = player.hidden = false;
    clearTimeout(player.timer);
    if (old && old !== socket) old.terminate();
    const live = room.started && run === room.run;
    if (live && !room.active && !room.ready.has(player.id))
      room.loading.add(player.id);
    if (!live) {
      room.ready.delete(player.id);
      room.loading.delete(player.id);
      // They were playing alone: the run waits for them, as they left it.
      const waits = room.active && !successor(room, true);
      if (room.started && room.host === player.id && !waits) succeed(room);
    }
    greet(player);
    send(socket, roomInfo(room));
    // The last words of a run still count for whoever was playing it.
    player.kept = player.kept.filter((m) => m.run === run && m.seq > got);
    for (const message of player.kept) send(socket, message);
    send(socket, { t: "resumed", run: room.run, live });
    broadcast(room, { t: "back", id: player.id, name: player.name }, player);
    watchHost(room);
    launchWhenReady(room);
    broadcast(room, roomInfo(room), player);
  };

  // ---------- runs ----------
  const briefing = (room, late) => ({
    t: "start",
    run: room.run,
    map: room.map,
    difficulty: room.difficulty,
    host: room.host,
    players: room.players.map(card),
    ...(late ? { late: true } : {}),
  });
  /** Joins a run in progress: the others only hear of it once it is loaded. */
  const enter = (player) => {
    const { room } = player;
    if (!room?.started || room.ready.has(player.id)) return;
    if (!room.active) room.loading.add(player.id);
    send(player.socket, briefing(room, room.active));
  };
  const launchWhenReady = (room) => {
    if (!room.started || room.active) return;
    const names = room.players
      .filter((p) => room.loading.has(p.id))
      .map((p) => p.name);
    if (!room.overdue && (names.length || !room.ready.has(room.host))) {
      const message = { t: "waiting", names };
      for (const p of inRun(room)) send(p.socket, message);
      return;
    }
    if (!room.ready.has(room.host)) {
      const next = successor(room);
      if (!next) return;
      appoint(room, next);
    }
    clearTimeout(room.launchTimer);
    room.active = true;
    const message = { t: "go", run: room.run, players: [...room.ready] };
    for (const p of inRun(room)) send(p.socket, message);
  };

  const server = http.createServer((req, res) => {
    res.writeHead(200, {
      "Content-Type": "application/json",
      "Access-Control-Allow-Origin": "*",
    });
    res.end(
      JSON.stringify({
        service: "vesper-relay",
        protocol: PROTOCOL_VERSION,
        rooms: rooms.size,
        players: [...rooms.values()].reduce((n, r) => n + r.players.length, 0),
      }),
    );
  });
  const wss = new WebSocketServer({
    server,
    maxPayload: MAX_MESSAGE_BYTES,
    perMessageDeflate: false,
  });
  const links = new Set();

  // ---------- messages ----------
  const handlers = {
    /** `got`: the last lasting event this page has received. */
    ping({ player, socket }, m) {
      if (Number.isSafeInteger(m.got))
        player.kept = player.kept.filter(({ seq }) => seq > m.got);
      send(socket, { t: "pong" });
    },
    create(link, m) {
      if (m.version !== PROTOCOL_VERSION)
        return error(link.socket, "version-mismatch");
      const { player } = link;
      leave(player);
      player.name = String(m.name || NAMELESS).slice(0, 16);
      const room = {
        code: makeCode(),
        host: player.id,
        players: [],
        started: false,
        active: false,
        /** Loaded too long: the run begins with those who are there. */
        overdue: false,
        run: 0,
        /** In the run. */
        ready: new Set(),
        /** On their way in. */
        loading: new Set(),
        /** The last picture of the run, for whoever comes in or takes over. */
        last: null,
        launchTimer: null,
        hostTimer: null,
        map: COOP_MAPS.includes(m.map) ? m.map : COOP_MAPS[0],
        difficulty: DIFFICULTIES.includes(m.difficulty)
          ? m.difficulty
          : "normal",
      };
      rooms.set(room.code, room);
      seat(player, room);
      tell(room);
    },
    join(link, m) {
      if (m.version !== PROTOCOL_VERSION)
        return error(link.socket, "version-mismatch");
      const room = rooms.get(String(m.code || "").toUpperCase());
      if (!room) return error(link.socket, "no-room");
      if (link.player.room === room) return;
      const name = String(m.name || NAMELESS).slice(0, 16);
      const full = room.players.length >= MAX_PLAYERS;
      // Back by the front door, without the token: the empty seat that bears
      // the same name is theirs.
      const empty = room.players.find(
        (p) => p.away && p.name === name && (full || name !== NAMELESS),
      );
      if (!empty && full) return error(link.socket, "full");
      leave(link.player);
      if (empty) comeBack(link, empty);
      else {
        link.player.name = name;
        seat(link.player, room);
        tell(room);
      }
      enter(link.player);
    },
    resume(link, m) {
      if (m.version !== PROTOCOL_VERSION)
        return error(link.socket, "version-mismatch");
      const room = rooms.get(String(m.code || "").toUpperCase());
      const player = room?.players.find((p) => p.token === m.token);
      if (!player) return error(link.socket, "gone");
      if (player === link.player) return;
      // A second tab may hold the same token: it does not evict the first.
      if (m.polite && player.socket) return error(link.socket, "busy");
      leave(link.player);
      comeBack(link, player, m);
    },
    leave({ player, socket }) {
      leave(player);
      send(socket, { t: "room", code: null, players: [] });
    },
    settings({ player }, m) {
      const { room } = player;
      if (!room || room.host !== player.id || room.started) return;
      if (COOP_MAPS.includes(m.map)) room.map = m.map;
      if (DIFFICULTIES.includes(m.difficulty)) room.difficulty = m.difficulty;
      tell(room);
    },
    start({ player }) {
      const { room } = player;
      if (!room || room.host !== player.id || room.started) return;
      closeRun(room);
      room.started = true;
      room.run++;
      for (const p of room.players) {
        p.kept.length = 0;
        if (reachable(p)) room.loading.add(p.id);
      }
      room.launchTimer = setTimeout(() => {
        room.overdue = true;
        launchWhenReady(room);
        tell(room);
      }, launchMs);
      broadcast(room, briefing(room, false));
      tell(room);
    },
    enter({ player }) {
      enter(player);
    },
    ready({ player }, m) {
      const { room } = player;
      if (!room?.started || m.run !== room.run) return;
      player.phone = !!m.phone;
      // Asked again after an interruption: they may have missed the signal.
      const known = room.ready.has(player.id);
      room.loading.delete(player.id);
      room.ready.add(player.id);
      if (room.active) {
        // Nobody plays it any more: whoever comes in carries it on.
        if (!room.ready.has(room.host)) appoint(room, player);
        watchHost(room);
        if (room.last)
          send(player.socket, { t: "last", run: room.run, state: room.last });
        send(player.socket, {
          t: "go",
          run: room.run,
          players: [...room.ready],
          late: true,
        });
        if (known) return;
        const joined = { t: "joined", run: room.run, ...card(player) };
        for (const p of inRun(room)) if (p !== player) send(p.socket, joined);
      } else {
        watchHost(room);
        launchWhenReady(room);
      }
      tell(room);
    },
    /** Out of the run, still in the room: the door stays open. */
    out({ player }, m) {
      const { room } = player;
      if (!room?.started || m.run !== room.run) return;
      const played = room.ready.delete(player.id),
        host = room.host === player.id;
      // A host in the lobby gives up a run that nobody plays.
      if (!room.loading.delete(player.id) && !played && !host) return;
      if (played)
        broadcast(room, { t: "out", id: player.id, name: player.name }, player);
      if (host || !(room.ready.size + room.loading.size)) succeed(room);
      launchWhenReady(room);
      tell(room);
    },
    /** A page behind another one: a host there may stop at any time. */
    view({ player }, m) {
      if (!player.hidden) player.absentAt = Date.now();
      player.hidden = !!m.hidden;
      if (player.room) watchHost(player.room);
    },
    relay({ player }, m) {
      // to: "host" | "all" | numeric id. The sender id is stamped so peers
      // can trust who spoke without the host having to sign anything.
      const { room } = player;
      if (!room?.active || m.run !== room.run || !room.ready.has(player.id))
        return;
      const leads = room.host === player.id;
      if (!canRelay(m.m, leads) || (!leads && m.to !== "host")) return;
      if (m.m.t === "state") room.last = m.m;
      const to = m.to === "host" ? room.host : m.to;
      deliver(
        inRun(room).filter(
          (p) => p !== player && (to === "all" || p.id === to),
        ),
        { ...m.m, from: player.id, run: room.run },
      );
      if (leads && m.m.k === "end") {
        closeRun(room);
        tell(room);
      }
    },
  };

  /** False once this connection has spent what it may say. */
  const affords = (link, m) => {
    const now = Date.now();
    link.budget = Math.min(
      BUDGET.burst,
      link.budget + (now - link.at) * BUDGET.perMs,
    );
    link.at = now;
    link.budget--;
    if (link.budget > 0) return true;
    if (link.budget < BUDGET.abuse) {
      link.socket.close(1008, "rate-limit");
      return false;
    }
    // Old positions are worth nothing. Everything else still counts.
    return m.t !== "relay" || (m.m?.t !== "state" && m.m?.k !== "input");
  };
  wss.on("connection", (socket) => {
    const link = {
      socket,
      player: newPlayer(socket),
      budget: BUDGET.burst,
      at: Date.now(),
      heard: Date.now(),
    };
    links.add(link);
    // Invalid framing and oversized payloads emit on this socket. Close that
    // connection without letting an unhandled error terminate every room.
    socket.on("error", () => socket.terminate());
    socket.on("pong", () => (link.heard = Date.now()));
    socket.on("message", (raw) => {
      link.heard = Date.now();
      let m;
      try {
        m = JSON.parse(raw);
      } catch {
        return;
      }
      if (typeof m?.t !== "string" || !Object.hasOwn(handlers, m.t)) return;
      if (affords(link, m)) handlers[m.t](link, m);
    });
    socket.on("close", () => {
      links.delete(link);
      if (link.player.socket === socket) lose(link.player);
    });
    send(socket, {
      t: "hello",
      id: link.player.id,
      version: PROTOCOL_VERSION,
    });
  });
  const heartbeat = setInterval(() => {
    const now = Date.now();
    for (const { socket, heard } of links)
      if (now - heard > silenceMs) socket.terminate();
      else socket.ping();
  }, heartbeatMs);
  const ready = new Promise((resolve, reject) => {
    server.once("error", reject);
    wss.once("error", reject);
    server.listen(port, host, () => resolve(server.address()));
  });
  ready.catch(() => clearInterval(heartbeat));
  return {
    server,
    wss,
    rooms,
    ready,
    async close() {
      clearInterval(heartbeat);
      for (const room of rooms.values()) {
        closeRun(room);
        for (const p of room.players) {
          clearTimeout(p.timer);
          p.room = null;
        }
      }
      rooms.clear();
      for (const client of wss.clients) client.terminate();
      await new Promise((resolve) => wss.close(resolve));
      await new Promise((resolve) => server.close(resolve));
    },
  };
}
if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  const relay = createRelay({ port: Number(process.env.PORT || 8787) });
  relay.ready.then((address) =>
    console.log("Nécrose relay listening on " + address.port),
  );
  for (const signal of ["SIGINT", "SIGTERM"])
    process.on(signal, () => {
      void relay.close();
    });
}
