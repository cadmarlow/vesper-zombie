import { inside } from "./logic.js";
import { near } from "./ground-squares.js";

// What feet stand on. The ground of a level is flat; heaps of earth, slabs,
// rubble and shrouds raise it by a height map measured on the models
// (scripts/decor/shapes.mjs), and open graves break it. Everybody walks on the
// same ground: the player, the horde and the teammates on both sides of the
// network, from nothing but a position.

/** Side of a square of a height map, and metres per step of its bytes. */
const SQUARE = 0.1,
  STEP = 0.01;
/** Side of the squares that tell which heaps lie around a point. */
const TILE = 3;
/** Metres between two looks along a shot: over bare ground, over a heap. */
const BARE = 0.3,
  CLOSE = 0.06;

const maps = new Map();
/** The bytes of a height map, read once however many times it is placed. */
function readMap(relief) {
  let map = maps.get(relief);
  if (!map) {
    const heights = Uint8Array.from(atob(relief.heights), (c) =>
      c.charCodeAt(0),
    );
    const peak = STEP * heights.reduce((a, b) => Math.max(a, b), 0);
    map = { ...relief, heights, peak, d: heights.length / relief.w };
    maps.set(relief, map);
  }
  return map;
}

/** Height of a map at a point of its own frame, 0 outside of it. */
function heightIn({ x: x1, z: z1, w, d, heights }, x, z) {
  const u = (x - x1) / SQUARE,
    v = (z - z1) / SQUARE,
    i = Math.floor(u),
    j = Math.floor(v);
  if (i < -1 || j < -1 || i >= w || j >= d) return 0;
  const at = (a, b) =>
    a < 0 || b < 0 || a >= w || b >= d ? 0 : heights[b * w + a];
  const s = u - i,
    t = v - j;
  return (
    STEP *
    ((at(i, j) * (1 - s) + at(i + 1, j) * s) * (1 - t) +
      (at(i, j + 1) * (1 - s) + at(i + 1, j + 1) * s) * t)
  );
}

/** Where a point of the world lies in the frame of something turned by `yaw`. */
function within({ x, z, c, s }, px, pz) {
  const dx = px - x,
    dz = pz - z;
  return [dx * c - dz * s, dx * s + dz * c];
}

export class Ground {
  /**
   * `reliefs`: `{x, y, z, yaw, scale, map}`; `pits`: `{x, z, yaw, w, d,
   * depth}`.
   */
  constructor({ reliefs = [], pits = [] } = {}) {
    this.tiles = new Map();
    this.heaps = [];
    /** Nothing rises higher. */
    this.peak = 0;
    this.pits = pits.map((pit, index) => ({
      ...pit,
      index,
      c: Math.cos(pit.yaw),
      s: Math.sin(pit.yaw),
    }));
    for (const { map: relief, scale = 1, yaw = 0, ...rest } of reliefs) {
      const map = readMap(relief);
      const heap = {
        ...rest,
        scale,
        map,
        c: Math.cos(yaw),
        s: Math.sin(yaw),
      };
      this.peak = Math.max(this.peak, heap.y + map.peak * scale);
      const reach =
        scale *
        Math.max(
          Math.hypot(map.x, map.z),
          Math.hypot(map.x + map.w * SQUARE, map.z),
          Math.hypot(map.x, map.z + map.d * SQUARE),
          Math.hypot(map.x + map.w * SQUARE, map.z + map.d * SQUARE),
        );
      this.heaps.push({ x: heap.x, z: heap.z, reach });
      const tile = (v) => Math.floor(v / TILE);
      for (let r = tile(heap.z - reach); r <= tile(heap.z + reach); r++)
        for (let c = tile(heap.x - reach); c <= tile(heap.x + reach); c++) {
          const key = r * 4096 + c;
          if (!this.tiles.has(key)) this.tiles.set(key, []);
          this.tiles.get(key).push(heap);
        }
    }
  }
  heapsAt(x, z) {
    return this.tiles.get(Math.floor(z / TILE) * 4096 + Math.floor(x / TILE));
  }
  /** Height of the ground at a point; open graves are not looked at. */
  height(x, z) {
    const heaps = this.heapsAt(x, z);
    let height = 0;
    if (heaps)
      for (const heap of heaps) {
        const [u, v] = within(heap, x, z);
        const h =
          heightIn(heap.map, u / heap.scale, v / heap.scale) * heap.scale;
        if (h > 0) height = Math.max(height, h + heap.y);
      }
    return height;
  }
  /**
   * Metres that a shot goes before the ground stops it: the flat of the level,
   * the side of a heap, or what closes an open grave. `most` when it is never
   * reached.
   */
  until(from, way, most) {
    if (way.y > -1e-3) return most;
    const flat = -from.y / way.y,
      end = Math.min(flat, most),
      run = Math.hypot(way.x, way.z);
    for (let t = Math.max(0, (this.peak - from.y) / way.y); t < end;) {
      const x = from.x + way.x * t,
        z = from.z + way.z * t,
        heaps = this.heapsAt(x, z);
      if (heaps && this.height(x, z) > from.y + way.y * t) return t;
      t += (heaps ? CLOSE : BARE) / Math.max(run, -way.y);
    }
    if (flat > most) return most;
    const x = from.x + way.x * flat,
      z = from.z + way.z * flat,
      pit = this.pitAt(x, z);
    if (!pit) return flat;
    // Down the hole: its bottom, or the first of its walls.
    const [u, v] = within(pit, x, z),
      along = [way.x * pit.c - way.z * pit.s, way.x * pit.s + way.z * pit.c];
    let deeper = pit.depth / -way.y;
    for (const [at, speed, half] of [
      [u, along[0], pit.w / 2],
      [v, along[1], pit.d / 2],
    ])
      if (Math.abs(speed) > 1e-6)
        deeper = Math.min(deeper, (Math.sign(speed) * half - at) / speed);
    return Math.min(most, flat + deeper);
  }
  /** Where something that falls comes to rest, down a grave if there is one. */
  floor(x, z) {
    const pit = this.pitAt(x, z);
    return pit ? -pit.depth : this.height(x, z);
  }
  /** The open grave under a point; `margin` widens its mouth. */
  pitAt(x, z, margin = 0) {
    for (const pit of this.pits) {
      if (Math.abs(x - pit.x) > 2.5 || Math.abs(z - pit.z) > 2.5) continue;
      const [u, v] = within(pit, x, z);
      if (Math.abs(u) < pit.w / 2 + margin && Math.abs(v) < pit.d / 2 + margin)
        return pit;
    }
    return null;
  }
}

/** A ground with nothing on it: tests, and worlds without a plan. */
export const FLAT = new Ground();

/** Height of the ground under a body on its feet, eased over steps and slabs. */
export function levelUnder(body, ground, { x, z }, dt) {
  const under = ground.height(x, z);
  body.level =
    body.level === undefined
      ? under
      : body.level + (under - body.level) * (1 - Math.exp(-13 * dt));
  return body.level;
}

/**
 * Highest thing to stand on at a point, among those no higher than `reach`:
 * the ground, or the flat top of an obstacle.
 */
export function footholdAt(ground, obstacles, x, z, reach, margin = 0.2) {
  let height = ground.height(x, z),
    top = null;
  for (const o of near(obstacles, x, z, margin)) {
    if (o.pit || o.h <= height || o.h > reach || !inside(x, z, o, margin))
      continue;
    height = o.h;
    top = o;
  }
  return { height, top };
}
