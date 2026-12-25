import test from "node:test";
import assert from "node:assert/strict";
import { Color, Group, SRGBColorSpace, Vector3 } from "three";
import { DROPS, LIFE } from "../src/content/drops.js";
import { MACHINES } from "../src/content/machines.js";
import { RELIQUARY, reliquaryCycle } from "../src/content/reliquary.js";
import machines from "../src/content/decor/machines.js";
import relief from "../src/content/decor/relief.js";
import { Ground } from "../src/ground.js";
import { Lamp, LightPool } from "../src/light-pool.js";
import { canStand } from "../src/logic.js";
import { abbeyPlan } from "../src/maps/abbey/plan.js";
import { createMachine, dressed, updateMachine } from "../src/maps/machines.js";
import {
  HANG,
  animatePickup,
  createPickup,
  restingPlace,
} from "../src/maps/drops.js";

const kit = { ...relief, ...machines };
/** Half of the ground a machine takes, and how low and high it may be. */
const ROOM = { x: 0.8, z: 0.75, low: 1.2, high: 2.73 },
  ROOMS = {
    // It stands under a vault, the others under a gallery.
    upgrade: { ...ROOM, high: 3.3 },
    // Earth lies around it, no higher than a foot.
    box: { x: 1.85, z: 1.15, low: 1, high: 1.2 },
  };
/** Parts of the chest that are gone once it is open. */
const SHUT = ["roof", "sealLeft", "sealRight", "fingers"];

test("every placed machine is made of props its kit ships, within its footprint", () => {
  const plan = abbeyPlan(),
    { machines, props, parts } = plan,
    placed = machines.filter(({ kind }) => MACHINES[kind]);
  for (const kind of Object.keys(MACHINES))
    assert.ok(placed.some((m) => m.kind === kind));
  // Where a machine finds its own copy again, once the level is built.
  const ids = props.flatMap(({ id }) => (id ? [id] : []));
  assert.equal(new Set(ids).size, ids.length);
  for (const machine of placed) {
    const { kind, x, z } = machine,
      room = ROOMS[kind] ?? ROOM,
      look = dressed(plan, machine),
      here = props.filter((p) => p.x === x && p.z === z);
    assert.ok(here.some((p) => p.name === look.body && p.id));
    assert.ok(!look.tenant || here.some((p) => p.name === look.tenant));
    const moving = Object.values(look.parts).map(([name]) => name),
      fixed = [look.body, look.tenant].filter(Boolean),
      names = [...fixed, ...moving];
    for (const name of names) assert.ok(kit[name], `${kind}: ${name}`);
    for (const name of moving) assert.ok(parts.includes(name), name);
    for (const name of fixed)
      for (const [axis, half] of [
        [0, room.x],
        [2, room.z],
      ])
        assert.ok(
          kit[name].min[axis] >= -half && kit[name].max[axis] <= half,
          `${name} leaves its obstacle`,
        );
    const tall = kit[look.body].max[1];
    assert.ok(tall > room.low && tall <= room.high, `${kind}: ${tall}`);
    // Nine candles burn on the chest, in one draw.
    const together = Object.entries(look.parts).flatMap(([part, [name]]) =>
        kind === "box" && SHUT.includes(part)
          ? []
          : Array(part === "flames" ? 9 : 1).fill(name),
      ),
      triangles = [...fixed, ...together].reduce(
        (n, name) => n + kit[name].triangles,
        0,
      );
    assert.ok(triangles < 13000, `${kind}: ${triangles}`);
  }
});

