import test from "node:test";
import assert from "node:assert/strict";
import { WebSocket } from "ws";
import { createRelay } from "../server/index.js";
import { createLauncher } from "../src/app/launch.js";
import { Net } from "../src/net.js";

const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
/** The storage of one tab. */
const tab = (entries = {}) => ({
  entries,
  getItem: (key) => entries[key] ?? null,
  setItem: (key, value) => (entries[key] = value),
  removeItem: (key) => delete entries[key],
});
const next = (net, type, accept = () => true) =>
  new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      off();
      reject(new Error(`${type} never came`));
    }, 3000);
    const off = net.on(type, (m) => {
      if (!accept(m)) return;
      clearTimeout(timer);
      off();
      resolve(m);
    });
  });
/** Everything a page hears, in order. */
function listen(net, ...types) {
  const heard = [];
  for (const type of types) net.on(type, (m) => heard.push({ ...m, t: type }));
  return heard;
}
const score = (points) => ({
  t: "ev",
  k: "score",
  points,
  head: false,
  type: "walker",
});
const picture = (n) => ({
  t: "state",
  n,
  wave: 3,
  phase: "wave",
  timer: 0,
  remaining: 4,
  power: 1,
  paused: false,
  doors: [],
  box: null,
  extraction: -1,
  p: [],
  e: [],
  k: [],
  j: [],
});

/** The page is gone. All that stays is the storage of its tab. */
function unload(net) {
  const left = tab({ ...net.storage.entries });
  net.close();
  return left;
}

/** A relay in a hurry, and pages that sit down at it. */
async function open(t, options = {}) {
  const relay = createRelay({
    port: 0,
    host: "127.0.0.1",
    hostMs: 120,
    ...options,
  });
  const { port } = await relay.ready;
  const pages = [];
  t.after(async () => {
    for (const page of pages) page.close();
    await relay.close();
  });
  const page = (storage = tab()) => {
    const net = new Net(`ws://127.0.0.1:${port}`, {
      WebSocketImpl: WebSocket,
      retries: [15, 30],
      storage,
    });
    pages.push(net);
    return net;
  };
  /** A room, everybody in it. */
  const room = async (...names) => {
    const [host, ...guests] = names.map(() => page());
    await host.connect();
    let seated = next(host, "room");
    host.create(names[0], "ward", "normal");
    const { code } = await seated;
    for (const [i, guest] of guests.entries()) {
      await guest.connect();
      seated = next(guest, "room");
      guest.join(code, names[i + 1]);
      await seated;
    }
    return [host, ...guests];
  };
  /** The same, in the middle of a run. */
  const run = async (...names) => {
    const team = await room(...names);
    const started = team.map((net) => next(net, "start"));
    team[0].start();
    const [{ run: id }] = await Promise.all(started);
    const gone = team.map((net) => next(net, "go"));
    for (const net of team) {
      net.run = id;
      net.ready(id);
    }
    await Promise.all(gone);
    return team;
  };
  return { relay, page, room, run };
}

test("a cut connection keeps its seat, its run and what it missed", async (t) => {
  const { relay, run } = await open(t);
  const [host, guest, other] = await run("Alpha", "Bravo", "Charlie");
  const { id, seat } = guest;
  const heard = listen(guest, "interrupted", "ev", "state", "resumed", "close");
  const known = next(guest, "ev");
  host.relay(guest.id, score(10));
  await known;
  const away = next(other, "away"),
    back = next(other, "back"),
    resumed = next(guest, "resumed");
  guest.socket.terminate();
  assert.equal((await away).name, "Bravo");
  assert.equal(relay.rooms.get(seat.code).players.length, 3, "still seated");
  host.relay("all", picture(1));
  host.relay(guest.id, score(20));
  host.relay(guest.id, score(30));
  assert.equal((await resumed).live, true);
  assert.equal((await back).id, id);
  assert.equal(guest.id, id);
  assert.equal(guest.room.players.find((p) => p.id === id).in, true);
  const later = next(guest, "ev", (m) => m.points === 40);
  host.relay(guest.id, score(40));
  await later;
  assert.deepEqual(
    heard.map((m) => m.points ?? m.t),
    [10, "interrupted", 20, 30, "resumed", 40],
    "each point once and in order, no stale picture",
  );
});

