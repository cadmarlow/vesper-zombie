import assert from "node:assert/strict";
import test from "node:test";
import * as T from "three";
import { arrive, climbFrom, climbOut } from "../src/game/arrival.js";
import { SCENE } from "../src/game/grave.js";
import { EYES } from "../src/game/footing.js";
import { Ground } from "../src/ground.js";
import { canStand } from "../src/logic.js";
import { abbeyPlan } from "../src/maps/abbey/plan.js";
import { TeammateView } from "../src/network/teammates.js";

const plan = abbeyPlan();
for (const solid of plan.solids) solid.active ??= true;
const ground = new Ground(plan),
  others = plan.solids.filter((o) => !o.pit);

test("what lies in an open grave climbs out on firm ground", () => {
  assert.ok(ground.pits.length >= 8);
  for (const pit of ground.pits)
    for (let id = 1; id < 9; id++) {
      const e = {
        id,
        type: "walker",
        age: 0,
        model: new T.Group(),
      };
      e.model.userData.horde = true;
      e.model.position.set(pit.x, 0, pit.z);
      arrive(e, { ground, obstacles: plan.solids });
      assert.ok(e.climb, "not under the paving");
      const { position } = e.model;
      assert.ok(position.y < -1.7 && ground.pitAt(position.x, position.z));
      let last = -9;
      while (e.climb && e.age < 9) {
        climbOut(e);
        assert.ok(position.y >= last - 1e-9, "never slips back");
        last = position.y;
        // The chest is over the edge before the rest leaves the hole.
        if (!ground.pitAt(position.x, position.z))
          assert.ok(position.y > -0.75, `${position.y} m through the earth`);
        e.age += 1 / 60;
      }
      assert.ok(e.age > 1.5 && e.age < 4);
      assert.ok(position.y === 0, "on the ground");
      assert.equal(ground.pitAt(position.x, position.z), null);
      assert.ok(canStand(position.x, position.z, others, 0.36), `body ${id}`);
    }
  // Every page sees the same body take the same way.
  const [pit] = ground.pits,
    way = (id) => climbFrom(pit, { id, age: 3 }, plan.solids);
  assert.deepEqual(way(5), way(5));
});

/** The view of a teammate, whose scene in the grave only leaves notes. */
function table() {
  const notes = [];
  const view = new TeammateView(
    {
      run: { world: { ground, obstacles: others } },
      view: {
        combatEffects: { burst: () => notes.push("earth") },
        scene: new T.Scene(),
      },
      sound: { place: { play: (name) => notes.push(name) } },
    },
    new Map(),
    new Map(),
    new Map(),
  );
  const model = new T.Group();
  model.userData.motion = { shown: true, rig: { p: new Float32Array(69) } };
  return { view, notes, model };
}

test("a depth is enough to know that a grave has a teammate", () => {
  const { view, notes, model } = table(),
    [pit] = ground.pits,
    p = { tx: pit.x, ty: EYES, tz: pit.z, tyaw: 0.4, flags: 0, model };
  assert.equal(view.updateBurial(p, 0.02), false, "jumping over it");
  // The dead need their models: here only the moment counts.
  p.ty = EYES - pit.depth + 0.3;
  p.burial = {
    time: 0,
    update(dt) {
      this.time += dt;
    },
    release: (at) => notes.push(["back", at.clone()]),
    dispose: () => notes.push("gone"),
  };
  for (let t = 0; t < SCENE.end; t += 0.1)
    assert.equal(view.updateBurial(p, 0.1), true);
  assert.ok(p.burial.time > SCENE.end - 0.2);
  // They come to beside it, on the ground.
  Object.assign(p, { tx: pit.x + 2, ty: EYES, tyaw: 1, flags: 8 });
  assert.equal(view.updateBurial(p, 0.02), false);
  assert.equal(p.burial, null);
  assert.equal(notes[0][0], "back");
  assert.ok(notes[0][1].distanceTo(new T.Vector3(p.tx, 0, p.tz)) < 1e-6);
  assert.equal(notes[1], "gone");
  assert.ok(Math.abs(model.rotation.y - (1 + Math.PI)) < 1e-9);
  // Struck down at the bottom of one does not bury them twice.
  p.ty = EYES - 1.6;
  assert.equal(view.updateBurial(p, 0.02), false);
});

test("a teammate stands on heaps and on tombs, and flies over holes", () => {
  const { view } = table();
  const model = new T.Group();
  const p = { ty: EYES, tyaw: 0, model, perch: { level: 0 } };
  p.perch.height = () => p.perch.level;
  const heap = plan.reliefs.find((r) => ground.height(r.x, r.z) > 0.25);
  Object.assign(p, {
    tx: heap.x,
    tz: heap.z,
    ty: EYES + ground.height(heap.x, heap.z),
  });
  let footing;
  for (let i = 0; i < 90; i++) footing = view.followPlayer(p, 1 / 30);
  assert.equal(footing.flying, false);
  assert.equal(footing.ground, ground, "each boot finds the slope");
  const [pit] = ground.pits;
  Object.assign(p, { tx: pit.x, tz: pit.z, ty: EYES + 0.6 });
  for (let i = 0; i < 30; i++) footing = view.followPlayer(p, 1 / 30);
  assert.equal(footing.flying, true);
  const tomb = others.find(
    (o) => o.active && o.h > 0.6 && o.h < 1.3 && Math.min(o.w, o.d) > 0.7,
  );
  Object.assign(p, { tx: tomb.x, tz: tomb.z, ty: EYES + tomb.h });
  for (let i = 0; i < 90; i++) footing = view.followPlayer(p, 1 / 30);
  assert.equal(footing.flying, false);
  assert.ok(Math.abs(footing.ground.height() - tomb.h) < 0.35);
});
