import assert from "node:assert/strict";
import test from "node:test";
import * as T from "three";
import { GRAVE } from "../src/content/graves.js";
import { EffectsSystem } from "../src/game/effects.js";
import { Ground } from "../src/ground.js";

const [w, d, depth] = GRAVE;
const box = (x, z, h, more) => ({
  x,
  z,
  w: 0.5,
  d: 3,
  h,
  active: true,
  ...more,
});

/** Spits from (0, 1.6, 0) and tells where it burst, and whom it hurt. */
function spit(way, { obstacles = [], pits = [], eye = [50, 1.7, 0] } = {}) {
  const burst = [],
    hurt = [];
  const run = {
    time: 0,
    world: { obstacles, ground: new Ground({ pits }) },
    player: { position: new T.Vector3(...eye), health: 100 },
    effects: [],
    projectiles: [],
    pickups: [],
  };
  const system = new EffectsSystem(
    {
      run,
      view: {
        scene: new T.Scene(),
        camera: { position: run.player.position },
        combatEffects: {
          update() {},
          trail() {},
          splatter: (at) => burst.push(at.clone()),
        },
      },
    },
    { hurt: (...hit) => hurt.push(hit) },
  );
  const mesh = new T.Mesh();
  mesh.position.set(0, 1.6, 0);
  run.projectiles.push({
    mesh,
    velocity: new T.Vector3(...way),
    weight: 1.6,
    life: 3,
    type: "acid",
  });
  for (let i = 0; i < 240 && run.projectiles.length; i++)
    system.updateEffects(1 / 60);
  assert.equal(run.projectiles.length, 0);
  assert.equal(burst.length, 1, "it bursts once");
  return { at: burst[0], hurt };
}

test("bile flies over a gravestone and stops on a wall", () => {
  const low = [box(3, 0, 0.9)];
  assert.ok(spit([7, 1, 0], { obstacles: low }).at.x > 5);
  assert.ok(
    spit([7, -2.6, 0], { obstacles: low }).at.x < 2.8,
    "not through it",
  );
  const wall = spit([7, 1, 0], { obstacles: [box(3, 0, 4)] });
  assert.ok(wall.at.x < 2.8 && wall.at.x > 2.4);
  const open = [box(3, 0, 4, { active: false })];
  assert.ok(spit([7, 1, 0], { obstacles: open }).at.x > 5, "an open door");
});

test("bile bursts on the ground, or down in an open grave", () => {
  const { at } = spit([4, 0, 0]);
  assert.ok(Math.abs(at.y - 0.11) < 0.12, `${at.y}`);
  const pit = { x: at.x + 0.2, z: 0, yaw: Math.PI / 2, w, d, depth },
    hole = { ...box(pit.x, 0, 0.1), pit: true };
  const deep = spit([4, 0, 0], { obstacles: [hole], pits: [pit] });
  // Its wall of earth, here.
  assert.ok(deep.at.y < -0.3 && deep.at.y > -depth, `${deep.at.y}`);
  assert.ok(new Ground({ pits: [pit] }).pitAt(deep.at.x, deep.at.z));
});

test("bile hurts whoever it reaches, over whatever stood between", () => {
  const { hurt, at } = spit([7, 0.9, 0], {
    obstacles: [box(3, 0, 1.1), box(4.4, 0, 0.6)],
    eye: [6, 1.7, 0],
  });
  assert.deepEqual(hurt, [[13, null, { bile: true }]]);
  assert.ok(at.x > 5);
  assert.deepEqual(spit([-7, 0.9, 0], { eye: [6, 1.7, 0] }).hurt, []);
});