test("a flash finds a light waiting for it, but only near the player", () => {
  const pool = new LightPool(new Group(), 1),
    candle = pool.add(new Lamp(0, 1, -3, { intensity: 3 })),
    arc = pool.add(new Lamp(0, 1, -2, { intensity: 0, standby: 5 })),
    eye = new Vector3(0, 1.6, 0);
  const settle = () => {
    for (let t = 0; t < 2; t += 1 / 60) pool.update(eye, 1 / 60);
    return pool.slots[0].lamp;
  };
  assert.equal(settle(), arc);
  arc.intensity = 9;
  pool.update(eye, 1 / 60);
  assert.equal(pool.slots[0].light.intensity, 9);
  arc.intensity = 0;
  eye.z = 14;
  candle.position.z = 12;
  assert.equal(settle(), candle);
});

test("two machines of a kind never tell the same story", () => {
  const plan = abbeyPlan(),
    cabinets = plan.machines.filter(({ kind }) => kind === "ammo");
  assert.equal(cabinets.length, 2);
  const [first, second] = cabinets.map((m) => dressed(plan, m));
  assert.equal(first.body, second.body);
  assert.notEqual(first.tenant, second.tenant);
});

test("the Reliquary moves as smoothly for a guest, told of it now and then", () => {
  // Frames between two pieces of news: the host himself, a guest, a bad line.
  for (const every of [1, 3, 7]) {
    const decor = { part: () => new Group(), glow() {}, light() {} },
      world = { site: { decor, found: new Map() }, noises: [], bursts: [] },
      root = new Group(),
      use = {
        kind: "box",
        root,
        position: root.position,
        lamp: new Lamp(0, 1, 0, {}),
        machine: createMachine(world, { kind: "box", x: 0, z: 0 }, root),
      },
      { parts } = use.machine,
      shown = (...names) => names.filter((name) => parts[name].visible).length;
    let time = 0,
      lid = 0;
    const play = (seconds, news) => {
      for (let i = 0; i < seconds * 60; i++) {
        if (news && i % every === 0) Object.assign(use, news(i / 60));
        updateMachine(world, use, 1 / 60, (time += 1 / 60));
        const now = -parts.lid.rotation.x;
        assert.ok(Math.abs(now - lid) < 0.18, `${every}: ${lid} to ${now}`);
        lid = now;
      }
    };
    const pay = () => {
      play(RELIQUARY.drawDuration, (t) => ({
        busy: true,
        timer: RELIQUARY.drawDuration - t,
        cycle: reliquaryCycle(t),
      }));
      play(2, (t) => ({
        offered: "eclipse",
        timer: 0,
        offerTimer: RELIQUARY.offerDuration - t,
      }));
      assert.ok(lid > 1.5, "thrown wide open");
      assert.equal(shown("left", "right"), 2, "two arms give");
      assert.equal(shown("clutch", "grope", "grab", "scratch"), 4, "and beg");
      assert.equal(shown("sealLeft", "sealRight"), 0, "its seals are broken");
      Object.assign(use, { busy: false, offered: null });
    };
    play(1);
    assert.ok(lid < 0.03, "shut");
    assert.equal(shown("sealLeft", "sealRight"), 2, "sealed");
    assert.equal(shown("left", "right", "clutch", "grab", "fingers"), 0);
    pay();
    play(0.3);
    assert.ok(lid > 0.5, "still falling");
    // Somebody pays again at once.
    pay();
    play(1);
    assert.ok(lid < 0.03, "shut a second after it was paid for");
    assert.equal(shown("left", "right", "clutch", "grab"), 0);
    assert.equal(shown("sealLeft", "sealRight"), 0, "nobody seals it again");
    assert.ok(world.noises.some(({ name }) => name === "slam"));
    assert.ok(world.bursts.length);
  }
});

