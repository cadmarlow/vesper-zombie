import { FLAT } from "../ground.js";
import { clamp } from "../logic.js";

/** Metres encoded by a full red channel. */
export const REACH = 3;
const smooth = (a, b, v) => {
  const t = clamp((v - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};

function lattice(random, n = 64) {
  const values = Float32Array.from({ length: n * n }, () => random());
  return (x, y) => {
    const i = Math.floor(x),
      j = Math.floor(y),
      u = smooth(0, 1, x - i),
      v = smooth(0, 1, y - j);
    const at = (a, b) => values[(((b % n) + n) % n) * n + (((a % n) + n) % n)];
    return (
      (at(i, j) * (1 - u) + at(i + 1, j) * u) * (1 - v) +
      (at(i, j + 1) * (1 - u) + at(i + 1, j + 1) * u) * v
    );
  };
}

const TALL = 2.2,
  CONTACT = 0.6;
/** Dirt and shade at this distance from what touches the ground. */
const contact = (distance) => Math.round((1 - smooth(0, 0.46, distance)) * 255);

/** Shortest distance to a set of solids, over a window of the map. */
function distances(map, solids, [c0, r0, c1, r1]) {
  const { cell, x: ox, z: oz } = map,
    columns = c1 - c0 + 1,
    rows = r1 - r0 + 1;
  const far = new Float32Array(columns * rows).fill(REACH),
    near = new Float32Array(columns * rows).fill(CONTACT);
  const spread = (field, { x, z, w, d }, range) => {
    const a = Math.max(c0, Math.floor((x - w / 2 - range - ox) / cell)),
      b = Math.min(c1, Math.ceil((x + w / 2 + range - ox) / cell)),
      top = Math.max(r0, Math.floor((z - d / 2 - range - oz) / cell)),
      low = Math.min(r1, Math.ceil((z + d / 2 + range - oz) / cell));
    for (let r = top; r <= low; r++) {
      const dz = Math.max(0, Math.abs(oz + (r + 0.5) * cell - z) - d / 2);
      for (let c = a; c <= b; c++) {
        const dx = Math.max(0, Math.abs(ox + (c + 0.5) * cell - x) - w / 2);
        const i = (r - r0) * columns + c - c0,
          distance =
            dz === 0 ? dx : dx === 0 ? dz : Math.sqrt(dx * dx + dz * dz);
        if (distance < field[i]) field[i] = distance;
      }
    }
  };
  for (const solid of solids) {
    if (solid.unseen || solid.active === false) continue;
    // The lamps of a machine stand inside its footprint.
    if (solid.h >= TALL && !solid.machine) spread(far, solid, REACH);
    spread(near, solid, CONTACT);
  }
  for (let r = r0; r <= r1; r++)
    for (let c = c0; c <= c1; c++) {
      const i = (r - r0) * columns + c - c0,
        at = (r * map.size + c) * 4;
      map.data[at] = Math.round((far[i] / REACH) * 255);
      map.data[at + 2] = Math.max(contact(near[i]), map.heaped[at / 4]);
    }
}

/** What lies on the floor and raises it by this much gathers dirt too. */
const HEAPED = 0.03;
/**
 * Contact of everything feet walk over: heaps, slabs, shrouds. None of it ever
 * moves.
 */
function heapedOn({ cell, size, x: x1, z: z1 }, ground) {
  const field = new Uint8Array(size * size),
    around = Math.ceil(CONTACT / cell),
    side = 2 * around + 1;
  const spot = Uint8Array.from({ length: side * side }, (_, i) =>
    contact(
      Math.hypot((i % side) - around, Math.floor(i / side) - around) * cell,
    ),
  );
  const within = (v) => clamp(v, around, size - 1 - around);
  for (const { x, z, reach } of ground.heaps) {
    const c0 = within(Math.floor((x - reach - x1) / cell) - 1),
      r0 = within(Math.floor((z - reach - z1) / cell) - 1),
      c1 = within(Math.ceil((x + reach - x1) / cell) + 1),
      r1 = within(Math.ceil((z + reach - z1) / cell) + 1),
      n = c1 - c0 + 1;
    const raised = new Uint8Array(n * (r1 - r0 + 1));
    for (let r = r0, i = 0; r <= r1; r++)
      for (let c = c0; c <= c1; c++, i++)
        raised[i] =
          ground.height(x1 + (c + 0.5) * cell, z1 + (r + 0.5) * cell) > HEAPED;
    for (let i = 0; i < raised.length; i++) {
      // Its outline is enough: the rest hides the floor.
      if (!raised[i]) continue;
      if (raised[i - 1] && raised[i + 1] && raised[i - n] && raised[i + n])
        continue;
      const first =
        (r0 + Math.floor(i / n) - around) * size + c0 + (i % n) - around;
      for (let v = 0, k = 0; v < side; v++)
        for (let u = 0; u < side; u++, k++) {
          const at = first + v * size + u;
          if (spot[k] > field[at]) field[at] = spot[k];
        }
    }
  }
  return field;
}

/**
 * The level seen from above, a square of `size` texels. Every surface asks
 * it where it stands:
 *   R distance to the nearest tall obstacle (walls, piers), 0 to REACH metres:
 *     lamps march through it to cast shadows, corners darken with it
 *   G standing water, 0.5 at the shore
 *   B contact: dirt and shade along walls, under furniture, around heaps
 *   A soaked or burnt ground, painted by the plan
 */
export function groundMap(plan, size, ground = FLAT) {
  const { x1, z1, x2, z2 } = plan.bounds;
  const cell = Math.max(x2 - x1, z2 - z1) / size;
  const map = {
    data: new Uint8Array(size * size * 4),
    size,
    cell,
    x: x1,
    z: z1,
  };
  map.heaped = heapedOn(map, ground);
  distances(map, plan.solids, [0, 0, size - 1, size - 1]);
  const noise = lattice(plan.random);
  const blot = (channel, { x, z, rx, rz, depth }) => {
    const c0 = Math.max(0, Math.floor((x - rx * 1.7 - x1) / cell)),
      c1 = Math.min(size - 1, Math.ceil((x + rx * 1.7 - x1) / cell)),
      r0 = Math.max(0, Math.floor((z - rz * 1.7 - z1) / cell)),
      r1 = Math.min(size - 1, Math.ceil((z + rz * 1.7 - z1) / cell));
    for (let r = r0; r <= r1; r++)
      for (let c = c0; c <= c1; c++) {
        const px = x1 + (c + 0.5) * cell,
          pz = z1 + (r + 0.5) * cell;
        const ragged =
          (noise(px * 1.1, pz * 1.1) - 0.5) * 0.7 +
          (noise(px * 3.7 + 9, pz * 3.7) - 0.5) * 0.35;
        const level =
          (1 - Math.hypot((px - x) / rx, (pz - z) / rz) - ragged) * depth;
        const i = (r * size + c) * 4 + channel;
        map.data[i] = Math.max(
          map.data[i],
          Math.round(clamp(0.5 + level * 0.5, 0, 1) * 255),
        );
      }
  };
  for (const pool of plan.pools) blot(1, pool);
  for (const patch of plan.stains) blot(3, patch);
  return map;
}

/** Redraws the map around a solid that came or went: a door, a shutter. */
export function refreshGround(map, solids, { x, z, w, d }) {
  const { cell, size } = map,
    at = (v, origin) => clamp(Math.floor((v - origin) / cell), 0, size - 1);
  distances(map, solids, [
    at(x - w / 2 - REACH, map.x),
    at(z - d / 2 - REACH, map.z),
    at(x + w / 2 + REACH, map.x),
    at(z + d / 2 + REACH, map.z),
  ]);
}
