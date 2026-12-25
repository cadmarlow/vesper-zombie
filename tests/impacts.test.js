import assert from "node:assert/strict";
import test from "node:test";
import * as T from "three";
import HOLES from "../src/content/holes.js";
import {
  MATTERS,
  RAW,
  ROUNDS,
  roundOf,
  soundOf,
} from "../src/content/impacts.js";
import { WEAPONS } from "../src/content/weapons.js";
import { Impacts, drawings } from "../src/effects/impacts.js";
import { untilBody } from "../src/network/teammates.js";
import { FINISHES, SURFACES } from "../src/site/surfaces.js";
import manifest from "../public/audio/place/manifest.json" with { type: "json" };

const v = (x, y, z) => new T.Vector3(x, y, z);

/** Pools that only write down what they are asked for. */
function range(hit, options = {}) {
  const note = () => {
    const calls = [];
    return { calls, add: (...call) => calls.push(call) && true };
  };
  const later = [];
  const effects = {
    share: 1,
    time: 0,
    marks: note(),
    holes: note(),
    smoke: note(),
    sparks: note(),
    drops: note(),
    chips: note(),
    discharge: { strike: () => {} },
    plasma: () => {},
    under: (p) => p.clone().setY(0),
    after: (wait, act) => later.push({ wait, act }),
    strikes: {
      cast: (origin, direction, reach) => (hit.t < reach ? { ...hit } : null),
    },
    heard: [],
    ...options,
  };
  effects.sound = {
    place: { play: (name, how) => effects.heard.push({ name, ...how }) },
  };
  return { effects, later, impacts: new Impacts(effects) };
}
const wall = (matter, name = matter, more = {}) => ({
  t: 4,
  point: v(0, 1.4, 0),
  normal: v(0, 0, 1),
  matter,
  name,
  grain: null,
  thing: null,
  ...more,
});
const AHEAD = v(0, 0, -1);
const once = (matter, round, more) => {
  const lane = range(wall(matter, matter, more));
  lane.impacts.strike(v(0, 1.4, 4), AHEAD, { round });
  lane.impacts.update(0.001);
  return lane;
};

test("every weapon that fires rounds says what they are", () => {
  for (const [id, { energy }] of Object.entries(WEAPONS)) {
    if (energy) continue;
    assert(ROUNDS[id], id);
    assert(roundOf(id, 1).force > roundOf(id).force, "the forge adds force");
  }
});

test("every matter has a hole for every round, and a sound that exists", () => {
  for (const [matter, { holes, graze }] of Object.entries(MATTERS)) {
    assert(manifest["hit-" + soundOf(matter)], matter + " is heard");
    if (graze) assert(drawings(graze, "graze").length, matter + " grazed");
    if (!holes) continue;
    for (const { cut } of Object.values(ROUNDS)) {
      const names = drawings(holes, cut);
      assert(names.length, `${matter} struck by a ${cut}`);
      for (const name of names) assert(HOLES[name].size[0] > 0, name);
    }
  }
  for (const name of ["ricochet", "patter", "crumble"])
    assert(manifest[name], name);
});

test("raw colours belong to surfaces of the game", () => {
  const known = { ...FINISHES, ...SURFACES };
  for (const name of Object.keys(RAW)) assert(known[name], name);
});

test("a heavier round leaves a wider hole and throws more", () => {
  const count = (round) => {
    let chips = 0,
      width = 0;
    for (let i = 0; i < 40; i++) {
      const { effects } = once("stone", round),
        [name, , , { scale }] = effects.holes.calls[0];
      chips += effects.chips.calls.length;
      width += HOLES[name].size[0] * (scale[0] ?? scale);
    }
    return { chips, width };
  };
  const [pellet, pistol, rifle, heavy] = [
    "requiem",
    "vigil",
    "marauder",
    "longinus",
  ].map((id) => count(ROUNDS[id]));
  for (const [less, more] of [
    [pellet, pistol],
    [pistol, rifle],
    [rifle, heavy],
  ]) {
    assert(less.chips < more.chips, "pieces");
    assert(less.width < more.width, "width");
  }
});

test("steel throws sparks, plaster powder, cloth neither chips nor sparks", () => {
  const steel = once("metal", ROUNDS.marauder).effects,
    plaster = once("plaster", ROUNDS.marauder).effects,
    cloth = once("cloth", ROUNDS.marauder).effects;
  assert(steel.sparks.calls.length > 15, "sparks");
  assert.equal(plaster.sparks.calls.length, 0);
  assert(plaster.drops.calls.length > steel.drops.calls.length, "grains");
  assert.equal(cloth.chips.calls.length + cloth.sparks.calls.length, 0);
  assert(cloth.smoke.calls.length > 5, "lint");
});

