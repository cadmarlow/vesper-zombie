import test from "node:test";
import assert from "node:assert/strict";
import * as T from "three";
import { RIGS } from "../src/armory/catalog.js";
import { Heft } from "../src/armory/heft.js";
import { OffHand } from "../src/armory/offhand.js";
import { smoother } from "../src/armory/springs.js";
import { ViewModel } from "../src/armory/viewmodel.js";

const STILL = new T.Quaternion();
const degrees = T.MathUtils.radToDeg;
// The muzzle flash is painted once: a canvas that takes any stroke.
const brush = new Proxy(function () {}, {
  get: () => brush,
  apply: () => brush,
});
globalThis.document ??= {
  createElement: () => ({ getContext: () => brush }),
};

/** Pitch of a weapon brought from the hip to the eye in a fifth of a second. */
function raise(options = {}, fps = 60) {
  const heft = new Heft(),
    place = new T.Vector3(),
    pitches = [];
  for (let i = 0; i < fps * 3; i++) {
    const k = smoother(Math.min(1, i / fps / 0.2));
    place.set(0.09 * (1 - k), -0.118 + 0.035 * k, -0.39 + 0.16 * k);
    heft.update(1 / fps, place, STILL, options);
    pitches.push(heft.turn.value.x);
  }
  return pitches;
}

test("the muzzle lags, swings past, then settles, whatever the frame rate", () => {
  const ends = [30, 60, 144].map((fps) => {
    const pitches = raise({}, fps),
      low = Math.min(...pitches),
      high = Math.max(...pitches);
    assert.ok(low < -0.008, `${fps}: it lags`);
    assert.ok(high > 0.006, `${fps}: it swings past`);
    assert.ok(
      pitches.indexOf(low) < pitches.indexOf(high),
      `${fps}: one after the other`,
    );
    assert.ok(Math.abs(pitches.at(-1)) < 1e-4, `${fps}: at rest`);
    return high;
  });
  assert.ok(Math.max(...ends) < Math.min(...ends) * 1.4, "the same everywhere");
  const calm = Math.max(...raise({ calm: true }));
  assert.ok(calm < ends[1] * 0.5, "little movement when little is asked for");
});

test("one hand lets a weapon sink, a heavy one more than a pistol", () => {
  const sag = (mass) => {
    const heft = new Heft(),
      place = new T.Vector3();
    let sum = 0;
    for (let i = 0; i < 600; i++) {
      heft.update(1 / 60, place, STILL, { mass, free: 1, time: i / 60 });
      if (i >= 120) sum += heft.turn.value.x / 480;
    }
    assert.ok(
      degrees(heft.lean.value.length()) < 0.8,
      "the chest barely leans",
    );
    return -degrees(sum);
  };
  assert.ok(sag(RIGS.vigil.mass) > 0.3);
  assert.ok(sag(RIGS.longinus.mass) > 1.5);
  assert.ok(sag(RIGS.longinus.mass) > 2 * sag(RIGS.vigil.mass));
});

/** A view model with bare sights in hand, and arms that only follow. */
function hands(id) {
  const vm = new ViewModel(new T.Scene());
  vm.offhand = new OffHand(vm.root);
  vm.arms = {
    root: new T.Group(),
    shoulderOffset: { left: new T.Vector3(), right: new T.Vector3() },
    wristLimit: 0.5,
    solve() {},
  };
  const weapon = new T.Group(),
    sockets = {};
  for (const [name, at] of [
    ["sight_rear", [0, 0.034, 0.02]],
    ["sight_front", [0, 0.036, -0.14]],
    ["muzzle", [0, 0, -0.17]],
  ]) {
    sockets[name] = new T.Object3D();
    sockets[name].position.fromArray(at);
    weapon.add(sockets[name]);
  }
  weapon.userData.armory = {
    id,
    camo: 0,
    parts: {},
    sockets,
    meshes: [],
    rest: new Map(),
  };
  vm.prepareWeapon(weapon, id);
  vm.cache.set(vm.key(id, 0), weapon);
  vm.show(id);
  return { vm, sockets };
}

test("at the eye iron sights stay on the shot line", () => {
  const { vm, sockets } = hands("vigil");
  const rear = new T.Vector3(),
    front = new T.Vector3(),
    ahead = new T.Vector3(0, 0, -1);
  let time = 0,
    worst = 0;
  const play = (seconds, state) => {
    for (let t = 0; t < seconds; t += 1 / 60) {
      time += 1 / 60;
      vm.update({ dt: 1 / 60, time, lookX: 0, lookY: 0, aim: true, ...state });
      if (vm.aimT < 0.9) continue;
      sockets.sight_rear.getWorldPosition(rear);
      sockets.sight_front.getWorldPosition(front);
      worst = Math.max(
        worst,
        degrees(front.angleTo(ahead)),
        degrees(front.clone().sub(rear).angleTo(ahead)),
      );
    }
  };
  play(1, { aim: false, sprint: true, speed: 1.9 });
  play(1, {});
  assert.ok(vm.aimT > 0.99);
  play(2, { speed: 1, strafe: 1 });
  play(0.3, { lookX: 0.04, lookY: 0.01 });
  play(1, {});
  assert.ok(worst < 0.3, `${worst.toFixed(2)} degrees off`);
});
