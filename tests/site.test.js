import { test } from "node:test";
import assert from "node:assert/strict";
import { Object3D } from "three";
import { abbeyPlan } from "../src/maps/abbey/plan.js";
import { wardPlan } from "../src/maps/ward/plan.js";
import { canStand, Navigation } from "../src/logic.js";
import {
  LYING,
  arrive,
  lie,
  riseProgress,
  settleBody,
} from "../src/game/arrival.js";
import { markVaultable, solidObstacles } from "../src/game/vaulting.js";
import { EMERGE_DEPTH } from "../src/content/horde.js";

const PLANS = { abbey: abbeyPlan, ward: wardPlan };
/** Gates of the hospital, by the moment they stand in the way. */
const WINGS = ["dormitory", "scrub", "baths", "boiler"];

/** The flow field from the start, with the doors and gates in `shut` closed. */
function walk(plan, shut = [], clearance = 0.36) {
  const { x1, z1, x2, z2 } = plan.bounds,
    reached = 2 * Math.max(-x1, x2, -z1, z2),
    // Same grid as in the game: cells centred on half metres.
    size = Math.max(64, Math.ceil((reached + 4) / 8) * 8),
    obstacles = plan.solids.map((s) => {
      const id = s.door || s.gate;
      return {
        ...s,
        active: id ? shut === "all" || shut.includes(id) : s.active !== false,
      };
    });
  const nav = new Navigation(obstacles, size, 1, clearance);
  nav.update(plan.spawn[0], plan.spawn[1]);
  const reach = (x, z, radius = 1.3) =>
    nav
      .nearby(x, z, radius)
      .some((i) => !nav.blocked[i] && nav.distance[i] >= 0);
  const front = (id) => {
    const m = plan.machines.find((m) => m.id === id || m.kind === id);
    assert(m, "No machine " + id);
    return reach(m.x + Math.sin(m.yaw) * 1.4, m.z + Math.cos(m.yaw) * 1.4);
  };
  return { nav, obstacles, reach, front };
}

for (const [id, make] of Object.entries(PLANS)) {
  test(`${id}: two builds of the plan are identical`, () => {
    // Both ends of a co-op session build the place on their own.
    const flat = (plan) =>
      JSON.stringify([plan.solids, plan.props, plan.anchors, plan.marks]);
    assert.equal(flat(make()), flat(make()));
  });
  test(`${id}: every machine and every ambush point is on foot`, () => {
    const plan = make(),
      { reach, front, obstacles } = walk(plan);
    for (const m of plan.machines)
      assert(front(m.id ?? m.kind), `${m.id ?? m.kind} out of reach`);
    for (const { x, z } of plan.anchors) {
      assert(reach(x, z, 2.5), `Ambush point ${x}, ${z} is walled in`);
      // Under a slab or in a grave the abbey looks for the nearest free cell;
      // the hospital places its bodies on the very spot.
      if (id === "ward")
        assert(
          canStand(x, z, obstacles, 0.4),
          `Ambush point ${x}, ${z} is inside something`,
        );
    }
  });
}

for (const [id, make] of Object.entries(PLANS))
  test(`${id}: whoever climbs over something can always walk on`, () => {
    const plan = make(),
      { nav, obstacles } = walk(plan);
    markVaultable(obstacles);
    const walls = solidObstacles(obstacles),
      radius = 0.36;
    for (const o of obstacles) {
      if (!o.vaultable || !o.active) continue;
      // Every place where a body may touch down around the obstacle.
      const w = o.w / 2 + radius + 0.01,
        d = o.d / 2 + radius + 0.01;
      for (let a = 0; a < 16; a++) {
        const t = ((a + 0.5) / 16) * Math.PI * 2,
          k = Math.min(w / Math.abs(Math.cos(t)), d / Math.abs(Math.sin(t))),
          x = o.x + Math.cos(t) * k,
          z = o.z + Math.sin(t) * k;
        if (!canStand(x, z, obstacles, radius - 0.01)) continue;
        const here = { x, z };
        if (
          nav
            .nearby(x, z, 2)
            .some((i) => nav.distance[i] >= 0 && nav.clear(here, nav.point(i)))
        )
          continue;
        assert(
          nav.exit(x, z, walls, radius * 0.85),
          `Shut in at ${x.toFixed(2)}, ${z.toFixed(2)} behind ${o.prop}`,
        );
      }
    }
  });

test("abbey: the giants reach every room and every machine", () => {
  const { front } = walk(abbeyPlan(), [], 0.6);
  for (const kind of ["power", "upgrade", "health", "speed", "rate", "focus"])
    assert(front(kind), kind + " out of reach");
});