test("holes in wood follow its grain, a graze follows the round", () => {
  const grain = v(1, 0, 0),
    board = once("wood", ROUNDS.vigil, { grain }).effects.holes.calls[0][3];
  assert(Math.abs(board.along.dot(grain)) > 0.999);
  const lane = range(wall("stone")),
    way = v(1, 0, -0.12).normalize();
  lane.impacts.strike(v(-4, 1.4, 0.5), way, { round: ROUNDS.vigil });
  lane.impacts.update(0.001);
  const [name, , , { along }] = lane.effects.holes.calls[0];
  assert.match(name, /graze/);
  assert(along.dot(way) > 0.999);
});

test("a far wall answers after the round has travelled", () => {
  const lane = range(wall("stone", "stone", { t: 30 }));
  lane.impacts.strike(v(0, 1.4, 30), AHEAD, { round: ROUNDS.vigil });
  lane.impacts.update(0.001);
  assert.equal(lane.effects.holes.calls.length, 0);
  assert.equal(lane.later.length, 1);
  assert(lane.later[0].wait > 0.1 && lane.later[0].wait < 0.13);
  lane.later[0].act();
  assert.equal(lane.effects.holes.calls.length, 1);
});

test("plaster comes down where it was struck too often, then shows brick", () => {
  const lane = range(wall("plaster", "paint")),
    names = () => lane.effects.holes.calls.map(([name]) => name);
  const fire = (n) => {
    for (let i = 0; i < n; i++) {
      lane.impacts.strike(v(0, 1.4, 4), AHEAD, { round: ROUNDS.vigil });
      lane.impacts.update(0.001);
    }
  };
  fire(6);
  assert(!names().some((name) => /breach/.test(name)), "it still holds");
  fire(1);
  assert.equal(names().at(-1), "plaster-breach-a");
  assert(lane.effects.heard.some(({ name }) => name === "crumble"));
  fire(1);
  assert.match(names().at(-1), /^stone-/, "the bricks behind it");
  assert.equal(names().filter((name) => /breach/.test(name)).length, 1);
});

test("panels and floors never open on bricks", () => {
  for (const hit of [
    wall("plaster", "panels"),
    wall("plaster", "plaster", { normal: v(0, 1, 0) }),
  ]) {
    const lane = range(hit),
      way = hit.normal.clone().negate();
    for (let i = 0; i < 12; i++) {
      lane.impacts.strike(v(0, 3, 4), way, { round: ROUNDS.vigil });
      lane.impacts.update(0.001);
    }
    assert(!lane.effects.holes.calls.some(([name]) => /breach/.test(name)));
  }
});

test("a machine in the way takes the round without a hole in the air", () => {
  const lane = range(wall("stone"));
  lane.impacts.strike(v(0, 1.4, 4), AHEAD, {
    round: ROUNDS.marauder,
    shield: { t: 2, normal: v(0, 0, 1) },
  });
  lane.impacts.update(0.001);
  assert.equal(lane.effects.holes.calls.length, 0);
  assert(lane.effects.sparks.calls.length > 0);
  assert.equal(lane.effects.heard[0].name, "hit-metal");
});

test("grains go on falling after the blow, then stop", () => {
  const lane = once("stone", ROUNDS.marauder),
    { drops } = lane.effects,
    before = drops.calls.length;
  for (let i = 0; i < 20; i++) lane.impacts.update(0.033);
  const during = drops.calls.length;
  assert(during > before, "it trickles");
  for (let i = 0; i < 60; i++) lane.impacts.update(0.033);
  const after = drops.calls.length;
  for (let i = 0; i < 60; i++) lane.impacts.update(0.033);
  assert.equal(drops.calls.length, after, "and runs dry");
  assert.equal(lane.impacts.leaks.length, 0);
});

test("a teammate's round stops at the first body on its way", () => {
  const body = (x, z, dead = false) => ({
      dead,
      model: { position: v(x, 0, z) },
    }),
    eye = v(0, 1.7, 0);
  assert.equal(untilBody([], eye, AHEAD, 60), 60);
  assert.equal(untilBody([body(0, -8), body(0.1, -5)], eye, AHEAD, 60), 5);
  assert.equal(untilBody([body(0, -5, true)], eye, AHEAD, 60), 60);
  assert.equal(untilBody([body(2, -5)], eye, AHEAD, 60), 60);
  assert.equal(untilBody([body(0, 5)], eye, AHEAD, 60), 60, "behind");
  const up = v(0, 0.5, -1).normalize();
  assert.equal(untilBody([body(0, -5)], eye, up, 60), 60, "over its head");
});
