import assert from "node:assert/strict";
import test from "node:test";
import {
  armed,
  aside,
  crawling,
  running,
  standing,
} from "../src/game/condition.js";
import { LYING, PULLS, SCENE, Grave, Struggle } from "../src/game/grave.js";
import { belongings, drawLast, takeBack } from "../src/game/last-stand.js";

test("what a player can do on their feet, on the ground and in a grave", () => {
  const does = (run) => [standing(run), crawling(run), armed(run)];
  assert.deepEqual(does({}), [true, false, true]);
  assert.deepEqual(does({ downed: true }), [false, true, true]);
  assert.deepEqual(does({ burial: {} }), [false, false, false]);
  assert.deepEqual(does({ downed: true, eliminated: true }), [
    false,
    false,
    false,
  ]);
});

test("the world stops for a player alone, or for a whole team", () => {
  assert.ok(running({ state: "playing" }));
  assert.ok(!running({ state: "paused" }));
  assert.ok(running({ state: "paused", session: { frozen: false } }));
  assert.ok(!running({ state: "paused", session: { frozen: true } }));
  assert.ok(!running({ state: "ended", session: { frozen: false } }));
});

test("a body left behind a menu stays a prey for a moment only", () => {
  const run = { state: "paused", pausedAt: 10, time: 11, session: {} };
  assert.ok(!aside(run), "no shelter from the blow that is coming");
  run.time = 13.5;
  assert.ok(aside(run));
  // Nobody else stands up to the horde: it comes for them.
  run.session.deserted = true;
  assert.ok(!aside(run));
  assert.ok(!aside({ state: "playing", time: 99, session: {} }));
});

const weapon = (id, ammo, reserve) => ({ id, ammo, reserve, level: 0 });

test("on the ground one magazine is left, then everything comes back", () => {
  const run = {
    weapons: [weapon("vigil", 5, 40), weapon("marauder", 9, 60)],
    slot: 1,
  };
  drawLast(run);
  assert.equal(run.weapons.length, 1);
  const [last] = run.weapons;
  assert.equal(last.id, "marauder");
  assert.equal(last.reserve, 0);
  assert.equal(last.ammo, 30, "a full one goes in");
  assert.equal(belongings(run).length, 2);
  // Struck again, the same weapon stays in hand.
  drawLast(run);
  assert.equal(run.weapons[0], last);
  last.ammo = 4;
  takeBack(run);
  assert.deepEqual(
    run.weapons.map((w) => [w.id, w.ammo, w.reserve]),
    [
      ["vigil", 5, 40],
      ["marauder", 4, 39],
    ],
  );
  assert.equal(run.slot, 1);
  assert.equal(run.carried, null);
  takeBack(run);
  assert.equal(run.weapons.length, 2);
});

test("an empty weapon is dropped for the other one, or for a pistol", () => {
  const run = {
    weapons: [weapon("vigil", 3, 0), weapon("marauder", 0, 0)],
    slot: 1,
  };
  drawLast(run);
  assert.deepEqual([run.weapons[0].id, run.weapons[0].ammo], ["vigil", 3]);
  takeBack(run);
  assert.equal(run.weapons[run.slot].id, "vigil");
  const dry = { weapons: [weapon("marauder", 0, 0)], slot: 0 };
  drawLast(dry);
  assert.equal(dry.weapons[0].id, "vigil");
  assert.ok(dry.weapons[0].ammo > 0);
  assert.equal(dry.weapons[0].reserve, 0);
  takeBack(dry);
  assert.deepEqual(dry.weapons, [weapon("marauder", 0, 0)]);
});

test("a grave knows its own places, whichever way it lies", () => {
  for (const yaw of [0, 0.7, -2.4]) {
    const pit = { x: 3, z: -5, yaw, w: 1, d: 2.1, depth: 1.95 };
    for (const look of [0, 1.6, 3.1]) {
      const grave = new Grave(pit, look),
        at = grave.at(0.2, 0.5, -0.6, {});
      const { r, y, f } = grave.within(at);
      for (const [a, b] of [
        [r, 0.2],
        [y, 0.5],
        [f, -0.6],
      ])
        assert.ok(Math.abs(a - b) < 1e-9);
      assert.ok(Math.abs(at.y - (0.5 - 1.95)) < 1e-9);
      // Whoever fell keeps looking about where they were going.
      const turn = Math.cos(grave.yaw - look);
      assert.ok(turn > -1e-6, `turned ${turn}`);
      // A beam: to the wall beside, to the bottom, and out to the sky.
      const beam = (to) => {
        const end = grave.at(...to, {}),
          way = { x: end.x - at.x, y: end.y - at.y, z: end.z - at.z },
          length = Math.hypot(way.x, way.y, way.z);
        for (const k in way) way[k] /= length;
        return grave.clearance(at, way);
      };
      assert.ok(Math.abs(beam([1.2, 0.5, -0.6]) - 0.3) < 1e-6);
      assert.ok(Math.abs(beam([0.2, -3, -0.6]) - 0.5) < 1e-6);
      assert.equal(beam([0.2, 9, -0.6]), 12);
    }
  }
});

test("the scene of a grave goes from the fall to the dark, and is held", () => {
  const { impact, right, left, feet, behind, earth, dark, end } = SCENE,
    order = [0, impact, right, left, feet, behind, earth, dark, end];
  assert.deepEqual(
    [...order].sort((a, b) => a - b),
    order,
  );
  assert.ok(PULLS.every((pull, i) => !i || pull.at > PULLS[i - 1].at));
  const body = new Struggle();
  let pulls = 0;
  for (let t = 0; t < end; t += 1 / 60) {
    if (body.update(1 / 60, t)) pulls++;
    const [r, y, f, yaw, pitch, roll] = body.now;
    // Never through a wall, never under the bottom, never upside down.
    assert.ok(Math.abs(LYING.r + r) < 0.36, `${r}`);
    assert.ok(LYING.y + y > 0.05 || t > earth, `${y}`);
    assert.ok(Math.abs(LYING.f + f) < 0.9);
    assert.ok(Math.max(...[yaw, pitch, roll].map(Math.abs)) < 0.8);
  }
  assert.equal(pulls, PULLS.length);
  // A page that hung for a second does not throw the body through the wall.
  const late = new Struggle();
  late.update(1, 3);
  assert.ok(late.now.every((v) => Math.abs(v) < 1));
});
