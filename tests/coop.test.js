import test from "node:test";
import assert from "node:assert/strict";
import { Group, PerspectiveCamera, Scene, Vector3 } from "three";
import { Session } from "../src/multiplayer.js";
import { WardMission } from "../src/maps/ward/gameplay.js";
import { Navigation } from "../src/logic.js";
import { keepKit, recallKit } from "../src/network/kit.js";
import { PLAYER_FLAGS, validSnapshot } from "../server/protocol.js";

/** A building with everything the mission touches, and nothing to draw. */
function building() {
  const signal = () => ({ color: { set() {} }, level: 1 });
  const machine = (id, x, z, more = {}) => ({
    id,
    kind: "map",
    used: false,
    position: new Vector3(x, 1.2, z),
    signal: signal(),
    ...more,
  });
  const world = {
    definition: { mission: true },
    obstacles: [],
    doors: [],
    spawnPoints: [],
    spawn: new Vector3(0, 1.7, 0),
    time: 0,
    power: false,
    alarm: false,
    liveWing: 0,
    outageUntil: 0,
    tripAt: Infinity,
    knockAt: -Infinity,
    breached: 0,
    setPower() {
      this.power = true;
    },
    breach() {
      return this.breached++ ? null : new Vector3();
    },
    shutters: [{ obstacle: { x: 9, z: 9, w: 1, d: 1, active: false } }],
    bulkhead: { obstacle: { active: true } },
    interactions: [
      machine("A", -5, 0),
      machine("B", 5, 0),
      machine("key", 0, -8, { card: { visible: true } }),
      machine("exit", 0, 8),
      machine("aid1", 2, 2, { supply: true }),
    ],
  };
  return world;
}
/** One page of a run: `id` is whose it is, `hostId` who simulates. */
function page(id, hostId) {
  const navigation = new Navigation([], 48, 1);
  navigation.update(0, 0);
  const sent = [],
    heard = new Map();
  const net = {
    id,
    room: { run: 4, host: hostId, started: true, players: [] },
    seat: { token: "t" + id },
    on: (type, handler) => {
      heard.set(type, handler);
      return () => heard.delete(type);
    },
    relay: (to, m) => sent.push({ to, ...m }),
    out() {},
  };
  const run = {
    map: "ward",
    difficultyId: "normal",
    difficulty: { count: 1, health: 1, damage: 1 },
    state: "playing",
    time: 20,
    world: building(),
    navigation,
    largeNavigation: navigation,
    enemies: [],
    pickups: [],
    projectiles: [],
    weapons: [{ id: "vigil", ammo: 8, reserve: 20 }],
    slot: 0,
    settings: { quality: "low" },
    shotTimer: 0,
    phaseTimer: 0,
    remaining: 0,
    bodyCamera: { lightOn: true, illuminates: () => false },
    player: {
      position: new Vector3(0, 1.7, 0),
      health: 100,
      maxHealth: 100,
      points: 650,
      grenades: 1,
      shots: 0,
      perks: [],
      invulnerable: 0,
    },
  };
  const said = [];
  const commands = new Proxy(
    { obstacleDistance: (a, b, d) => d },
    {
      get: (target, key) =>
        target[key] || ((...args) => said.push([key, ...args])),
    },
  );
  const context = {
    run,
    view: { camera: new PerspectiveCamera(), scene: new Scene() },
    input: { keys: new Set(), mouse: {}, yaw: 0, pitch: 0 },
    sound: { noise() {}, tone() {}, click() {}, powerOn() {} },
    emit() {},
    commands,
  };
  const session = new Session(net, {
    hostId,
    runId: 4,
    players: [1, 2, 3].map((id) => ({ id, name: "P" + id, seat: id - 1 })),
  });
  run.session = session;
  run.mapGameplay = new WardMission(context, commands);
  session.attach(context);
  session.entered = true;
  return { session, run, net, sent, said, heard, mission: run.mapGameplay };
}
const input = (x, z, f = 0) => ({
  k: "input",
  run: 4,
  x,
  y: 1.7,
  z,
  yaw: 0,
  pitch: 0,
  w: "vigil",
  l: 0,
  hp: 100,
  mhp: 100,
  f,
  points: 650,
  grenades: 1,
});
const walk = (host, id, x, z, f) =>
  host.session.onEvent({ ...input(x, z, f), from: id });
const show = (host, guest) => {
  const s = JSON.parse(JSON.stringify(host.session.snapshot()));
  assert.ok(validSnapshot(s), "a snapshot the relay lets through");
  guest.session.applySnapshot({ ...s, from: host.session.id, run: 4 });
};

