import assert from "node:assert/strict";
import test from "node:test";
import * as T from "three";
import { Strikes, matterOf } from "../src/site/strike.js";

const quad = (finish, corners, [nx, ny, nz]) => ({
  finish,
  position: corners.flat(),
  normal: corners.flatMap(() => [nx, ny, nz]),
  index: [0, 1, 2, 0, 2, 3],
});
// A room of 8 by 8 metres: a floor, and a wall at z = -4 looking south.
const floor = quad(
  "earth",
  [
    [-4, 0, 4],
    [4, 0, 4],
    [4, 0, -4],
    [-4, 0, -4],
  ],
  [0, 1, 0],
);
const wall = quad(
  "paint",
  [
    [-4, 0, -4],
    [4, 0, -4],
    [4, 3, -4],
    [-4, 3, -4],
  ],
  [0, 0, 1],
);
const block = (kind, x, y, z, yaw = 0, scale = 1) => ({
  place: new T.Matrix4().compose(
    new T.Vector3(x, y, z),
    new T.Quaternion().setFromAxisAngle(new T.Vector3(0, 1, 0), yaw),
    new T.Vector3().setScalar(scale),
  ),
  parts: [{ kind, geometry: new T.BoxGeometry(1, 1, 1) }],
});
const v = (x, y, z) => new T.Vector3(x, y, z);
const near = (a, b, message) =>
  assert(Math.abs(a - b) < 1e-4, `${message}: ${a} instead of ${b}`);
const level = (copies = [], loose = [], wet) =>
  new Strikes({ sheets: [floor, wall], copies, loose, wet });

function area({ position }, count) {
  let sum = 0;
  const [a, b, c] = [v(), v(), v()];
  for (let t = 0; t < count; t++) {
    a.fromArray(position, t * 9);
    b.fromArray(position, t * 9 + 3).sub(a);
    c.fromArray(position, t * 9 + 6).sub(a);
    sum += b.cross(c).length() / 2;
  }
  return sum;
}
const stamp = (more) => ({
  across: v(1, 0, 0),
  up: v(0, 1, 0),
  normal: v(0, 0, 1),
  width: 0.4,
  height: 0.2,
  depth: 0.1,
  most: 40,
  ...more,
});

test("a round stops on the surface that is drawn, and knows its matter", () => {
  const site = level([block("steel", 0, 1, -2, 0.7, 0.8)]);
  const steel = site.cast(v(0, 1, 3), v(0, 0, -1));
  assert.equal(steel.matter, "metal");
  assert(steel.t > 4.4 && steel.t < 4.6, `box at ${steel.t}`);
  assert(steel.normal.z > 0.6, "the struck face looks back at the shooter");
  const beside = site.cast(v(1.5, 1, 3), v(0, 0, -1));
  near(beside.t, 7, "wall behind the box");
  assert.equal(beside.matter, "plaster");
  near(beside.normal.z, 1, "wall normal");
  const down = v(0, -1, -1).normalize();
  assert.equal(site.cast(v(3, 1.7, 3), down).matter, "earth");
  assert.equal(site.cast(v(0, 1, 3), v(0, 0, 1)), null, "nothing out there");
  assert.equal(site.cast(v(0, 1, 3), v(0, 0, -1), 2), null, "out of reach");
});

test("a round never marks the hidden side of a wall, but pierces cloth", () => {
  assert.equal(level().cast(v(0, 1, -8), v(0, 0, 1), 5), null);
  const sheet = {
    place: new T.Matrix4().makeTranslation(0, 1, 0),
    parts: [{ kind: "linen", geometry: new T.PlaneGeometry(2, 2) }],
  };
  const site = level([sheet]);
  for (const side of [1, -1]) {
    const hit = site.cast(v(0, 1, 2 * side), v(0, 0, -side));
    near(hit.t, 2, "cloth");
    assert.equal(hit.matter, "cloth");
    near(hit.normal.z, side, "it faces whoever shot it");
  }
});

test("standing water splashes, the same floor when dry does not", () => {
  const site = level([], [], (x) => x > 0);
  const down = v(0, -1, 0);
  assert.equal(site.cast(v(2, 1, 0), down).matter, "water");
  assert.equal(site.cast(v(-2, 1, 0), down).matter, "earth");
});

