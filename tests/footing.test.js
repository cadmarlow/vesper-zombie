import assert from "node:assert/strict";
import test from "node:test";
import * as T from "three";
import { GRAVE } from "../src/content/graves.js";
import { Footwork } from "../src/game/footwork.js";
import {
  EYES,
  RADIUS,
  STRIDE,
  TUCK,
  WALL,
  besidePit,
  gapAhead,
  moveFeet,
  sunken,
  vaultAhead,
  vaultPose,
} from "../src/game/footing.js";
import { FLAT, Ground, footholdAt } from "../src/ground.js";
import { sortGround } from "../src/ground-squares.js";
import { canStand, rng } from "../src/logic.js";
import { abbeyPlan } from "../src/maps/abbey/plan.js";
import { wardPlan } from "../src/maps/ward/plan.js";

const DT = 1 / 60;
const UP = new T.Vector3(0, 1, 0);
const box = (x, z, w, d, h) => ({ x, z, w, d, h, active: true });
const [w, d, depth] = GRAVE;
const pit = { x: 0, z: 0, yaw: 0, w, d, depth };
/** A player on a ground, whose legs are driven by hand. */
function walker(obstacles = [], ground = FLAT, at = [0, 0]) {
  const taken = [],
    run = {
      player: { position: new T.Vector3(at[0], EYES, at[1]) },
      world: { obstacles, ground, bursts: [] },
    };
  const legs = new Footwork({ run, sound: {} }, { bury: (p) => taken.push(p) });
  legs.stand(...at);
  const p = run.player;
  /** Walks for a while at (vx, vz); returns everything the feet did. */
  const go = (seconds, vx, vz, how) => {
    const did = new Set();
    for (let t = 0; t < seconds && !taken.length; t += DT)
      did.add(legs.update(DT, vx, vz, how));
    return did;
  };
  return { legs, p, go, taken };
}

test("a knee lifts over a step, a gravestone stops, a jump clears it", () => {
  const step = box(2, 0, 0.6, 3, STRIDE - 0.02),
    stone = box(5, 0, 0.3, 3, 1.1),
    { legs, p, go } = walker([step, stone]);
  go(0.5, 3.65, 0);
  assert.ok(p.position.y > EYES + 0.3, "up on the step");
  go(2, 3.65, 0);
  assert.ok(p.position.x < 4.5 && p.position.x > 4.3, "against the stone");
  assert.equal(p.position.y, EYES);
  assert.ok(legs.jump({ x: 1, z: 0 }, 3.65));
  assert.ok(p.vault && !p.vault.to.onto);
  const did = go(1.4, 3.65, 0);
  assert.ok(did.has("vault"));
  assert.ok(p.position.x > 5.6, "on the other side");
  assert.equal(p.position.y, EYES);
});

test("a jump that comes too soon still ends on the other side", () => {
  for (const speed of [2.6, 3.65, 5.6])
    for (const h of [0.6, 0.9, 1.1, 1.3])
      for (let away = 0.6; away < 2.6; away += 0.1) {
        const { legs, p, go } = walker([box(away + 0.15, 0, 0.3, 3, h)]);
        assert.ok(legs.jump({ x: 1, z: 0 }, speed));
        go(1.6, speed, 0);
        const what = `${h} m, from ${away.toFixed(1)} m, ${speed} m/s`;
        assert.ok(p.position.x > away + 0.3, what);
        assert.ok(p.grounded, what);
        assert.equal(p.position.y, EYES, what);
      }
  // From much too far away one comes down in front of it, on both feet.
  const { legs, p, go } = walker([box(4, 0, 0.3, 3, 0.9)]);
  legs.jump({ x: 1, z: 0 }, 2.6);
  assert.ok(!go(1.6, 2.6, 0).has("vault"));
  assert.ok(p.grounded && p.position.x < 4 - RADIUS);
});