test("a page drops a line that carries nothing any more", async (t) => {
  const { run } = await open(t);
  const [, guest] = await run("Alpha", "Bravo");
  const { socket } = guest;
  t.after(() => socket.terminate());
  socket._socket.pause();
  const resumed = next(guest, "resumed");
  guest.probe(40);
  assert.equal((await resumed).live, true);
  assert.notEqual(guest.socket, socket);
});

test("the relay gives up on a silent page, not on its seat", async (t) => {
  const { room } = await open(t, { heartbeatMs: 20, silenceMs: 90 });
  const [host, guest] = await room("Alpha", "Bravo");
  const { socket } = guest;
  t.after(() => socket.terminate());
  const away = next(host, "away");
  socket._socket.pause();
  assert.equal((await away).name, "Bravo");
  assert.equal(host.room.players.length, 2);
});

test("a reloaded page sits down again and enters when its player says so", async (t) => {
  const { page, run } = await open(t);
  const [host, guest] = await run("Alpha", "Bravo");
  const { id } = guest;
  host.relay("all", picture(7));
  await next(guest, "state");
  const gone = next(host, "away");
  const reloaded = page(unload(guest));
  await gone;
  const told = next(
    host,
    "room",
    (m) => m.players.find((p) => p.id === id)?.in === false,
  );
  assert.equal(reloaded.recall(), true);
  assert.equal((await next(reloaded, "resumed")).live, false);
  await told;
  assert.equal(reloaded.id, id);
  assert.equal(reloaded.room.started, true);
  const start = next(reloaded, "start");
  reloaded.enter();
  const { run: number, late } = await start;
  assert.equal(late, true);
  const joined = next(host, "joined"),
    last = next(reloaded, "last"),
    go = next(reloaded, "go");
  reloaded.ready(number);
  assert.equal((await joined).name, "Bravo");
  assert.equal((await last).state.n, 7, "it opens on the run as it stands");
  assert.equal((await go).late, true);
  // Another visit, long after: nothing to come back to.
  assert.equal(page(tab()).recall(), false);
});

test("a duplicated tab does not chase the one that plays", async (t) => {
  const { page, run } = await open(t);
  const [, guest] = await run("Alpha", "Bravo");
  const twin = page(tab({ ...guest.storage.entries }));
  const heard = listen(guest, "interrupted");
  assert.equal(twin.recall(), true);
  await pause(100);
  assert.deepEqual(heard, []);
  assert.equal(twin.interrupted, true, "it waits its turn");
});

test("the code of a room opens a run that has begun", async (t) => {
  const { page, run } = await open(t);
  const [host, guest] = await run("Alpha", "Bravo");
  const newcomer = page();
  await newcomer.connect();
  const start = next(newcomer, "start");
  newcomer.join(host.room.code.toLowerCase(), "Charlie");
  const { late, run: number, host: leader, map } = await start;
  assert.deepEqual([late, leader, map], [true, host.id, "ward"]);
  // Nobody hears of a player who is still loading, and nothing stops.
  const heard = listen(guest, "joined", "stop", "ev");
  host.relay("all", score(5));
  await next(guest, "ev");
  assert.deepEqual(
    heard.map((m) => m.t),
    ["ev"],
  );
  const joined = next(guest, "joined");
  newcomer.ready(number);
  assert.equal((await joined).name, "Charlie");
  // Without a token either: the empty seat with the same name is theirs.
  const { id } = guest,
    away = next(host, "away");
  unload(guest);
  await away;
  const again = page();
  await again.connect();
  const welcome = next(again, "start");
  again.join(host.room.code, "Bravo");
  assert.equal((await welcome).late, true);
  assert.equal(again.id, id);
  assert.equal(host.room.players.length, 3);
});