test("the picture that stops the world is never taken for an old one", () => {
  const host = page(1, 1),
    guest = page(2, 1);
  const deliver = () => {
    for (const m of host.sent.splice(0))
      if (m.t === "state")
        guest.session.applySnapshot({
          ...JSON.parse(JSON.stringify(m)),
          from: 1,
          run: 4,
        });
  };
  const { PAUSED } = PLAYER_FLAGS;
  walk(host, 3, 0, 3, PAUSED);
  host.run.state = guest.run.state = "paused";
  host.net.relay("all", host.session.snapshot());
  deliver();
  assert.equal(guest.session.frozen, false);
  // Within the same frame, the last of them opens their menu.
  walk(host, 2, 0, 4, PAUSED);
  assert.equal(host.session.frozen, true);
  deliver();
  assert.equal(guest.session.frozen, true);
  // The first who is back tells the host, who sends pictures again.
  guest.run.state = "playing";
  walk(host, 2, 0, 4);
  assert.equal(host.session.frozen, false);
  host.net.relay("all", host.session.snapshot());
  deliver();
  assert.equal(guest.session.frozen, false);
});

test("ward: a guest works a circuit, and every page sees the building change", () => {
  const host = page(1, 1),
    guest = page(2, 1);
  walk(host, 2, -5, 1);
  walk(host, 3, 0, 0);
  guest.run.player.position.set(-5, 1.7, 1);
  const [a] = guest.run.world.interactions;
  guest.mission.interact(a);
  assert.equal(a.used, false, "the host decides");
  const asked = guest.sent.find((m) => m.k === "interact");
  assert.equal(asked.id, "A");
  // Too far away: refused, but answered.
  const { applySharedInteraction } = {
    applySharedInteraction: (i, actor) =>
      host.mission.interactionCost(i, actor) === null
        ? null
        : host.mission.interact(i, actor) && { cost: 0, weapon: null },
  };
  const { session } = host;
  session.context.commands = {
    ...session.context.commands,
    applySharedInteraction,
    obstacleDistance: (a, b, d) => d,
  };
  session.hostInteract({ from: 3, id: "A", request: 1 });
  assert.equal(host.mission.circuits, 0);
  assert.equal(host.sent.at(-1).k, "purchase");
  session.hostInteract({ ...asked, from: 2 });
  assert.equal(host.mission.circuits, 1);
  show(host, guest);
  assert.equal(a.used, true);
  assert.equal(guest.mission.circuits, 1);
  assert.equal(guest.run.wave, 1);
  assert.equal(guest.run.world.shutters[0].obstacle.active, true);
});

test("ward: the badge, the alarm and the way out are the same for all", () => {
  const host = page(1, 1),
    guest = page(2, 1);
  walk(host, 2, 0, 6);
  walk(host, 3, 0, -8);
  Object.assign(host.run.world, { power: true, alarm: true });
  Object.assign(host.mission, { key: true, exitTime: 38, circuits: 2 });
  show(host, guest);
  assert.equal(guest.mission.key, true);
  assert.equal(guest.run.world.alarm, true);
  assert.equal(Math.round(guest.mission.exitTime), 38);
  assert.equal(guest.run.world.breached, 1);
  host.run.time = guest.run.time = 39;
  host.mission.unlock();
  show(host, guest);
  assert.equal(guest.run.world.alarm, false);
  // Nobody is left behind, unless they are on the ground.
  const exit = host.run.world.interactions.find((i) => i.id === "exit");
  host.run.player.position.set(0, 1.7, 7);
  const actor = { id: 2, position: { x: 0, z: 6.5 } };
  assert.equal(host.mission.interactionCost(exit, actor), null);
  assert.match(host.mission.interactionText(exit), /2\/3/);
  walk(host, 3, 0, -8, PLAYER_FLAGS.DOWN);
  assert.equal(host.mission.interactionCost(exit, actor), 0);
  walk(host, 3, 0, -8, PLAYER_FLAGS.AWAY);
  assert.equal(host.mission.interactionCost(exit, actor), 0);
});