/** What a hand feels from above, over boxes with flat tops. */
const strikes = (boxes) => ({
  around: (place) => ({
    cast(from, _, reach) {
      const { x, y, z } = from;
      assert.ok(place.containsPoint(from), "it looks where it said");
      const tops = boxes
        .filter(
          (o) => Math.abs(x - o.x) < o.w / 2 && Math.abs(z - o.z) < o.d / 2,
        )
        .map((o) => o.h)
        .filter((h) => h <= y && y - h <= reach);
      if (!tops.length) return null;
      const top = Math.max(...tops),
        point = new T.Vector3(x, top, z);
      return { t: y - top, point, normal: UP, matter: "stone", name: "slab" };
    },
  }),
});
/** Goes over one box, `away` metres from its near side, with a free hand. */
function lean(w, h, away, busy = {}) {
  const stone = box(away + w / 2, 0, w, 3, h),
    { legs, p, go } = walker([stone]),
    pressed = [];
  legs.run.world.site = { strikes: strikes([stone]) };
  legs.press = (palm) => pressed.push([palm, p.vault.time]);
  Object.assign(legs.run, busy);
  assert.ok(legs.jump({ x: 1, z: 0 }, 0));
  return { vault: p.vault, p, go, pressed };
}

test("whoever is struck down in a jump takes hold of nothing", () => {
  const { legs, p, go } = walker([box(1.55, 0, 0.3, 3, 1.1)]);
  assert.ok(legs.jump({ x: 1, z: 0 }, 3.65));
  assert.ok(!go(0.1, 3.65, 0).has("vault"), "not there yet");
  legs.settle();
  assert.ok(!go(1, 1, 0, { crawling: true }).has("vault"));
  assert.ok(p.grounded && p.position.x < 1.4, "in front of the stone");
});

test("a free hand comes down where the eyes can see it", () => {
  for (const w of [0.2, 0.5, 1, 1.8])
    for (const h of [0.65, 0.9, 1.3])
      for (const away of [0.4, 0.6, 0.85]) {
        const { vault, go, pressed } = lean(w, h, away),
          { palm, duration } = vault,
          what = `${w} m deep, ${h} m high, from ${away} m`;
        assert.ok(palm, what);
        assert.equal(palm.point.y, h);
        assert.ok(palm.point.x > away && palm.point.x < away + w, what);
        // Not hidden by the body yet: no more than some 60 degrees down.
        assert.ok(palm.below < 1.9 * palm.ahead, what);
        assert.ok(palm.time > 0.1 && palm.time < duration * 0.36, what);
        go(1.4, 0, 0);
        assert.equal(pressed.length, 1, "it lands once");
        assert.equal(pressed[0][0], palm);
        assert.ok(Math.abs(pressed[0][1] - palm.time) <= DT, "and on time");
      }
  // At arm's length on what is deep, over the edge of what is thin.
  assert.ok(Math.abs(lean(1.8, 1, 0.4).vault.palm.point.x - 0.8) < 0.1);
  assert.equal(lean(1.8, 1, 0.4).vault.palm.edge, false);
  assert.equal(lean(0.12, 1, 0.4).vault.palm.edge, true);
});

test("a busy hand, or a low bench: one goes over without leaning", () => {
  for (const busy of [
    { reloadTime: 1 },
    { meleeTimer: 0.3 },
    { throwTimer: 0.3 },
    { tonic: {} },
  ]) {
    const { vault, go, p } = lean(0.4, 1, 0.5, busy);
    assert.ok(vault && !vault.palm);
    go(1.4, 0, 0);
    assert.ok(p.position.x > 1.2);
  }
  assert.equal(lean(0.4, 0.55, 0.5).vault.palm, null);
});

test("from right against it a body goes up before it goes on", () => {
  const near = lean(0.3, 1.1, 0.4).vault,
    far = lean(0.3, 1.1, 0.9).vault;
  assert.equal(near.close, 1);
  assert.equal(far.close, 0);
  const along = (vault, t) =>
    (vaultPose(vault, t).x - vault.from.x) / (vault.to.x - vault.from.x);
  assert.ok(along(near, 0.15) < along(far, 0.15) * 0.75);
  for (const vault of [near, far]) {
    let last = 0;
    for (let t = 0; t <= 1; t += 0.02) {
      assert.ok(along(vault, t) >= last, "never backwards");
      last = along(vault, t);
    }
    const end = vaultPose(vault, 1);
    assert.ok(Math.abs(end.x - vault.to.x) < 1e-9 && end.feet === vault.to.y);
    assert.ok(end.fold < 0.2, "and stands up again");
  }
});