test("a run outlives its host", async (t) => {
  const { run } = await open(t);
  const [host, phone, computer] = await run("Alpha", "Bravo", "Charlie");
  phone.ready(phone.run, true);
  const { retries } = host;
  // Long enough for the others to go on without them.
  host.retries = [400];
  const appointed = next(phone, "host");
  host.socket.terminate();
  assert.equal((await appointed).id, computer.id, "a computer comes first");
  host.retries = retries;
  const got = next(phone, "state");
  computer.relay("all", picture(3));
  assert.equal((await got).from, computer.id);
  const resumed = await next(host, "resumed");
  assert.equal(resumed.live, true, "back among the others");
  assert.equal(host.room.host, computer.id);
  // One who leaves for good is replaced at once.
  const replaced = next(phone, "host");
  computer.out(computer.run);
  assert.equal((await replaced).id, host.id, "the first seat");
  assert.equal(computer.room.started, true, "the door stays open");
  const last = next(phone, "host");
  host.leave();
  assert.equal((await last).id, phone.id);
  assert.equal(phone.room.players.length, 2);
});

test("a host behind another page is replaced, a guest is not", async (t) => {
  const { run } = await open(t);
  const [host, guest] = await run("Alpha", "Bravo");
  const heard = listen(host, "host");
  guest.send({ t: "view", hidden: true });
  await pause(160);
  assert.deepEqual(heard, []);
  guest.send({ t: "view", hidden: false });
  // A glance elsewhere changes nothing.
  host.send({ t: "view", hidden: true });
  await pause(30);
  host.send({ t: "view", hidden: false });
  await pause(150);
  assert.deepEqual(heard, []);
  const replaced = next(host, "host");
  host.send({ t: "view", hidden: true });
  assert.equal((await replaced).id, guest.id);
});

test("a phone in a pocket hands the run over sooner than a computer", async (t) => {
  const { room } = await open(t, { hostMs: 5000, phoneMs: 60 });
  const start = async (phone) => {
    const [host, guest] = await room("Alpha", "Bravo");
    const started = [host, guest].map((net) => next(net, "start"));
    host.start();
    const [{ run }] = await Promise.all(started);
    const gone = [host, guest].map((net) => next(net, "go"));
    for (const net of [host, guest]) {
      net.run = run;
      net.ready(run, phone && net === host);
    }
    await Promise.all(gone);
    return [host, guest];
  };
  const [phone, mate] = await start(true),
    replaced = next(mate, "host");
  phone.send({ t: "view", hidden: true });
  assert.equal((await replaced).id, mate.id);
  // A computer goes on behind another window: it is given its time.
  const [computer, other] = await start(false),
    heard = listen(other, "host");
  computer.send({ t: "view", hidden: true });
  await pause(200);
  assert.deepEqual(heard, []);
});

test("a run played alone waits for a reload, until it is given up", async (t) => {
  const { page, run } = await open(t);
  const [host] = await run("Alpha");
  host.relay("all", picture(9));
  await pause(20);
  let back = page(unload(host));
  await pause(20);
  back.recall();
  assert.equal((await next(back, "resumed")).live, false);
  assert.equal(back.room.started, true);
  back.enter();
  const { run: number } = await next(back, "start");
  back.run = number;
  const last = next(back, "last"),
    go = next(back, "go");
  back.ready(number);
  assert.equal((await last).state.n, 9);
  assert.equal((await go).late, true);
  assert.equal(back.room.host, back.id);
  // Reloaded again, and this time they have had enough.
  back = page(unload(back));
  await pause(20);
  back.recall();
  await next(back, "resumed");
  const stopped = next(back, "stop");
  back.out(number);
  await stopped;
  const start = next(back, "start");
  back.start();
  assert.equal((await start).run, number + 1);
});

test("a run waits for those who load, not for those who gave up", async (t) => {
  const { room } = await open(t, { launchMs: 250 });
  const team = await room("Alpha", "Bravo", "Charlie", "Delta");
  const [host, guest, quitter, slow] = team;
  const started = team.map((net) => next(net, "start"));
  host.start();
  const [{ run }] = await Promise.all(started);
  const waiting = next(host, "waiting", (m) => m.names.length === 1);
  host.ready(run);
  guest.ready(run);
  quitter.out(run);
  assert.deepEqual((await waiting).names, ["Delta"]);
  const went = Date.now(),
    go = next(host, "go");
  // An interruption while the others wait does not cancel anything.
  const resumed = next(guest, "resumed");
  guest.run = run;
  guest.socket.terminate();
  assert.equal((await resumed).live, true);
  assert.deepEqual((await go).players, [host.id, guest.id]);
  assert.ok(Date.now() - went < 1000);
  // The slow one comes in when it can.
  const late = next(slow, "go");
  slow.ready(run);
  assert.equal((await late).late, true);
  // A signal missed during an interruption is given again.
  const again = next(guest, "go");
  guest.ready(run);
  assert.equal((await again).late, true);
});

