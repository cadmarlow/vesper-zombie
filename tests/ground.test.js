import assert from "node:assert/strict";
import test from "node:test";
import { GRAVE } from "../src/content/graves.js";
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