test("moving parts are struck where they are now", () => {
  const group = new T.Group(),
    door = {
      group,
      reach: 2,
      parts: [{ kind: "oldwood", geometry: new T.BoxGeometry(2, 2, 0.1) }],
    };
  const site = level([], [door]);
  group.position.set(0, 1, 0);
  group.updateMatrixWorld();
  const shut = site.cast(v(0, 1, 3), v(0, 0, -1));
  near(shut.t, 2.95, "closed door");
  assert.equal(shut.matter, "wood");
  assert.equal(shut.thing, door);
  group.rotation.y = Math.PI / 2;
  group.position.x = 1;
  group.updateMatrixWorld();
  assert.equal(site.cast(v(0, 1, 3), v(0, 0, -1)).matter, "plaster");
});

test("many looks at one place see what a single one would", () => {
  const group = new T.Group(),
    lid = {
      group,
      reach: 1.2,
      parts: [{ kind: "oldwood", geometry: new T.BoxGeometry(1.4, 0.1, 0.8) }],
    },
    far = block("steel", -3, 0.5, 3);
  group.position.set(0.6, 1.1, 0.2);
  group.rotation.set(0.2, 0.5, 0);
  group.updateMatrixWorld();
  const site = level(
      [block("slate", 0, 0.4, 0, 0.7, 0.8), block("linen", 1, 0.3, -0.6), far],
      [lid],
    ),
    place = new T.Box3(v(-1.2, -0.2, -1.2), v(1.6, 1.8, 1.2)),
    near = site.around(place),
    seen = new Set(),
    down = v(0, -1, 0);
  for (let x = -1.15; x < 1.6; x += 0.11)
    for (let z = -1.15; z < 1.2; z += 0.13) {
      const from = v(x, 1.75, z),
        [one, other] = [site, near].map((s) => s.cast(from, down, 1.9));
      assert.deepEqual(other, one, `at ${x}, ${z}`);
      seen.add(one.matter);
    }
  assert.deepEqual([...seen].sort(), ["cloth", "earth", "stone", "wood"]);
  // Out of the box there is nothing to see, whatever stands there.
  assert.equal(near.cast(v(-3, 1.75, 3), down, 1.5), null);
  group.visible = false;
  assert.notEqual(site.around(place).cast(v(0.6, 1.75, 0.2), down, 1.9), null);
  assert.ok(!site.around(place).cast(v(0.6, 1.75, 0.2), down, 1.9).thing);
});

test("a mark covers exactly its stamp on a flat wall", () => {
  const site = level(),
    count = site.drape(stamp({ point: v(0.1, 1.5, -4) }));
  near(area(site.page, count), 0.08, "area");
  const { uv, normal, position } = site.page;
  for (let i = 0; i < count * 3; i++) {
    assert(uv[i * 2] > -1e-5 && uv[i * 2] < 1 + 1e-5, "u inside the cell");
    near(position[i * 3 + 2], -4, "on the wall");
    near(normal[i * 3 + 2], 1, "lit like the wall");
  }
});

test("a mark stops at an edge and never hangs in the air", () => {
  const site = level(),
    count = site.drape(stamp({ point: v(4, 1.5, -4) }));
  near(area(site.page, count), 0.04, "half of it is off the wall");
  // Across two cells of the grid, no triangle is cut out twice.
  const wide = site.drape(stamp({ point: v(0, 1.5, -4), width: 6 }));
  near(area(site.page, wide), 1.2, "long mark");
});

test("a mark follows a turned and scaled prop", () => {
  const copy = block("oldwood", 1, 1, 0, 0.6, 1.5),
    site = level([copy]);
  const from = v(1, 1, 3),
    hit = site.cast(from, v(0, 0, -1));
  const across = v(0, 1, 0).cross(hit.normal).normalize();
  const count = site.drape(
    stamp({ point: hit.point, normal: hit.normal, across }),
  );
  near(area(site.page, count), 0.08, "area on the box");
});

test("every surface of the levels has a matter", async () => {
  const { FINISHES, SURFACES } = await import("../src/site/surfaces.js");
  const { MATTERS } = await import("../src/content/impacts.js");
  for (const name of [...Object.keys(FINISHES), ...Object.keys(SURFACES)])
    assert(MATTERS[matterOf(name)], name);
  assert.equal(matterOf("paint"), "plaster");
  assert.equal(matterOf("tilefloor"), "ceramic");
});
