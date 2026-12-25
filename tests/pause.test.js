import assert from "node:assert/strict";
import test from "node:test";
import { PLAYER_FLAGS } from "../server/protocol.js";
import { Session } from "../src/multiplayer.js";

const { PAUSED, AWAY, DOWN, DEAD } = PLAYER_FLAGS;

/** The session of player 1 among three, without a picture nor a network. */
function table(hostId = 1) {
  const sent = [],
    said = [];
  const net = {
    id: 1,
    room: { run: 4 },
    relay: (to, m) => sent.push({ to, ...m }),
  };
  const session = new Session(net, {
    hostId,
    runId: 4,
    players: [1, 2, 3].map((id) => ({ id, name: "P" + id })),
  });
  const run = {
    state: "playing",
    time: 100,
    world: {},
    downed: false,
    player: { health: 100 },
    session,
  };
  session.context = {
    run,
    emit: (type, data) => said.push([type, data?.title]),
    commands: { wake: () => said.push(["wake"]), tellPause: () => {} },
  };
  session.entered = true;
  session.snapshot = () => ({ t: "state", paused: session.frozen });
  session.myState = () => ({ f: run.state === "paused" ? PAUSED : 0 });
  const [two, three] = [2, 3].map((id) => session.ensurePlayer(id));
  /** The menu of player 1. */
  const menu = (open) => {
    run.state = open ? "paused" : "playing";
    run.pausedAt = open ? run.time : undefined;
    session.tellPause();
  };
  /** Another player presses a key. */
  const flag = (p, flags) => {
    const before = p.flags;
    p.flags = flags;
    session.notice(p, before);
    session.judge();
  };
  return { session, run, sent, said, two, three, menu, flag };
}

test("the world only stops when everybody has opened their menu", () => {
  const { session, sent, said, two, three, menu, flag } = table();
  menu(true);
  assert.equal(session.frozen, false, "one player does not stop the others");
  assert.deepEqual(
    session.playing().map((p) => p.name),
    ["P2", "P3"],
  );
  flag(two, PAUSED);
  assert.equal(session.frozen, false);
  flag(three, PAUSED);
  assert.equal(session.frozen, true);
  assert.deepEqual(sent.at(-1), { to: "all", t: "state", paused: true });
  assert.deepEqual(said.at(-1), ["wake"]);
  // The first who comes back starts it again for everybody.
  flag(three, 0);
  assert.equal(session.frozen, false);
  assert.deepEqual(said.at(-1), ["wake"]);
});

test("players on the ground can still play, those cut off cannot", () => {
  const { session, two, three, menu, flag } = table();
  menu(true);
  flag(two, DOWN);
  flag(three, PAUSED);
  assert.equal(session.frozen, false, "P2 still crawls and fires");
  assert.deepEqual(session.playing(), [{ name: "P2", down: true }]);
  // Their connection drops: nobody is left to wait for.
  two.away = true;
  session.judge();
  assert.equal(session.frozen, true);
});

test("a teammate who pauses is announced, and only once", () => {
  const { said, two, flag } = table();
  flag(two, PAUSED);
  flag(two, PAUSED | DOWN);
  assert.deepEqual(
    said.filter(([type]) => type === "toast"),
    [["toast", "P2 est en pause"]],
  );
});

test("a guest tells the host, who alone decides", () => {
  const { session, sent, menu, two, three, flag } = table(2);
  menu(true);
  assert.deepEqual(sent.at(-1), {
    to: "host",
    t: "ev",
    k: "input",
    f: PAUSED,
  });
  flag(two, PAUSED);
  flag(three, PAUSED);
  assert.equal(session.frozen, false, "until a snapshot says so");
});

test("a team is lost when nobody can stand up any more", () => {
  const { session, run, two, three } = table();
  assert.equal(session.allDown(), false);
  two.flags = DOWN;
  three.flags = DOWN | DEAD;
  assert.equal(session.allDown(), false, "one still stands");
  run.downed = true;
  assert.equal(session.allDown(), true);
  // Whoever is behind their menu still stands, and is waited for.
  two.flags = PAUSED;
  assert.equal(session.allDown(), false);
  run.time += 60;
  assert.equal(session.allDown(), false);
  run.time += 40;
  assert.equal(session.allDown(), true, "not for ever");
});

test("the horde comes back for bodies that nobody plays any more", () => {
  const { session, run, two, three } = table();
  two.flags = three.flags = DOWN;
  run.state = "paused";
  session.watch();
  assert.equal(session.deserted, false);
  run.time += 26;
  session.watch();
  assert.equal(session.deserted, true);
  // Back at the controls, the count starts again.
  run.state = "playing";
  session.watch();
  assert.equal(session.unmanned, 0);
  assert.equal(session.deserted, false);
  // All the others standing are cut off: they get less time than a menu.
  run.downed = true;
  two.flags = AWAY;
  three.away = true;
  assert.equal(session.allDown(), false);
  run.time += 26;
  assert.equal(session.allDown(), true);
});