test("a jump takes hold only of what a jump goes over", () => {
  // Higher than the hands reach from the ground: still a wall.
  const wall = walker([box(2, 0, 0.3, 3, 1.42)]);
  wall.legs.jump({ x: 1, z: 0 }, 3.65);
  assert.ok(!wall.go(1.5, 3.65, 0).has("vault"));
  assert.ok(wall.p.position.x < 1.6);
  // Straight up, or away from it: nothing happens.
  for (const vx of [0, -3]) {
    const { legs, go } = walker([box(1, 0, 0.3, 3, 1.1)]);
    legs.jump({ x: 0, z: 1 }, 0);
    assert.ok(!go(1.2, vx, 0).has("vault"));
  }
  // Somebody who falls off something did not jump.
  const ledge = walker([box(0, 0, 2, 3, 1), box(2.6, 0, 0.3, 3, 1.1)]);
  ledge.p.position.y = EYES + 1;
  const did = ledge.go(1.2, 3.65, 0);
  assert.ok(did.has("air") && !did.has("vault"));
});

test("what is deep is climbed onto, what is tall stays a wall", () => {
  const tomb = box(2, 0, 2.6, 3, 1),
    { legs, p, go } = walker([tomb, box(8, 0, 0.3, 9, WALL + 0.1)]);
  go(0.3, 3.65, 0);
  assert.ok(legs.jump({ x: 1, z: 0 }, 3.65));
  assert.ok(p.vault.to.onto);
  go(1.2, 0, 0);
  assert.ok(Math.abs(p.position.y - EYES - 1) < 1e-6, "standing on the slab");
  assert.ok(Math.abs(p.position.x - 2) < 1.3);
  go(3, 3.65, 0);
  assert.equal(p.position.y, EYES, "down again");
  // A plain jump, that comes down on this side.
  legs.jump({ x: 1, z: 0 }, 3.65);
  assert.ok(!p.vault);
  go(2, 3.65, 0);
  assert.ok(p.position.x < 7.5);
});

test("a body goes around what only catches its shoulder", () => {
  const post = box(1.5, 0, 0.2, 0.5, 1.2);
  // Dead ahead of a wide thing nothing moves; at its end one slides past.
  for (const [z, passes] of [
    [0, false],
    [0.3, true],
    [-0.55, true],
  ]) {
    const at = new T.Vector3(0.9, EYES, z);
    for (let t = 0; t < 1; t += DT)
      moveFeet(at, 3.65 * DT, 0, [box(1.5, 0, 0.2, 1.3, 1.2)], 0, STRIDE);
    assert.equal(at.x > 2, passes && Math.abs(z) > 0.5);
    const near = new T.Vector3(0.9, EYES, z);
    for (let t = 0; t < 1; t += DT)
      moveFeet(near, 3.65 * DT, 0, [post], 0, STRIDE);
    assert.equal(near.x > 2, passes, `past the post from ${z}`);
  }
  // Not into the wall beside it.
  const corner = new T.Vector3(0.9, EYES, 0.3),
    wall = box(1.5, 0.95, 3, 0.4, 3);
  for (let t = 0; t < 1; t += DT)
    moveFeet(corner, 3.65 * DT, 0, [post, wall], 0, STRIDE);
  assert.ok(canStand(corner.x, corner.z, [post, wall], 0.37));
});

test("the edge of a grave gives a walker time, and nobody who runs", () => {
  const ground = new Ground({ pits: [pit] });
  const slow = walker([], ground, [-2, 0]);
  const did = slow.go(0.75, 3.65, 0);
  assert.ok(did.has("brink"), "totters");
  assert.equal(slow.taken.length, 0);
  // Stepping back is enough.
  slow.go(0.5, -3.65, 0);
  assert.ok(slow.p.position.x < -1);
  assert.equal(slow.p.position.y, EYES);
  slow.go(3, 2, 0);
  assert.equal(slow.taken.length, 1, "or goes in");
  assert.ok(slow.p.position.y < EYES);
  // Along the hole, a runner does not stop.
  const runner = walker([], ground, [0, -3]);
  runner.go(1.2, 0, 7.15, { sprinting: true });
  assert.equal(runner.taken.length, 1);
});

