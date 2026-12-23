import { REACH } from "./ground.js";
import { clamp } from "../logic.js";

/** Radiance held by a full channel. Stored as a square root: finer in the dark. */
export const GLOW_RANGE = 1.6;
const PERIOD = 1 / 12;

/**
 * What the rooms send back. For every lamp of the level, its light once spread
 * over the walls around it, seen from above: RGB, plus how much sky a place
 * sees in alpha. Only a few lamps shine for real at a time; this one map keeps
 * all the others alive in the distance, flicker included.
 */
export class Glow {
  constructor(plan, ground, lamps, size) {
    const { x1, z1, x2, z2 } = plan.bounds;
    Object.assign(this, { plan, size, x: x1, z: z1 });
    this.cell = Math.max(x2 - x1, z2 - z1) / size;
    this.sum = new Float32Array(size * size * 3);
    this.data = new Uint8Array(size * size * 4);
    this.lamps = lamps;
    this.clock = 0;
    this.refresh(ground);
  }
  /** Tall obstacles changed: light goes where it could not. */
  refresh(ground, around = null) {
    this.stamps = this.lamps.map(({ source }, i) =>
      !around ||
      Math.hypot(source.x - around.x, source.z - around.z) <
        source.reach * 1.2 + REACH
        ? this.stamp(source, ground)
        : this.stamps[i],
    );
    this.openings(ground);
  }
  wallAt(ground, x, z) {
    const { size, cell, data } = ground,
      c = Math.floor((x - ground.x) / cell),
      r = Math.floor((z - ground.z) / cell);
    if (c < 0 || r < 0 || c >= size || r >= size) return 0;
    return (data[(r * size + c) * 4] / 255) * REACH;
  }
  /** Soft visibility of the lamp from a point, walking from wall to wall. */
  sees(ground, x, z, lamp, span) {
    if (span < 0.3) return 1;
    const dx = (lamp.x - x) / span,
      dz = (lamp.z - z) / span;
    let open = 1;
    for (let t = 0.12, i = 0; t < span - 0.15 && i < 24; i++) {
      const d = this.wallAt(ground, x + dx * t, z + dz * t);
      open = Math.min(open, (d * 7) / t);
      if (open < 0.02) return 0;
      t += clamp(d, 0.1, 1.5);
    }
    return open;
  }
  stamp(lamp, ground) {
    const { size, cell } = this,
      reach = Math.min(13, lamp.reach * 1.2);
    const at = (v, origin) =>
      clamp(Math.floor((v - origin) / cell), 0, size - 1);
    const c0 = at(lamp.x - reach, this.x),
      c1 = at(lamp.x + reach, this.x),
      r0 = at(lamp.z - reach, this.z),
      r1 = at(lamp.z + reach, this.z);
    const w = c1 - c0 + 1,
      h = r1 - r0 + 1;
    let values = new Float32Array(w * h);
    for (let r = 0; r < h; r++)
      for (let c = 0; c < w; c++) {
        const x = this.x + (c0 + c + 0.5) * cell,
          z = this.z + (r0 + r + 0.5) * cell;
        const d = Math.hypot(x - lamp.x, z - lamp.z);
        if (d >= reach) continue;
        const fade = 1 - d / reach;
        values[r * w + c] =
          ((0.085 * fade * fade) / (1 + d * d * 0.42)) *
          this.sees(ground, x, z, lamp, d);
      }
    // Two passes of blur: light turns the corners it has just met.
    for (let pass = 0; pass < 2; pass++) {
      const next = new Float32Array(w * h);
      for (let r = 0; r < h; r++)
        for (let c = 0; c < w; c++) {
          let sum = 0,
            weight = 0;
          for (let a = Math.max(0, r - 1); a <= Math.min(h - 1, r + 1); a++)
            for (let b = Math.max(0, c - 1); b <= Math.min(w - 1, c + 1); b++) {
              sum += values[a * w + b];
              weight++;
            }
          next[r * w + c] = sum / weight;
        }
      values = next;
    }
    return { c0, r0, w, h, values };
  }
  /** Share of the sky seen from each place, bled from cell to cell. */
  openings(ground) {
    const { plan, size, cell } = this,
      n = size * size;
    const source = new Float32Array(n),
      open = new Uint8Array(n);
    for (let r = 0; r < size; r++)
      for (let c = 0; c < size; c++) {
        const x = this.x + (c + 0.5) * cell,
          z = this.z + (r + 0.5) * cell,
          room = plan.roomAt(x, z),
          i = r * size + c;
        open[i] = this.wallAt(ground, x, z) > cell * 0.4 ? 1 : 0;
        let sky = room ? (room.sky ?? (room.ceiling ? 0 : 1)) : 1;
        for (const g of room?.gaps || [])
          if (Math.abs(x - g.x) < g.w / 2 && Math.abs(z - g.z) < g.d / 2)
            sky = Math.max(sky, 0.55);
        source[i] = sky;
      }
    let sky = source.slice();
    for (let pass = 0; pass < 14; pass++) {
      const next = sky.slice();
      for (let r = 1; r < size - 1; r++)
        for (let c = 1; c < size - 1; c++) {
          const i = r * size + c;
          if (!open[i]) continue;
          let sum = sky[i],
            weight = 1;
          for (const j of [i - 1, i + 1, i - size, i + size])
            if (open[j]) {
              sum += sky[j];
              weight++;
            }
          // The part each place sees by itself keeps feeding it.
          next[i] = Math.max(source[i] * 0.8, sum / weight);
        }
      sky = next;
    }
    for (let i = 0; i < n; i++)
      this.data[i * 4 + 3] = Math.round(Math.sqrt(clamp(sky[i], 0, 1)) * 255);
  }
  /** Returns true when the map changed. `level(i)`: brightness of lamp i. */
  update(dt, level) {
    this.clock -= dt;
    if (this.clock > 0) return false;
    this.clock = PERIOD;
    const { sum, size, data } = this;
    sum.fill(0);
    this.stamps.forEach(({ c0, r0, w, h, values }, i) => {
      const { power, lamp } = this.lamps[i],
        k = power * level(i);
      if (k < 0.01) return;
      const red = lamp.color.r * k,
        green = lamp.color.g * k,
        blue = lamp.color.b * k;
      for (let r = 0; r < h; r++) {
        let to = ((r0 + r) * size + c0) * 3,
          from = r * w;
        for (let c = 0; c < w; c++, to += 3, from++) {
          const v = values[from];
          if (v === 0) continue;
          sum[to] += v * red;
          sum[to + 1] += v * green;
          sum[to + 2] += v * blue;
        }
      }
    });
    for (let i = 0, from = 0, to = 0; i < size * size; i++, from += 3, to += 4)
      for (let k = 0; k < 3; k++) {
        const v = sum[from + k];
        data[to + k] =
          v <= 0 ? 0 : Math.min(255, Math.sqrt(v / GLOW_RANGE) * 255);
      }
    return true;
  }
  /** Light around a point, for what is not drawn in the level's own space. */
  at(x, z) {
    const { size, cell, data } = this,
      c = clamp(Math.floor((x - this.x) / cell), 0, size - 1),
      r = clamp(Math.floor((z - this.z) / cell), 0, size - 1),
      i = (r * size + c) * 4;
    const read = (k) => (data[i + k] / 255) ** 2;
    return {
      r: read(0) * GLOW_RANGE,
      g: read(1) * GLOW_RANGE,
      b: read(2) * GLOW_RANGE,
      sky: read(3),
    };
  }
}
