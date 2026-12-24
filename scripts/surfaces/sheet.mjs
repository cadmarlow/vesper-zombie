// A sheet is a raster that wraps on both axes and has a real size. Every length
// of a recipe is in millimetres, so a draft and a final build look the same.
// An open sheet (a decal) cuts strokes and stamps at its border instead.
const TAU = Math.PI * 2;

export function random(seed) {
  let a = Math.imul(seed + 1, 0x9e3779b1) >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
// Stable random number of a cell: same id and channel, same value.
export function hash(id, channel = 0) {
  let h =
    Math.imul(id + 0x3c6ef372, 0x85ebca6b) ^
    Math.imul(channel + 11, 0xc2b2ae35);
  h = Math.imul(h ^ (h >>> 15), 0x27d4eb2f);
  h = Math.imul(h ^ (h >>> 13), 0x165667b1);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
export const clamp = (x, a = 0, b = 1) => (x < a ? a : x > b ? b : x);
export const mix = (a, b, t) => a + (b - a) * t;
export const step = (a, b, x) => {
  const t = clamp((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};

// Integer rotations keep a lattice periodic while hiding its axes.
const TURNS = [
  [1, 0],
  [2, 1],
  [1, -2],
  [3, 2],
  [2, -3],
];

export class Sheet {
  constructor(width, metres, ratio = 1, open = false) {
    this.open = open;
    this.w = width;
    this.h = Math.round(width * ratio);
    this.n = this.w * this.h;
    this.metres = metres;
    this.mm = width / (metres * 1000); // pixels per millimetre
  }

  field(value = 0) {
    const f = new Float32Array(this.n);
    if (typeof value === "function") {
      for (let y = 0, i = 0; y < this.h; y++)
        for (let x = 0; x < this.w; x++, i++) f[i] = value(i, x, y);
    } else if (value) f.fill(value);
    return f;
  }

  // ------------------------------------------------------------------- noise
  perlin(cx, cy, seed, turn, out, amp = 1, ridge = false) {
    const { w, h } = this,
      [a, b] = turn;
    const r = random(seed);
    const count = cx * cy;
    const gx = new Float32Array(count),
      gy = new Float32Array(count);
    for (let i = 0; i < count; i++) {
      const t = r() * TAU;
      gx[i] = Math.cos(t) * 1.45;
      gy[i] = Math.sin(t) * 1.45;
    }
    const bias = Math.abs(a) + Math.abs(b) + 1;
    const ou = (r() + bias) * cx,
      ov = (r() + bias) * cy;
    const du = (cx * a) / w,
      dv = (-cy * b) / w;
    for (let y = 0, i = 0; y < h; y++) {
      let u = ou + (cx * b * y) / h,
        v = ov + (cy * a * y) / h;
      for (let x = 0; x < w; x++, i++, u += du, v += dv) {
        const iu = u | 0,
          iv = v | 0,
          fu = u - iu,
          fv = v - iv;
        const i0 = iu % cx,
          i1 = i0 + 1 === cx ? 0 : i0 + 1;
        const j = iv % cy,
          j0 = j * cx,
          j1 = j + 1 === cy ? 0 : j0 + cx;
        const su = fu * fu * fu * (fu * (fu * 6 - 15) + 10),
          sv = fv * fv * fv * (fv * (fv * 6 - 15) + 10);
        const gu = fu - 1,
          gv = fv - 1;
        const p = gx[j0 + i0] * fu + gy[j0 + i0] * fv,
          q = gx[j0 + i1] * gu + gy[j0 + i1] * fv,
          s = gx[j1 + i0] * fu + gy[j1 + i0] * gv,
          t = gx[j1 + i1] * gu + gy[j1 + i1] * gv;
        const m = p + (q - p) * su,
          k = m + (s + (t - s) * su - m) * sv;
        out[i] += amp * (ridge ? 0.55 - 2.2 * Math.abs(k) : k);
      }
    }
    return out;
  }

  // Fractal noise, about -1..1. `size` is the largest feature in millimetres;
  // `stretch` [x, y] elongates it (streaks), `ridge` folds it into creases.
  fbm(
    size,
    { octaves = 6, gain = 0.5, seed = 1, stretch = null, ridge = false } = {},
  ) {
    const out = new Float32Array(this.n);
    const [sx, sy] = stretch ?? [1, 1];
    let amp = 1,
      norm = 0;
    for (let o = 0; o < octaves; o++) {
      const f = 2 ** o;
      const nx = (this.w * f) / (size * sx * this.mm),
        ny = (this.h * f) / (size * sy * this.mm);
      // Octaves finer than the pixels only add noise, but one must remain.
      if (o && nx > this.w * 0.6 && ny > this.h * 0.6) break;
      const turn =
        stretch || Math.min(nx, ny) < 5
          ? TURNS[0]
          : TURNS[(o + seed) % TURNS.length];
      const m = Math.hypot(...turn);
      const cx = Math.max(1, Math.min(Math.round(nx / m), this.w >> 1)),
        cy = Math.max(1, Math.min(Math.round(ny / m), this.h >> 1));
      this.perlin(cx, cy, seed * 131 + o * 17, turn, out, amp, ridge);
      norm += amp * amp;
      amp *= gain;
    }
    const k = 1 / Math.sqrt(norm);
    for (let i = 0; i < out.length; i++) out[i] *= k;
    return out;
  }

  // Uncorrelated grain, one value per pixel.
  grain(seed) {
    const r = random(seed);
    return this.field(() => r() * 2 - 1);
  }

  // Jittered cells: distance to the seed and to the border (mm), cell index.
  cells(size, { seed = 1, jitter = 0.9, stretch = [1, 1], warp = null } = {}) {
    const { w, h, mm } = this;
    const cx = Math.max(3, Math.round(w / (size * stretch[0] * mm))),
      cy = Math.max(3, Math.round(h / (size * stretch[1] * mm)));
    const r = random(seed);
    const count = cx * cy,
      px = new Float32Array(count),
      py = new Float32Array(count);
    for (let i = 0; i < count; i++) {
      px[i] = 0.5 + (r() - 0.5) * jitter;
      py[i] = 0.5 + (r() - 0.5) * jitter;
    }
    const near = new Float32Array(this.n),
      edge = new Float32Array(this.n),
      id = new Int32Array(this.n);
    const sx = w / cx / mm,
      sy = h / cy / mm; // cell size in mm
    for (let y = 0, i = 0; y < h; y++)
      for (let x = 0; x < w; x++, i++) {
        const u = (((warp ? x + warp[0][i] : x) / w) * cx + cx * 4) % cx,
          v = (((warp ? y + warp[1][i] : y) / h) * cy + cy * 4) % cy;
        const iu = u | 0,
          iv = v | 0;
        let best = 1e9,
          bx = 0,
          by = 0,
          bi = 0,
          bu = 0,
          bv = 0;
        for (let dv = -1; dv <= 1; dv++)
          for (let du = -1; du <= 1; du++) {
            const k = ((iv + dv + cy) % cy) * cx + ((iu + du + cx) % cx);
            const ex = (iu + du + px[k] - u) * sx,
              ey = (iv + dv + py[k] - v) * sy,
              d = ex * ex + ey * ey;
            if (d < best) {
              best = d;
              bx = ex;
              by = ey;
              bi = k;
              bu = du;
              bv = dv;
            }
          }
        let border = 1e9;
        for (let dv = bv - 2; dv <= bv + 2; dv++)
          for (let du = bu - 2; du <= bu + 2; du++) {
            if (du === bu && dv === bv) continue;
            const k =
              ((iv + dv + cy * 2) % cy) * cx + ((iu + du + cx * 2) % cx);
            const ex = (iu + du + px[k] - u) * sx,
              ey = (iv + dv + py[k] - v) * sy;
            const nx = ex - bx,
              ny = ey - by,
              l = nx * nx + ny * ny;
            if (l < 1e-6) continue;
            const d =
              ((bx + ex) * 0.5 * nx + (by + ey) * 0.5 * ny) / Math.sqrt(l);
            if (d < border) border = d;
          }
        near[i] = Math.sqrt(best);
        edge[i] = border;
        id[i] = bi;
      }
    return { near, edge, id, count };
  }

  // Laid tiles, never quite straight. For each pixel: tile index, position
  // from the tile's centre in its own frame (mm) and distance to its border
  // (mm, negative in the joint).
  tiling(nx, ny, { gap = 3, shift = 0.5, turn = 0.002, seed = 1 } = {}) {
    const { w, h, mm } = this;
    const sx = w / nx,
      sy = h / ny,
      halfX = sx / mm / 2 - gap / 2,
      halfY = sy / mm / 2 - gap / 2;
    const id = new Int32Array(this.n),
      u = new Float32Array(this.n),
      v = new Float32Array(this.n),
      edge = new Float32Array(this.n);
    for (let y = 0, i = 0; y < h; y++)
      for (let x = 0; x < w; x++, i++) {
        const tx = Math.min(nx - 1, Math.floor((x + 0.5) / sx)),
          ty = Math.min(ny - 1, Math.floor((y + 0.5) / sy)),
          k = ty * nx + tx;
        const a = (hash(k + seed * 997, 1) - 0.5) * 2 * turn;
        const dx =
            (x + 0.5 - (tx + 0.5) * sx) / mm -
            (hash(k + seed * 997, 2) - 0.5) * 2 * shift,
          dy =
            (y + 0.5 - (ty + 0.5) * sy) / mm -
            (hash(k + seed * 997, 3) - 0.5) * 2 * shift;
        id[i] = k;
        u[i] = dx + dy * a;
        v[i] = dy - dx * a;
        edge[i] = Math.min(halfX - Math.abs(u[i]), halfY - Math.abs(v[i]));
      }
    return { id, u, v, edge, count: nx * ny };
  }

  // Shrinkage cracks: plates split again and again across their long side, so
  // cracks meet in T junctions like in dried paint, varnish or mud. `size` is
  // the mean plate; `finer` shrinks it locally (1 = nominal size).
  fracture(
    size,
    { seed = 1, wobble = 0.18, first = 5, spread = 0.8, finer = null } = {},
  ) {
    const { w, h, mm, n } = this;
    const amount = size * mm * wobble * 2;
    const [sx, sy] = [71, 72].map((k) =>
      this.fbm(size * 2.2, { octaves: 5, seed: seed + k, gain: 0.55 }).map(
        (v) => v * amount,
      ),
    );
    const start = this.cells(size * first, {
      seed,
      jitter: 0.95,
      warp: [sx, sy],
    });
    // Unwrapped position of every pixel relative to its first plate.
    const ax = new Float32Array(start.count),
      ay = new Float32Array(start.count),
      seen = new Uint8Array(start.count);
    const ux = new Float32Array(n),
      uy = new Float32Array(n);
    for (let y = 0, i = 0; y < h; y++)
      for (let x = 0; x < w; x++, i++) {
        const k = start.id[i];
        if (!seen[k]) {
          seen[k] = 1;
          ax[k] = x;
          ay[k] = y;
        }
        let dx = x - ax[k],
          dy = y - ay[k];
        if (dx > w / 2) dx -= w;
        else if (dx < -w / 2) dx += w;
        if (dy > h / 2) dy -= h;
        else if (dy < -h / 2) dy += h;
        ux[i] = dx + sx[i];
        uy[i] = dy + sy[i];
      }
    const id = Int32Array.from(start.id);
    let count = start.count;
    const r = random(seed + 5);
    const goal = (size * mm) ** 2,
      most = 400000;
    const mass = new Float64Array(6 * most);
    const nx = new Float32Array(most),
      ny = new Float32Array(most),
      off = new Float32Array(most),
      child = new Int32Array(most),
      parent = new Int32Array(most).fill(-1),
      want = new Float32Array(most),
      size0 = new Float32Array(most).fill(Infinity);
    for (let k = 0; k < count; k++)
      want[k] = Math.exp((r() - 0.5) * 2 * spread);
    for (let level = 0; level < 14; level++) {
      mass.fill(0, 0, count * 6);
      for (let i = 0; i < n; i++) {
        const k = id[i] * 6,
          x = ux[i],
          y = uy[i];
        mass[k]++;
        mass[k + 1] += x;
        mass[k + 2] += y;
        mass[k + 3] += x * x;
        mass[k + 4] += y * y;
        mass[k + 5] += x * y;
      }
      const local = new Float32Array(count).fill(1);
      if (finer) {
        const sum = new Float64Array(count);
        for (let i = 0; i < n; i++) sum[id[i]] += finer[i];
        for (let k = 0; k < count; k++)
          local[k] = sum[k] / Math.max(1, mass[k * 6]);
      }
      let born = count;
      for (let k = 0; k < count; k++) {
        const o = k * 6,
          m = mass[o];
        child[k] = -1;
        if (
          m < 12 ||
          m < goal * want[k] * local[k] * local[k] ||
          born >= most - 1
        )
          continue;
        const mx = mass[o + 1] / m,
          my = mass[o + 2] / m;
        const xx = mass[o + 3] / m - mx * mx,
          yy = mass[o + 4] / m - my * my,
          xy = mass[o + 5] / m - mx * my;
        const t = 0.5 * Math.atan2(2 * xy, xx - yy) + (r() - 0.5) * 0.7;
        const c = Math.cos(t),
          s = Math.sin(t);
        const sd = Math.sqrt(
          Math.max(1, xx * c * c + yy * s * s + 2 * xy * s * c),
        );
        nx[k] = c;
        ny[k] = s;
        off[k] = mx * c + my * s + (r() - 0.5) * sd * 1.1;
        child[k] = born;
        parent[born] = k;
        size0[born] = m;
        want[born] = want[k] * Math.exp((r() - 0.5) * spread);
        want[k] *= Math.exp((r() - 0.5) * spread);
        born++;
      }
      if (born === count) break;
      for (let i = 0; i < n; i++) {
        const k = id[i];
        if (child[k] >= 0 && ux[i] * nx[k] + uy[i] * ny[k] > off[k])
          id[i] = child[k];
      }
      count = born;
    }
    // The first cracks opened when the plates were still large: they are the
    // widest. A plate born later than its neighbour split from its ancestor.
    const all = this.borders(id),
      old = new Uint8Array(n);
    for (let y = 0, i = 0; y < h; y++)
      for (let x = 0; x < w; x++, i++) {
        if (!all[i]) continue;
        for (const o of [
          x + 1 === w ? i - x : i + 1,
          y + 1 === h ? i - y * w : i + w,
        ]) {
          let a = id[i],
            b = id[o],
            whole = Infinity;
          while (a !== b) {
            if (a < b) [a, b] = [b, a];
            whole = size0[a];
            if (parent[a] < 0) break;
            a = parent[a];
          }
          if (a !== b || whole > goal * 14) if (id[i] !== id[o]) old[i] = 1;
        }
      }
    return {
      id,
      count,
      edge: this.scale(this.distance(all), 1 / mm),
      major: this.scale(this.distance(old), 1 / mm),
    };
  }

  borders(id) {
    const { w, h } = this,
      mask = new Uint8Array(this.n);
    for (let y = 0, i = 0; y < h; y++) {
      const down = y + 1 === h ? -y * w : w;
      for (let x = 0; x < w; x++, i++) {
        const right = x + 1 === w ? i - x : i + 1;
        if (id[i] !== id[right] || id[i] !== id[i + down]) mask[i] = 1;
      }
    }
    return mask;
  }

  // ------------------------------------------------------------------ fields
  scale(f, k) {
    for (let i = 0; i < f.length; i++) f[i] *= k;
    return f;
  }

  // Share of the sheet below each value: a threshold becomes a coverage.
  rank(f) {
    let lo = Infinity,
      hi = -Infinity;
    for (let i = 0; i < f.length; i++) {
      if (f[i] < lo) lo = f[i];
      if (f[i] > hi) hi = f[i];
    }
    const bins = 8192,
      k = (bins - 1) / Math.max(1e-9, hi - lo),
      sum = new Float64Array(bins + 1);
    for (let i = 0; i < f.length; i++) sum[((f[i] - lo) * k) | 0]++;
    let total = 0;
    for (let b = 0; b <= bins; b++) {
      const c = sum[b];
      sum[b] = total / f.length;
      total += c;
    }
    const out = new Float32Array(f.length);
    for (let i = 0; i < f.length; i++) {
      const t = (f[i] - lo) * k,
        b = t | 0;
      out[i] = sum[b] + (sum[b + 1] - sum[b]) * (t - b);
    }
    return out;
  }

  blur(f, size) {
    const sigma = size * this.mm;
    if (sigma < 0.25) return Float32Array.from(f);
    if (sigma < 1.6) return this.#gauss(f, sigma);
    const r = (Math.sqrt(4 * sigma * sigma + 1) - 1) / 2;
    let a = f;
    for (let k = 0; k < 3; k++) a = this.#boxY(this.#boxX(a, r), r);
    return a;
  }

  // Blur with a different reach on each axis: brushing, wiping, water runs.
  smear(f, sizeX, sizeY) {
    const radius = (s) => (Math.sqrt(4 * (s * this.mm) ** 2 + 1) - 1) / 2;
    let a = f;
    for (let k = 0; k < 3; k++) {
      if (sizeX * this.mm > 0.3) a = this.#boxX(a, radius(sizeX));
      if (sizeY * this.mm > 0.3) a = this.#boxY(a, radius(sizeY));
    }
    return a === f ? Float32Array.from(f) : a;
  }

  #gauss(f, sigma) {
    const { w, h } = this,
      r = Math.ceil(sigma * 3),
      kernel = [];
    let sum = 0;
    for (let i = -r; i <= r; i++)
      sum += kernel[i + r] = Math.exp((-i * i) / (2 * sigma * sigma));
    const t = new Float32Array(this.n),
      out = new Float32Array(this.n);
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++) {
        let v = 0;
        for (let k = -r; k <= r; k++)
          v += f[y * w + ((x + k + w) % w)] * kernel[k + r];
        t[y * w + x] = v / sum;
      }
    for (let y = 0; y < h; y++)
      for (let k = -r; k <= r; k++) {
        const row = ((y + k + h) % h) * w,
          m = kernel[k + r] / sum;
        for (let x = 0; x < w; x++) out[y * w + x] += t[row + x] * m;
      }
    return out;
  }

  #boxX(f, radius) {
    const { w, h } = this,
      out = new Float32Array(this.n);
    const r = Math.min(radius, w / 2 - 2),
      R = Math.floor(r),
      a = r - R,
      k = 1 / (2 * r + 1);
    for (let y = 0; y < h; y++) {
      const o = y * w;
      let sum = 0;
      for (let x = -R; x <= R; x++) sum += f[o + ((x + w) % w)];
      for (let x = 0; x < w; x++) {
        const l = x - R - 1,
          q = x + R + 1;
        const fl = f[o + (l < 0 ? l + w : l)],
          fr = f[o + (q >= w ? q - w : q)];
        out[o + x] = (sum + a * (fl + fr)) * k;
        const drop = x - R;
        sum += fr - f[o + (drop < 0 ? drop + w : drop)];
      }
    }
    return out;
  }

  #boxY(f, radius) {
    const { w, h } = this,
      out = new Float32Array(this.n),
      sum = new Float64Array(w);
    const r = Math.min(radius, h / 2 - 2),
      R = Math.floor(r),
      a = r - R,
      k = 1 / (2 * r + 1);
    for (let y = -R; y <= R; y++) {
      const o = ((y + h) % h) * w;
      for (let x = 0; x < w; x++) sum[x] += f[o + x];
    }
    for (let y = 0; y < h; y++) {
      const l = ((y - R - 1 + h * 2) % h) * w,
        q = ((y + R + 1) % h) * w,
        drop = ((y - R + h) % h) * w,
        o = y * w;
      for (let x = 0; x < w; x++) {
        out[o + x] = (sum[x] + a * (f[l + x] + f[q + x])) * k;
        sum[x] += f[q + x] - f[drop + x];
      }
    }
    return out;
  }

  // Exact distance in pixels to the nearest set pixel. With `nearest`, also
  // the index of that pixel, to carry its attributes outward.
  distance(mask, nearest = null) {
    const { w, h } = this,
      far = 1e6;
    const g = new Float32Array(this.n),
      from = nearest ? new Int32Array(this.n) : null;
    for (let x = 0; x < w; x++) {
      let last = -far;
      for (let y = -h; y < h; y++) {
        const i = ((y + h) % h) * w + x;
        if (mask[i]) last = y;
        if (y >= 0) {
          g[i] = y - last;
          if (from) from[i] = last;
        }
      }
      last = far * 2;
      for (let y = 2 * h - 1; y >= 0; y--) {
        const i = (y % h) * w + x;
        if (mask[i]) last = y;
        if (y < h && last - y < g[i]) {
          g[i] = last - y;
          if (from) from[i] = last;
        }
      }
    }
    const pad = w >> 1,
      m = w + pad * 2;
    const out = new Float32Array(this.n),
      s = new Int32Array(m),
      z = new Float64Array(m + 1),
      q = new Float64Array(m);
    for (let y = 0; y < h; y++) {
      const o = y * w;
      for (let x = 0; x < m; x++) {
        const d = g[o + ((x + pad) % w)];
        q[x] = d > 60000 ? 1e10 : d * d;
      }
      let k = 0;
      s[0] = 0;
      z[0] = -1e20;
      z[1] = 1e20;
      for (let x = 1; x < m; x++) {
        let e = (q[x] + x * x - q[s[k]] - s[k] * s[k]) / (2 * (x - s[k]));
        while (e <= z[k]) {
          k--;
          e = (q[x] + x * x - q[s[k]] - s[k] * s[k]) / (2 * (x - s[k]));
        }
        k++;
        s[k] = x;
        z[k] = e;
        z[k + 1] = 1e20;
      }
      k = 0;
      for (let x = 0; x < w; x++) {
        const p = x + pad;
        while (z[k + 1] < p) k++;
        const d = p - s[k];
        out[o + x] = Math.sqrt(d * d + q[s[k]]);
        if (nearest) {
          const c = (s[k] + pad) % w,
            row = from[o + c];
          nearest[o + x] =
            Math.abs(row) >= far ? -1 : (((row % h) + h) % h) * w + c;
        }
      }
    }
    return out;
  }

  // Water running down from its sources: each row receives what is left of the
  // row above, slightly shifted by a slow noise so that runs wander and join.
  drain(source, length, { wander = 0.35, seed = 1, size = 60 } = {}) {
    const { w, h } = this,
      keep = Math.exp(-1 / (length * this.mm));
    const lean = this.fbm(size, { octaves: 3, seed, stretch: [1, 2.5] });
    const out = Float32Array.from(source);
    for (let y = 1; y < (this.open ? h : h * 2); y++) {
      const o = (y % h) * w,
        up = ((y - 1) % h) * w;
      for (let x = 0; x < w; x++) {
        const from = x + lean[o + x] * wander,
          f = Math.floor(from),
          a = from - f;
        const l = f < 0 ? f + w : f >= w ? f - w : f,
          r = l + 1 === w ? 0 : l + 1;
        const left = (out[up + l] * (1 - a) + out[up + r] * a) * keep;
        if (left > out[o + x]) out[o + x] = left;
      }
    }
    return out;
  }

  // Bilinear read with wrapping, position in pixels.
  at(f, x, y) {
    const { w, h } = this;
    const fx = Math.floor(x),
      fy = Math.floor(y),
      a = x - fx,
      b = y - fy;
    const x0 = ((fx % w) + w) % w,
      y0 = (((fy % h) + h) % h) * w;
    const x1 = x0 + 1 === w ? 0 : x0 + 1,
      y1 = y0 + w === this.n ? 0 : y0 + w;
    const p = f[y0 + x0] + (f[y0 + x1] - f[y0 + x0]) * a,
      q = f[y1 + x0] + (f[y1 + x1] - f[y1 + x0]) * a;
    return p + (q - p) * b;
  }

  warp(f, dx, dy, size) {
    const k = size * this.mm;
    return this.field((i, x, y) => this.at(f, x + dx[i] * k, y + dy[i] * k));
  }

  // ----------------------------------------------------------------- strokes
  // Union of tapered polylines [[x, y, radius], …] in millimetres. `d` is the
  // distance to the outline (negative inside), `t` the position along the
  // stroke (0..1), `s` the side across it (-1..1) and `k` its index.
  strokes(paths, reach = 2) {
    const { w, h, mm } = this;
    const d = new Float32Array(this.n).fill(1e3),
      t = new Float32Array(this.n),
      s = new Float32Array(this.n),
      k = new Int32Array(this.n).fill(-1);
    paths.forEach((path, index) => {
      let total = 1e-6;
      for (let p = 1; p < path.length; p++)
        total += Math.hypot(
          path[p][0] - path[p - 1][0],
          path[p][1] - path[p - 1][1],
        );
      let run = 0;
      for (let p = 1; p < path.length; p++) {
        const [ax, ay, ar] = path[p - 1],
          [bx, by, br] = path[p];
        const lx = bx - ax,
          ly = by - ay,
          len = Math.hypot(lx, ly) || 1e-6,
          pad = Math.max(ar, br) + reach;
        const x0 = Math.floor((Math.min(ax, bx) - pad) * mm),
          x1 = Math.ceil((Math.max(ax, bx) + pad) * mm),
          y0 = Math.floor((Math.min(ay, by) - pad) * mm),
          y1 = Math.ceil((Math.max(ay, by) + pad) * mm);
        for (let y = y0; y <= y1; y++) {
          if (this.open && (y < 0 || y >= h)) continue;
          const row = (((y % h) + h) % h) * w,
            py = y / mm - ay;
          for (let x = x0; x <= x1; x++) {
            if (this.open && (x < 0 || x >= w)) continue;
            const px = x / mm - ax;
            const u = clamp((px * lx + py * ly) / (len * len));
            const ex = px - lx * u,
              ey = py - ly * u,
              radius = ar + (br - ar) * u,
              e = Math.sqrt(ex * ex + ey * ey);
            const i = row + (((x % w) + w) % w);
            if (e - radius < d[i]) {
              d[i] = e - radius;
              t[i] = (run + u * len) / total;
              s[i] = (px * ly - py * lx) / len / Math.max(1e-3, radius);
              k[i] = index;
            }
          }
        }
        run += len;
      }
    });
    return { d, t, s, k };
  }
}