test("a grave is jumped along both its sides, from a walk or a run", () => {
  const ground = new Ground({ pits: [pit] });
  for (const [x, z, dx, dz] of [
    [-1.2, 0, 1, 0],
    [1.1, 0.4, -1, 0],
    [0, -1.8, 0, 1],
    [0.2, 1.7, 0, -1],
  ])
    for (const speed of [3.65, 7.15]) {
      const { legs, p, go, taken } = walker([], ground, [x, z]);
      const heading = { x: dx, z: dz };
      assert.equal(legs.ahead(heading, speed), "gap");
      assert.ok(legs.jump(heading, speed));
      go(0.9, 0, 0);
      assert.equal(taken.length, 0, `from ${x}, ${z} at ${speed}`);
      assert.ok(p.grounded && p.position.y === EYES);
      assert.ok(p.position.x * dx + p.position.z * dz > 0.5, "across");
    }
  assert.equal(gapAhead({ x: -4, z: 0 }, { x: 1, z: 0 }, ground), null);
});

test("nobody crawls, or is pushed, into a grave", () => {
  const ground = new Ground({ pits: [pit] }),
    { legs, p, go, taken } = walker([], ground, [-2, 0]);
  go(4, 1.9, 0.1, { crawling: true });
  assert.equal(taken.length, 0);
  assert.equal(p.position.y, EYES);
  assert.ok(!ground.pitAt(p.position.x, p.position.z));
  for (let i = 0; i < 200; i++) legs.shove(0.01, 0);
  assert.ok(!ground.pitAt(p.position.x, p.position.z));
});

test("the ground gives the body back beside the grave, clear of the others", () => {
  const ground = new Ground({ pits: [pit] }),
    from = { x: -0.8, z: 0 },
    beside = (...rest) => besidePit(ground.pits[0], from, ground, ...rest);
  const place = beside([]);
  assert.ok(place.x < -1.5 && Math.abs(place.z) < 0.1, "on the side they left");
  // Their legs, a metre and a third behind the eyes, stay on the ground.
  const feet = [
    place.x + Math.sin(place.yaw) * 1.3,
    place.z + Math.cos(place.yaw) * 1.3,
  ];
  assert.equal(ground.pitAt(...feet), null);
  assert.ok(Math.hypot(...feet) < Math.hypot(place.x, place.z), "looks away");
  const other = beside([], [place]);
  assert.ok(Math.hypot(other.x - place.x, other.z - place.z) >= 1.1);
  // Walls all around, but on one side.
  const walls = [
    box(-1.6, 0, 1.6, 9, 3),
    box(0, -2.6, 9, 2, 3),
    box(0, 2.6, 9, 2, 3),
  ];
  assert.ok(beside(walls).x > 1);
  assert.equal(beside([box(0, 0, 30, 30, 3)]), null);
  assert.ok(sunken(EYES - depth + 0.3) && !sunken(EYES));
});

test("a free hand finds its hold on what the body goes over", () => {
  // A slab with a cross on its left half, seen by its top.
  const stone = box(2, 0, 0.8, 2, 0.8);
  let cross = 0.8;
  const cast = (from, way, reach) => {
    const on = Math.abs(from.x - 2) < 0.4 && Math.abs(from.z) < 1,
      top = !on ? 0 : from.z < -0.15 ? cross : 0.8;
    if (from.y - top > reach) return null;
    return {
      t: from.y - top,
      point: new T.Vector3(from.x, top, from.z),
      normal: new T.Vector3(0, 1, 0),
    };
  };
  const strikes = { around: () => ({ cast }) };
  const over = (run = {}) => {
    const { legs, p } = walker([stone]);
    Object.assign(legs.run, run);
    legs.run.world.site = { strikes };
    p.position.x = 1;
    assert.ok(legs.jump({ x: 1, z: 0 }, 3.65));
    return p.vault;
  };
  const { palm, side, duration } = over();
  assert.equal(side, 1, "the body tips over the hand");
  assert.ok(palm.point.x > 1.65 && palm.point.x < 2.35, "well on the slab");
  assert.ok(palm.point.z < -0.1, "the left hand, on the left");
  assert.ok(palm.heading.x > 0.9 && palm.heading.z < 0, "fingers outwards");
  assert.ok(palm.time > 0.08 && palm.time < duration * 0.3, "before the hips");
  cross = 1.05;
  assert.ok(over().palm.point.z > -0.15, "beside the cross, not on it");
  for (const busy of ["reloadTime", "meleeTimer", "throwTimer"])
    assert.equal(over({ [busy]: 0.5 }).palm, null, busy);
  assert.equal(over({ tonic: {} }).palm, null);
});

