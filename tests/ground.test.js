import assert from "node:assert/strict";
import test from "node:test";
import { GRAVE } from "../src/content/graves.js";
import { FLAT, Ground, levelUnder } from "../src/ground.js";
import { abbeyPlan } from "../src/maps/abbey/plan.js";
import { Shell } from "../src/site/shell.js";

const near = (a, b, slack = 1e-6) =>
  assert.ok(Math.abs(a - b) <= slack, `${a} is not ${b} (± ${slack})`);

test("the churchyard is closed everywhere but over its graves", () => {
  const plan = abbeyPlan(),
    shell = new Shell(plan);
  for (const room of plan.rooms.filter((r) => r.terrain)) {
    const inside = (x, z) =>
      x >= room.x1 - 1e-6 &&
      x <= room.x2 + 1e-6 &&
      z >= room.z1 - 1e-6 &&
      z <= room.z2 + 1e-6;
    let area = 0;
    for (const sheet of shell.sheets.values()) {
      if (sheet.finish !== room.terrain) continue;
      const p = sheet.position,
        at = (i) => [p[i * 3], p[i * 3 + 2]];
      for (let t = 0; t < sheet.index.length; t += 3) {
        const [a, b, c] = [0, 1, 2].map((k) => at(sheet.index[t + k]));
        if (![a, b, c].every(([x, z]) => inside(x, z))) continue;
        const turn =
          (b[1] - a[1]) * (c[0] - a[0]) - (b[0] - a[0]) * (c[1] - a[1]);
        assert.ok(turn > -1e-9, "every triangle of the ground looks up");
        area += turn / 2;
      }
    }
    const holes = plan.pits.filter((pit) => inside(pit.x, pit.z));
    const whole = (room.x2 - room.x1) * (room.z2 - room.z1);
    // Neither a slit beside a grave, nor two layers of ground.
    near(area, whole - holes.length * GRAVE[0] * GRAVE[1], 0.002);
  }
});

/** A heap one metre and a half wide, `peak` metres high, placed twice. */
function heaps(peak) {
  const w = 16,
    heights = [];
  for (let j = 0; j < w; j++)
    for (let i = 0; i < w; i++) {
      const far = Math.hypot(i - 7.5, j - 7.5) / 7.5;
      heights.push(Math.round(Math.max(0, 1 - far * far) * peak * 100));
    }
  const map = {
    x: -0.75,
    z: -0.75,
    w,
    heights: btoa(String.fromCharCode(...heights)),
  };
  return [
    { x: 4, y: 0, z: 0, map },
    { x: -4, y: 0, z: 0, yaw: 1, scale: 2, map },
  ];
}

test("a heap raises the ground under whoever stands on it", () => {
  const ground = new Ground({ reliefs: heaps(0.4) });
  near(ground.height(4, 0), 0.4, 0.02);
  near(ground.height(-4, 0), 0.8, 0.04);
  assert.equal(ground.height(5.2, 0), 0);
  assert.ok(ground.height(-5.2, 0) > 0, "twice as wide");
  assert.equal(FLAT.height(4, 0), 0);
  // A body goes up it smoothly.
  const body = {};
  levelUnder(body, ground, { x: 6, z: 0 }, 1 / 60);
  assert.equal(body.level, 0);
  const first = levelUnder(body, ground, { x: 4, z: 0 }, 1 / 60);
  assert.ok(first > 0 && first < 0.2);
  for (let i = 0; i < 60; i++) levelUnder(body, ground, { x: 4, z: 0 }, 1 / 60);
  near(body.level, 0.4, 0.02);
});

test("a shot stops on a heap, on the flat, or at the bottom of a grave", () => {
  const pit = { x: 0, z: 5, yaw: 0.3, w: 1, d: 2.1, depth: 1.95 },
    ground = new Ground({ reliefs: heaps(0.4), pits: [pit] });
  const shot = (from, to, most = 90) => {
    const way = to.map((v, i) => v - from[i]),
      length = Math.hypot(...way);
    const [x, y, z] = way.map((v) => v / length);
    const t = ground.until(
      { x: from[0], y: from[1], z: from[2] },
      { x, y, z },
      most,
    );
    return [from[0] + x * t, from[1] + y * t, from[2] + z * t];
  };
  near(shot([0, 1.7, 0], [0, 0, -6])[1], 0);
  assert.equal(
    ground.until({ x: 0, y: 1.7, z: 0 }, { x: 0, y: 0.2, z: 1 }, 7),
    7,
  );
  // Aimed behind the heap, it goes into it.
  const heap = shot([0, 1.7, 0], [5.1, 0, 0]);
  assert.ok(heap[1] > 0.1 && heap[0] < 5, `${heap}`);
  near(heap[1], ground.height(heap[0], heap[2]), 0.06);
  // Down the hole, straight and slantwise.
  near(shot([0, 1.7, 5], [0, 0, 5])[1], -1.95);
  const wall = shot([0, 1.7, 3], [0, 0, 4.6]);
  assert.ok(wall[1] < -0.3 && wall[1] >= -1.95, `${wall}`);
  assert.ok(ground.pitAt(wall[0], wall[2], 0.01));
  assert.equal(shot([0, 1.7, 5], [0, 0, 5], 2)[1].toFixed(2), "-0.30");
});