test("abbey: whatever the doors, a giant follows a man into every room", () => {
  // The order of the purchases is free: each door alone, and all but one.
  const plan = abbeyPlan(),
    ids = plan.doors.map((d) => d.id).filter((id) => id !== "portal"),
    shut = [ids, [], ...ids.map((id) => [id])];
  for (const id of ids) shut.push(ids.filter((other) => other !== id));
  for (const closed of shut) {
    const man = walk(plan, closed).nav,
      giant = walk(plan, closed, 0.6).nav,
      rooms = {};
    for (let i = 0; i < man.distance.length; i++) {
      if (man.distance[i] < 0) continue;
      const { x, z } = man.point(i),
        room = (rooms[plan.roomAt(x, z)?.id || "outside"] ||= [0, 0]);
      room[0]++;
      if (giant.nearby(x, z, 1.5).some((k) => giant.distance[k] >= 0))
        room[1]++;
    }
    for (const [id, [cells, open]] of Object.entries(rooms))
      assert(
        open > cells * 0.7,
        `${id}: ${open} of ${cells} m², with ${closed.join(", ") || "nothing"} shut`,
      );
  }
});

test("abbey: the churchyard offers a weapon, ammunition, serum and nothing more", () => {
  const plan = abbeyPlan(),
    { front } = walk(plan, "all");
  for (const kind of ["box", "ammo", "extract", "serum"])
    assert(front(kind), kind);
  for (const kind of ["power", "upgrade", "health", "speed", "rate", "focus"])
    assert(!front(kind), kind + " before the portal");
  assert.equal(plan.doors[0].id, "portal");
  for (const door of plan.doors) assert(door.within?.length > 10, door.id);
});

test("ward: each step of the mission opens the way to the next", () => {
  const plan = wardPlan(),
    start = walk(plan, ["bulkhead", "barricade"]),
    lockdown = walk(plan, [...WINGS, "bulkhead", "barricade"]),
    power = walk(plan, ["barricade"]),
    alarm = walk(plan);
  assert(start.front("A") && start.front("B"));
  assert(!start.front("key"), "The badge waits behind the cold room door");
  assert(lockdown.front("A") && lockdown.front("B"), "No way round the gates");
  assert(!lockdown.front("key"));
  assert(power.front("key"));
  assert(alarm.front("exit"));
});

function body(id = 1, type = "walker") {
  const model = new Object3D();
  model.userData.horde = {};
  return { id, type, model, age: 0, health: 90, maxHealth: 90 };
}

test("The dead dig themselves out of the earth and rise from the paving", () => {
  const world = { site: { soil: (x) => x > 0 } },
    buried = body(4),
    lying = body(5),
    twin = body(5);
  buried.model.position.x = 6;
  arrive(buried, world);
  assert.equal(buried.model.position.y, -EMERGE_DEPTH);
  assert(!buried.prone);
  for (const e of [lying, twin]) {
    e.model.position.x = -6;
    arrive(e, world);
  }
  assert(lying.prone && lying.model.position.y === 0);
  // Both ends of a co-op session show the same pose at the same time.
  assert.equal(lying.getup, twin.getup);
  assert.equal(lying.riseAt, twin.riseAt);
});

test("A body never lies through a wall when the floor has room for it", () => {
  const wall = { x: 0.75, z: 0, w: 0.3, d: 12, active: true };
  for (let id = 0; id < 40; id++) {
    const e = body(id);
    lie(e, Infinity);
    settleBody(e, [wall], () => id / 40);
    const { y } = e.model.rotation;
    for (const [x, z] of LYING[e.getup]) {
      const at = x * Math.cos(y) + z * Math.sin(y);
      assert(at < 0.6 + 1e-6, `${e.getup} at ${at} m, wall at 0.6 m`);
    }
  }
});

test("A lying body waits for its moment, a wounded one does not", () => {
  const e = body();
  lie(e, Infinity);
  e.age = 100;
  assert.equal(riseProgress(e), 0);
  assert(e.prone);
  e.health = 40;
  assert.equal(riseProgress(e), 0);
  e.age += 1.25;
  assert.equal(riseProgress(e), 0.5);
  e.age += 1.25;
  assert.equal(riseProgress(e), 1);
  assert(!e.prone);
});
test("Every piece of decor a map asks for exists in its kits", () => {
  for (const [name, build] of Object.entries(PLANS))
    assert.deepEqual([...build().missing], [], name);
});