// A crack that wanders, thins out and forks. Returns stroke paths.
export function crack(
  r,
  [x, y],
  angle,
  length,
  radius,
  { turn = 0.5, fork = 0.12, pace = 6 } = {},
) {
  const paths = [];
  const grow = (x, y, a, length, radius, depth) => {
    const path = [[x, y, radius]];
    let bend = 0;
    for (let run = 0; run < length; run += pace) {
      bend = bend * 0.55 + (r() - 0.5) * turn;
      // Cracks advance in short straight runs, then kick aside.
      const kick = r() < 0.16 ? (r() - 0.5) * 1.5 : 0;
      a += bend + kick - (a - angle) * 0.12;
      x += Math.cos(a) * pace;
      y += Math.sin(a) * pace;
      const left = 1 - run / length;
      path.push([x, y, radius * (0.25 + 0.75 * left) * (0.6 + r() * 0.7)]);
      if (depth < 3 && r() < fork)
        grow(
          x,
          y,
          a + (r() < 0.5 ? -1 : 1) * (0.5 + r() * 0.8),
          length * left * (0.25 + r() * 0.4),
          radius * 0.6,
          depth + 1,
        );
    }
    paths.push(path);
  };
  grow(x, y, angle, length, radius, 0);
  return paths;
}

// A fault between two points: every half is pushed aside in proportion to its
// length, so it is jagged at all scales. `branches` thinner ones leave it.
export function fault(
  r,
  from,
  to,
  radius,
  { rough = 0.2, branches = 0, pace = 5 } = {},
) {
  let line = [from, to];
  while (
    Math.hypot(line[1][0] - line[0][0], line[1][1] - line[0][1]) > pace &&
    line.length < 2000
  ) {
    const next = [line[0]];
    for (let i = 1; i < line.length; i++) {
      const [ax, ay] = line[i - 1],
        [bx, by] = line[i];
      const t = 0.36 + 0.28 * r(),
        push = (r() + r() - 1) * rough;
      next.push(
        [mix(ax, bx, t) - (by - ay) * push, mix(ay, by, t) + (bx - ax) * push],
        line[i],
      );
    }
    line = next;
  }
  const last = line.length - 1;
  let gape = 1;
  const paths = [
    line.map(([x, y], i) => {
      // It opens and closes abruptly where a piece shifted.
      if (r() < 0.09) gape = 0.45 + 0.95 * r();
      return [
        x,
        y,
        radius * gape * (1 - 0.82 * (i / last) ** 1.6) * (0.8 + 0.4 * r()),
      ];
    }),
  ];
  const heading = Math.atan2(to[1] - from[1], to[0] - from[0]),
    long = Math.hypot(to[0] - from[0], to[1] - from[1]);
  for (let k = 0; k < branches; k++) {
    const t = (k + 0.15 + 0.7 * r()) / branches,
      [x, y] = line[Math.floor(t * last)];
    const a = heading + (r() < 0.5 ? -1 : 1) * (0.45 + 0.75 * r()),
      reach = long * (0.1 + 0.26 * r()) * (1.1 - 0.5 * t);
    paths.push(
      ...fault(
        r,
        [x, y],
        [x + Math.cos(a) * reach, y + Math.sin(a) * reach],
        radius * (0.3 + 0.35 * r()),
        {
          rough: rough * 1.1,
          branches: reach > 220 ? 2 : r() < 0.5 ? 1 : 0,
          pace,
        },
      ),
    );
  }
  return paths;
}
