import { test } from "node:test";
import assert from "node:assert/strict";
import { Ray, Box3, Vector3 } from "three";
import { along, near, sortGround } from "../src/ground-squares.js";
import { canStand, clearPath, moveSlide, rng } from "../src/logic.js";
import { markVaultable, vaultCrossing } from "../src/game/vaulting.js";
import { abbeyPlan } from "../src/maps/abbey/plan.js";
import { wardPlan } from "../src/maps/ward/plan.js";

// The lists sorted by squares must answer exactly like a full reading.
for (const [id, make] of Object.entries({ abbey: abbeyPlan, ward: wardPlan })) {
  const { solids, bounds } = make();
  for (const solid of solids) solid.active ??= true;
  markVaultable(solids);
  const plain = [...solids],
    sorted = sortGround([...solids]),
    random = rng(41),
    range = (a, b) => a + (b - a) * random(),
    // Outside the walls too: nothing there may answer differently.
    place = () => ({
      x: range(bounds.x1 - 6, bounds.x2 + 6),
      z: range(bounds.z1 - 6, bounds.z2 + 6),
    });
  /** The same obstacles stand, or a few of the doors have just opened. */
  const shuffle = () => {
    for (const solid of solids)
      if (random() < 0.05) solid.active = !solid.active;
  };

  test(`${id}: a point meets the same obstacles`, () => {
    for (let i = 0; i < 12000; i++) {
      if (i % 500 === 0) shuffle();
      const { x, z } = place(),
        r = [0, 0.05, 0.3, 0.36, 0.38, 0.6, 1, 1.6][i % 8];
      assert.equal(canStand(x, z, sorted, r), canStand(x, z, plain, r));
      assert.deepEqual(vaultCrossing(x, z, sorted), vaultCrossing(x, z, plain));
    }
  });
  test(`${id}: a line meets the same obstacles`, () => {
    let crossed = 0;
    for (let i = 0; i < 12000; i++) {
      if (i % 500 === 0) shuffle();
      const from = place(),
        way = range(0, 6.283),
        // From a step to the whole map, straight along an axis at times.
        reach = [0, 0.02, 0.4, 3, 9, 40, 120][i % 7],
        to = {
          x: from.x + (i % 11 ? Math.cos(way) * reach : 0),
          z: from.z + (i % 13 ? Math.sin(way) * reach : 0),
        },
        r = [0, 0.02, 0.18, 0.36, 0.6, 1][i % 6];
      const free = clearPath(from, to, plain, r);
      if (!free) crossed++;
      assert.equal(clearPath(from, to, sorted, r), free);
    }
    assert(crossed > 2000, "the lines never met anything");
  });
  test(`${id}: a shot stops at the same place`, () => {
    const box = new Box3(),
      hit = new Vector3();
    const reach = (list, ray, max) => {
      let least = max;
      for (const o of list) {
        if (o.active === false) continue;
        box.min.set(o.x - o.w / 2, 0, o.z - o.d / 2);
        box.max.set(o.x + o.w / 2, o.h, o.z + o.d / 2);
        if (ray.intersectBox(box, hit))
          least = Math.min(least, ray.origin.distanceTo(hit));
      }
      return least;
    };
    let read = 0;
    for (let i = 0; i < 6000; i++) {
      const { x, z } = place(),
        max = [2, 14, 90][i % 3],
        ray = new Ray(
          new Vector3(x, range(0.1, 3), z),
          new Vector3(range(-1, 1), range(-0.6, 0.6), range(-1, 1)).normalize(),
        ),
        { direction } = ray;
      const some = along(sorted, x, z, direction.x * max, direction.z * max, 0);
      read += some.length;
      assert.equal(reach(some, ray, max), reach(plain, ray, max));
    }
    assert(read / 6000 < plain.length / 5, "hardly anything was left out");
  });
  test(`${id}: a body slides along the same walls`, () => {
    for (let i = 0; i < 4000; i++) {
      const start = place(),
        dx = range(-1.5, 1.5),
        dz = range(-1.5, 1.5);
      assert.deepEqual(
        moveSlide({ ...start }, dx, dz, sorted, 0.36),
        moveSlide({ ...start }, dx, dz, plain, 0.36),
      );
    }
  });
}

test("a place that is nowhere has nobody around", () => {
  const list = sortGround([{ x: 0, z: 0, w: 2, d: 2, h: 3 }]);
  assert.equal(near(list, NaN, 0, 0.3).length, 0);
  assert.equal(along(list, NaN, 0, 1, 1, 0.3).length, 0);
  assert.equal(along(list, 0, 0, Infinity, 1, 0.3).length >= 0, true);
});

test("a list that grew after it was sorted is read whole", () => {
  const list = sortGround([{ x: 0, z: 0, w: 2, d: 2, h: 3 }]);
  list.push({ x: 30, z: 30, w: 2, d: 2, h: 3 });
  assert(!canStand(30, 30, list));
});