test("a vault rises before it falls, and lands where it said", () => {
  const stone = box(1, 0, 0.4, 2, 0.9),
    to = vaultAhead({ x: 0.3, z: 0 }, { x: 1, z: 0 }, 0, [stone]);
  const from = { x: 0.3, z: 0, feet: 0 };
  let top = 0;
  for (let t = 0; t <= 1; t += 0.02) {
    const at = vaultPose({ from, to }, t);
    top = Math.max(top, at.feet);
    if (Math.abs(at.x - 1) < 0.2) assert.ok(at.feet > 0.86, "over the stone");
  }
  assert.ok(top < 1.05);
  const end = vaultPose({ from, to }, 1);
  assert.ok(Math.abs(end.x - to.x) < 1e-9 && Math.abs(end.feet - to.y) < 1e-9);
  assert.equal(
    vaultAhead({ x: 0.3, z: 0 }, { x: 1, z: 0 }, 0, [box(1, 0, 0.4, 2, 2)]),
    null,
  );
});

// The complaint that started it all: a player held by things at their feet.
for (const [name, make] of [
  ["abbey", abbeyPlan],
  ["ward", wardPlan],
])
  test(`${name}: nobody is ever caught between two things`, () => {
    const plan = make(),
      random = rng(11);
    for (const solid of plan.solids) solid.active ??= true;
    for (const door of plan.doors)
      for (const solid of [door.solid, ...(door.solids || [])])
        if (solid) solid.active = false;
    sortGround(plan.solids);
    const { legs, p, taken } = walker(plan.solids, new Ground(plan), [
      plan.spawn[0],
      plan.spawn[1],
    ]);
    let yaw = 0,
      speed = 3.65,
      next = 0,
      mark = { x: 0, z: 0, t: 0 },
      raised = 0;
    const seen = new Set();
    for (let t = 0; t < 420; t += DT) {
      if (t >= next) {
        yaw = random() * Math.PI * 2;
        speed = random() < 0.4 ? 7.15 : 3.65;
        next = t + 0.4 + random() * 2.2;
      }
      const way = { x: Math.sin(yaw), z: Math.cos(yaw) };
      if (random() < 0.02) legs.jump(way, speed);
      legs.update(DT, way.x * speed, way.z * speed, { sprinting: speed > 5 });
      if (taken.length) {
        taken.length = 0;
        legs.stand(plan.spawn[0], plan.spawn[1]);
      }
      const { x, y, z } = p.position;
      assert.ok(Number.isFinite(x + y + z));
      assert.ok(plan.roomAt(x, z), `outside at ${x}, ${z}`);
      raised = Math.max(raised, y - EYES);
      seen.add(`${Math.round(x)},${Math.round(z)}`);
      if (Math.hypot(x - mark.x, z - mark.z) > 0.5) mark = { x, z, t };
      else assert.ok(t - mark.t < 20, `held at ${x}, ${y}, ${z}`);
    }
    assert.ok(seen.size > 300, `${seen.size} squares`);
    assert.ok(raised > 0.9 && raised < 2.5, `up to ${raised} m`);
  });

test("feet stand on the highest thing within their reach", () => {
  const low = box(0, 0, 2, 2, 0.4),
    high = box(0, 0, 0.6, 0.6, 1.2);
  assert.equal(footholdAt(FLAT, [low, high], 0, 0, STRIDE).height, 0.4);
  assert.equal(footholdAt(FLAT, [low, high], 0, 0, 1.3).top, high);
  assert.equal(footholdAt(FLAT, [low, high], 3, 0, 9).height, 0);
  assert.ok(TUCK < STRIDE);
});