test("the beacon flashes its three letters slowly, and turns once it is answered", () => {
  const decor = { part: () => new Group(), glow() {}, light() {} },
    mate = { position: new Vector3() },
    world = {
      site: { decor, found: new Map(), clear: (a, b) => a.distanceTo(b) < 7 },
      noises: [],
      bursts: [],
      torches: [mate],
      calling: null,
      power: false,
      powerTime: 0,
    },
    root = new Group(),
    use = {
      kind: "extract",
      root,
      position: root.position,
      lamp: new Lamp(0, 1, 0, {}),
      machine: createMachine(world, { kind: "extract", x: 0, z: 0 }, root),
    },
    { machine } = use,
    { hand, mirror } = machine.parts;
  let time = 0;
  /** Extremes of what `read` says, and when the lamp lit up. */
  const watch = (seconds, read) => {
    const seen = [],
      lit = [];
    for (let t = 0, on = true; t < seconds; t += 1 / 60) {
      if (world.power) world.powerTime += 1 / 60;
      updateMachine(world, use, 1 / 60, (time += 1 / 60));
      seen.push(read());
      if (machine.level > 0.5 && !on) lit.push(time);
      on = machine.level > 0.5;
    }
    return { low: Math.min(...seen), high: Math.max(...seen), lit };
  };
  const finger = () => hand.rotation.x;
  let { low, high, lit } = watch(18, finger);
  assert.ok(high - low > 0.05, "he keys without current");
  assert.equal(machine.level, 0);
  world.power = true;
  watch(6, finger);
  ({ lit } = watch(26, finger));
  assert.ok(lit.length >= 24, `${lit.length} flashes`);
  for (let i = 1; i < lit.length; i++)
    assert.ok(lit[i] - lit[i - 1] > 0.45, "never three flashes in a second");
  assert.deepEqual(world.torches, [mate]);
  world.calling = 20;
  watch(5, finger);
  ({ low, high, lit } = watch(5, finger));
  assert.ok(high < -0.2 && high - low < 0.01, "his hand has stopped");
  assert.equal(lit.length, 0, "a steady light");
  const [first, beam] = world.torches;
  assert.equal(first, mate, "a beam never takes the place of a player's");
  assert.ok(Math.abs(beam.aim.length() - 1) < 1e-6 && beam.intensity > 40);
  assert.ok(beam.range > 6 && beam.range < 8.5, `a wall: ${beam.range}`);
  const turned = watch(3, () => mirror.rotation.y);
  assert.ok(turned.high - turned.low > 5, "it looks all around");
  world.calling = null;
  watch(8, finger);
  assert.deepEqual(world.torches, [mate], "its beam goes out with it");
});

test("what the dead drop is told apart from any side, and never in the way", () => {
  const { parts } = abbeyPlan(),
    hues = [];
  for (const [type, { prop, color, name, gift }] of Object.entries(DROPS)) {
    const { min, max, triangles } = relief[prop];
    assert.ok(parts.includes(prop), `${type}: textures`);
    assert.ok(triangles < 16000, `${type}: ${triangles}`);
    assert.ok(name && gift, `${type} says what it is`);
    // It turns around its middle, at the height of a hand.
    const long = Math.max(max[0] - min[0], max[2] - min[2]);
    assert.ok(long > 0.3 && long < 0.55, `${type}: ${long}`);
    assert.ok(HANG + min[1] > 0.5, `${type} drags on the ground: ${min[1]}`);
    assert.ok(HANG + max[1] < 1.15, `${type} hides the way: ${max[1]}`);
    for (const axis of [0, 2])
      assert.ok(Math.abs(min[axis] + max[axis]) < 0.05, `${type}: off centre`);
    hues.push(new Color(color).getHSL({}, SRGBColorSpace).h);
  }
  // Never two lights of the same family: they are read from across a nave.
  hues.sort((a, b) => a - b);
  hues.forEach((hue, i) => {
    const next = hues[(i + 1) % hues.length] + (i === hues.length - 1 ? 1 : 0);
    assert.ok(next - hue > 0.07, `${hue} next to ${next}`);
  });
});