test("ward: a teammate is held, bitten once, and freed by the knife", () => {
  const { session, run, sent, mission } = page(1, 1);
  walk({ session }, 2, 0, 0);
  const prey = session.everyone().find((p) => p.id === 2);
  const enemy = {
    id: 9,
    type: "runner",
    model: { position: new Vector3(0, 0, 0.8) },
    action: { leap: true },
  };
  run.enemies.push(enemy);
  mission.strike(enemy, 20, 0.8, prey);
  assert.deepEqual(mission.gripped(), [[9, 2]]);
  assert.equal(mission.holding(enemy), true);
  assert.equal(mission.canPounce(enemy, 3, prey), false);
  run.time += 1.6;
  mission.grip();
  mission.grip();
  const blows = () => sent.filter((m) => m.k === "damage" && m.to === 2);
  assert.deepEqual(
    blows().map((m) => m.amount),
    [17, 33],
  );
  mission.strike(enemy, 20, 0.8, prey);
  enemy.dead = true;
  run.time += 1.6;
  mission.grip();
  assert.equal(blows().length, 3, "no bite from a dead one");
  assert.deepEqual(mission.gripped(), []);
});

test("a guest carries the run on when the host is gone", () => {
  const guest = page(2, 1),
    { session, run, mission } = guest;
  const body = (id, x, health) => ({
    id,
    type: "walker",
    remote: true,
    health,
    maxHealth: 95,
    age: 4,
    tx: x,
    tz: 0,
    samples: [{}],
    model: Object.assign(new Group(), { userData: {} }),
  });
  const standing = body(40, 6, 95),
    gone = { ...body(41, 2, 50), removeAt: 12 };
  run.enemies.push(standing, gone);
  session.remoteEnemies.set(40, standing).set(41, gone);
  session.replica.highest.e = 41;
  session.pendingPurchase = { request: 1 };
  mission.circuits = 1;
  guest.heard.get("left")({ id: 1 });
  assert.equal(session.ended, false, "the run is not over");
  guest.heard.get("host")({ id: 2, run: 4 });
  assert.deepEqual([session.host, session.peer], [true, false]);
  assert.equal(session.pendingPurchase, null);
  assert.equal(standing.model.position.x, 6);
  assert.equal(standing.remote, false);
  assert.ok(gone.dead && gone.deathTime === 0);
  assert.ok(run.nextEnemyId > 41);
  assert.equal(session.remoteEnemies.size, 0);
  assert.ok(mission.nextSpawn > run.time);
  // The old host comes back as a guest.
  guest.heard.get("host")({ id: 1, run: 4 });
  assert.deepEqual([session.host, run.enemies.length], [false, 0]);
});

test("a run whose host never came in starts whole under another one", () => {
  const { session, heard, mission } = page(2, 1);
  session.entered = false;
  const { nextSpawn } = mission;
  heard.get("host")({ id: 2, run: 4 });
  assert.equal(session.host, true);
  assert.equal(mission.nextSpawn, nextSpawn, "the same respite");
  assert.ok(!mission.settled, "those who lie in wait are still to be placed");
});

test("a run that ends while a player comes in lets them go", async () => {
  const { session, net, heard } = page(2, 1);
  net.ready = () => {};
  const entering = session.ready();
  Object.assign(net.room, { started: false });
  heard.get("room")(net.room);
  await assert.rejects(entering, { message: "session-lost" });
});

test("a cut line gives the last one standing time to come back", () => {
  const { session, run, heard } = page(1, 1);
  walk({ session }, 2, 3, 3);
  walk({ session }, 3, 3, 3, PLAYER_FLAGS.DOWN);
  run.downed = true;
  heard.get("away")({ id: 2 });
  assert.equal(session.everyone().find((p) => p.id === 2).alive, false);
  assert.equal(session.allDown(), false);
  run.time += 26;
  assert.equal(session.allDown(), true);
  heard.get("back")({ id: 2 });
  assert.equal(session.allDown(), false);
});

test("an objective brings the fallen back beside the team", () => {
  const { session, sent, said, run } = page(1, 1);
  walk({ session }, 2, 3, 3, PLAYER_FLAGS.DOWN | PLAYER_FLAGS.DEAD);
  run.downed = true;
  session.returnFallen({ x: 4, z: 5 });
  assert.deepEqual(
    sent.filter((m) => m.k === "return").map(({ to, x, z }) => [to, x, z]),
    [[2, 4, 5]],
  );
  assert.deepEqual(
    said.find(([name]) => name === "respawn"),
    ["respawn", { x: 4, z: 5 }],
  );
});

test("a reloaded page finds what its player carried, in that run only", () => {
  const entries = {};
  const net = {
    seat: { token: "abc" },
    storage: {
      getItem: (key) => entries[key],
      setItem: (key, value) => (entries[key] = value),
    },
  };
  const { run } = page(1, 1);
  run.player.points = 4200;
  keepKit(net, 4, run);
  assert.equal(recallKit(net, 4).player.points, 4200);
  assert.equal(recallKit(net, 5), null);
  assert.equal(recallKit({ ...net, seat: { token: "z" } }, 4), null);
});