/** Both have pressed start, or heard it: the run is loading. */
async function loading(team) {
  const started = team.map((net) => next(net, "start"));
  team[0].start();
  return (await Promise.all(started))[0];
}

test("a line cut while the run loads does not close it", async (t) => {
  const { room } = await open(t);
  const [host, guest] = await room("Alpha", "Bravo");
  const closed = listen(guest, "stop");
  const briefing = await loading([host, guest]);
  // The launcher of the page, held before the first download.
  globalThis.matchMedia = () => ({ matches: false });
  t.after(() => delete globalThis.matchMedia);
  createLauncher({
    net: host,
    sound: { setVolume() {}, setMusicVolume() {}, async init() {} },
    getSettings: () => ({}),
    getSelection: () => ({}),
    beforeLaunch: () => new Promise(() => {}),
  }).start(null, briefing);
  const resumed = next(host, "resumed");
  host.socket.terminate();
  assert.equal((await resumed).live, true, "still on its way in");
  const go = next(guest, "go");
  guest.ready(briefing.run);
  host.ready(briefing.run);
  assert.deepEqual((await go).players.sort(), [host.id, guest.id].sort());
  assert.equal(guest.room.host, host.id);
  assert.deepEqual(closed, []);
});

test("a host who gives up a run that loads leaves it to the others", async (t) => {
  const { page, room } = await open(t);
  for (const goes of ["out", "leave", "reload"]) {
    const [host, guest] = await room("Alpha", "Bravo");
    const closed = listen(guest, "stop");
    const { run } = await loading([host, guest]);
    const appointed = next(guest, "host");
    if (goes === "reload") page(unload(host)).recall();
    else host[goes](run);
    assert.equal((await appointed).id, guest.id, goes);
    const go = next(guest, "go");
    guest.ready(run);
    assert.deepEqual((await go).players, [guest.id], goes);
    assert.deepEqual(closed, [], goes);
  }
});

test("the end of a run opens the lobby again", async (t) => {
  const { run } = await open(t);
  const [host, guest] = await run("Alpha", "Bravo");
  const ended = next(guest, "ev"),
    lobby = next(guest, "room", (m) => !m.started);
  guest.settings("abbey", "story");
  host.relay("all", { t: "ev", k: "end", victory: true, wave: 4 });
  assert.equal((await ended).victory, true);
  assert.equal((await lobby).map, "ward", "only the host chooses");
  const chosen = next(guest, "room");
  host.settings("abbey", "nightmare");
  const { map, difficulty } = await chosen;
  assert.deepEqual([map, difficulty], ["abbey", "nightmare"]);
  const start = next(guest, "start");
  host.start();
  assert.equal((await start).map, "abbey");
});

test("a burst only costs late positions", async (t) => {
  const { run } = await open(t);
  const [host, guest] = await run("Alpha", "Bravo");
  const heard = listen(guest, "ev", "state");
  // What a phone sends at once when its network wakes up.
  for (let i = 1; i <= 400; i++) {
    host.relay("all", picture(i));
    if (i % 4 === 0) host.relay("all", score(i));
  }
  await next(guest, "ev", (m) => m.points === 400);
  assert.equal(heard.filter((m) => m.t === "ev").length, 100);
  const pictures = heard.filter((m) => m.t === "state").length;
  assert.ok(pictures > 100 && pictures < 300, `${pictures} pictures`);
  assert.equal(host.socket.readyState, 1);
});

test("an empty seat is given back in the end, and so is an empty room", async (t) => {
  const { relay, room } = await open(t, { seatMs: 80 });
  const [host, guest] = await room("Alpha", "Bravo");
  const left = next(host, "left");
  guest.retries = host.retries = [200];
  guest.socket.terminate();
  assert.equal((await left).name, "Bravo");
  assert.equal(host.room.players.length, 1);
  const refused = next(guest, "close");
  await refused;
  assert.equal(guest.seat, null);
  assert.equal(guest.storage.getItem("vesper-seat"), null);
  host.socket.terminate();
  await pause(140);
  assert.equal(relay.rooms.size, 0);
});