test("two objects of one body land apart, and never in a wall", () => {
  const wall = [{ minX: 0.35, maxX: 1, minZ: -9, maxZ: 9 }];
  for (let id = 1; id < 60; id++) {
    const a = restingPlace({ x: 0, z: 0 }, id, { obstacles: wall }),
      b = restingPlace({ x: 0, z: 0 }, id + 1, { obstacles: [] });
    assert.ok(canStand(a.x, a.z, wall, 0.29), `${id}: ${a.toArray()}`);
    assert.ok(a.distanceTo(b) > 0.3, `${id}: ${a.distanceTo(b)}`);
    assert.ok(Math.hypot(b.x, b.z) < 0.7);
  }
});

test("nothing waits over an open grave, where nobody could take it", () => {
  const plan = abbeyPlan(),
    { solids } = plan,
    ground = new Ground(plan),
    world = { obstacles: solids, ground };
  for (const pit of ground.pits)
    for (let id = 1; id < 12; id++) {
      const at = restingPlace(pit, id, world);
      assert.ok(!ground.pitAt(at.x, at.z, 0.3), `${id}: ${at.toArray()}`);
      assert.ok(canStand(at.x, at.z, solids, 0.29), `${id}: ${at.toArray()}`);
      assert.ok(Math.hypot(at.x - pit.x, at.z - pit.z) < 3.2, "far from it");
    }
});

test("a dropped object falls, wakes, hangs, falters and takes its light along", () => {
  const pool = new LightPool(new Group(), 2),
    levels = [],
    world = {
      pool,
      noises: [],
      ground: { height: () => 0.3, pitAt: () => null },
      site: {
        decor: {
          model: () => new Group(),
          glow: (body, color, level) => levels.push(level),
        },
      },
    },
    scene = new Group(),
    root = createPickup(world, "health", 7, { x: 3, z: -2 }),
    { body, lamp } = root.userData.pickup;
  scene.add(root);
  const at = (age) => {
      animatePickup(root, 100 + age);
      return body.position.y + root.position.y - 0.3;
    },
    names = () => world.noises.map(({ name }) => name);
  assert.ok(at(0) > 1, "it leaves the belt of a body");
  assert.equal(world.noises.length, 0);
  assert.ok(at(0.47) < 0.3, "it touches the ground");
  assert.deepEqual(names(), [DROPS.health.sound[0]], "it lands once");
  let top = 0;
  for (let t = 0.5; t < 3; t += 1 / 60) top = Math.max(top, at(t));
  assert.deepEqual(names().slice(1), ["rise"], "it wakes once");
  assert.ok(top > HANG && top < HANG + 0.12, `it passes its place: ${top}`);
  // There it stays: never still, never far, and every side is shown.
  const from = body.rotation.y;
  let low = 9;
  top = 0;
  for (let t = 3; t < 12; t += 1 / 60) {
    const y = at(t);
    low = Math.min(low, y);
    top = Math.max(top, y);
  }
  assert.ok(low > HANG - 0.04 && top < HANG + 0.04 && top - low > 0.03);
  assert.ok(body.rotation.y - from > Math.PI * 2, "it turns around");
  assert.ok(Math.hypot(body.position.x, body.position.z) < 1e-6);
  assert.ok(Math.abs(body.rotation.x) + Math.abs(body.rotation.z) < 0.15);
  const here = at(12);
  assert.ok(Math.abs(lamp.position.y - 0.3 - here) < 1e-6, "with its light");
  const mean = (from, to) => {
    levels.length = 0;
    for (let t = from; t < to; t += 1 / 60) at(t);
    return levels.reduce((n, v) => n + v, 0) / levels.length;
  };
  const steady = mean(8, 14);
  assert.ok(mean(LIFE - 3, LIFE) < steady * 0.6, "its light falters");
  assert.ok(at(LIFE) < 0.25 && lamp.intensity < 1e-6, "then lets go of it");
  assert.deepEqual([root.position.x, root.position.z], [3, -2]);
  assert.ok(pool.lamps.includes(lamp));
  scene.remove(root);
  assert.ok(!pool.lamps.includes(lamp) && !root.children.length);
});
