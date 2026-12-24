// Rasterizes a mesh in texture space: every covered texel receives the bind
// position and normal of the surface point it maps to. Painting from these 3D
// attributes keeps blood, rot and wounds continuous across UV seams, whatever
// the atlas layout.
import { cross, dot, normalize } from "./geometry.mjs";

export const EMPTY = 255;

export function rasterizeUV({ width, height, mesh, source, padding = 4 }) {
  const n = width * height;
  const map = {
    width,
    height,
    mesh,
    source,
    tri: new Int32Array(n).fill(-1),
    b: new Float32Array(n),
    c: new Float32Array(n),
    part: new Uint8Array(n).fill(EMPTY),
    position: new Float32Array(n * 3),
    normal: new Float32Array(n * 3),
    covered: new Uint8Array(n),
  };
  const { indices, uvs } = mesh;
  for (let t = 0; t < indices.length; t += 3) {
    const [A, B, C] = indices.subarray(t, t + 3);
    const ax = uvs[A * 2] * width,
      ay = uvs[A * 2 + 1] * height;
    const bx = uvs[B * 2] * width,
      by = uvs[B * 2 + 1] * height;
    const cx = uvs[C * 2] * width,
      cy = uvs[C * 2 + 1] * height;
    const area = (bx - ax) * (cy - ay) - (cx - ax) * (by - ay);
    if (Math.abs(area) < 1e-9) continue;
    const minX = Math.max(0, Math.floor(Math.min(ax, bx, cx) - 0.5)),
      maxX = Math.min(width - 1, Math.ceil(Math.max(ax, bx, cx)));
    const minY = Math.max(0, Math.floor(Math.min(ay, by, cy) - 0.5)),
      maxY = Math.min(height - 1, Math.ceil(Math.max(ay, by, cy)));
    for (let y = minY; y <= maxY; y++)
      for (let x = minX; x <= maxX; x++) {
        const px = x + 0.5,
          py = y + 0.5;
        const wb = ((cx - px) * (ay - py) - (ax - px) * (cy - py)) / area;
        const wc = ((ax - px) * (by - py) - (bx - px) * (ay - py)) / area;
        const wa = 1 - wb - wc;
        const o = y * width + x;
        // Texels cut by an edge belong to it only when nothing owns them.
        if (wa < 0 || wb < 0 || wc < 0) {
          if (map.tri[o] >= 0 || Math.min(wa, wb, wc) < -0.06) continue;
        } else map.covered[o] = 1;
        assign(map, o, t / 3, wb, wc);
      }
  }
  pad(map, padding);
  return map;
}

function assign(map, o, t, wb, wc) {
  const { positions: p, normals: n, indices } = map.mesh;
  const A = indices[t * 3] * 3,
    B = indices[t * 3 + 1] * 3,
    C = indices[t * 3 + 2] * 3,
    wa = 1 - wb - wc;
  map.tri[o] = t;
  map.b[o] = wb;
  map.c[o] = wc;
  map.part[o] = map.mesh.part[indices[t * 3]];
  let l = 0;
  for (let k = 0; k < 3; k++) {
    map.position[o * 3 + k] = p[A + k] * wa + p[B + k] * wb + p[C + k] * wc;
    const v = n[A + k] * wa + n[B + k] * wb + n[C + k] * wc;
    map.normal[o * 3 + k] = v;
    l += v * v;
  }
  l = Math.sqrt(l) || 1;
  for (let k = 0; k < 3; k++) map.normal[o * 3 + k] /= l;
}

/** Continue the border triangles outwards (texture filtering padding). */
function pad(map, passes) {
  const { width, height, tri, mesh } = map;
  const { indices, uvs } = mesh;
  let front = [];
  for (let o = 0; o < tri.length; o++) if (tri[o] >= 0) front.push(o);
  for (let pass = 0; pass < passes; pass++) {
    const next = [];
    for (const o of front) {
      const x = o % width,
        y = (o / width) | 0;
      for (const [dx, dy] of [
        [1, 0],
        [-1, 0],
        [0, 1],
        [0, -1],
      ]) {
        const X = x + dx,
          Y = y + dy;
        if (X < 0 || Y < 0 || X >= width || Y >= height) continue;
        const q = Y * width + X;
        if (tri[q] >= 0) continue;
        const t = tri[o] * 3;
        const [ax, ay, bx, by, cx, cy] = [0, 1, 2].flatMap((k) => [
          uvs[indices[t + k] * 2] * width,
          uvs[indices[t + k] * 2 + 1] * height,
        ]);
        const area = (bx - ax) * (cy - ay) - (cx - ax) * (by - ay);
        const px = X + 0.5,
          py = Y + 0.5;
        assign(
          map,
          q,
          tri[o],
          Math.min(
            1.5,
            Math.max(
              -0.5,
              ((cx - px) * (ay - py) - (ax - px) * (cy - py)) / area,
            ),
          ),
          Math.min(
            1.5,
            Math.max(
              -0.5,
              ((ax - px) * (by - py) - (bx - px) * (ay - py)) / area,
            ),
          ),
        );
        next.push(q);
      }
    }
    front = next;
  }
}

/**
 * Per-triangle frames. `u`/`v` are the gradients of the atlas coordinates on
 * the surface (per metre, v down), `su`/`sv` the unit axes of the source map,
 * and `jacobian` takes one atlas texel to source coordinates.
 */
export function triangleFrames({ mesh, source, width, height }) {
  const { positions: p, indices, uvs } = mesh;
  const count = indices.length / 3;
  const frames = {
    u: new Float32Array(count * 3),
    v: new Float32Array(count * 3),
    su: new Float32Array(count * 3),
    sv: new Float32Array(count * 3),
    jacobian: new Float32Array(count * 4),
  };
  for (let t = 0; t < count; t++) {
    const [A, B, C] = indices.subarray(t * 3, t * 3 + 3);
    const e1 = [0, 1, 2].map((k) => p[B * 3 + k] - p[A * 3 + k]),
      e2 = [0, 1, 2].map((k) => p[C * 3 + k] - p[A * 3 + k]);
    const n = cross(e1, e2);
    const area2 = dot(n, n);
    if (area2 < 1e-20) continue;
    // Dual basis: gradients of the two barycentric coordinates.
    const g1 = cross(e2, n).map((x) => x / area2),
      g2 = cross(n, e1).map((x) => x / area2);
    const gradient = (data, k) => {
      const d1 = data[B * 2 + k] - data[A * 2 + k],
        d2 = data[C * 2 + k] - data[A * 2 + k];
      return [0, 1, 2].map((i) => g1[i] * d1 + g2[i] * d2);
    };
    frames.u.set(gradient(uvs, 0), t * 3);
    frames.v.set(gradient(uvs, 1), t * 3);
    const du1 = source[B * 2] - source[A * 2],
      dv1 = source[B * 2 + 1] - source[A * 2 + 1],
      du2 = source[C * 2] - source[A * 2],
      dv2 = source[C * 2 + 1] - source[A * 2 + 1];
    // Tangent of the source map (dP/du) and its square partner (-dP/dv).
    const det = du1 * dv2 - du2 * dv1;
    if (Math.abs(det) > 1e-14) {
      const s = Math.sign(det);
      frames.su.set(
        normalize([0, 1, 2].map((i) => (e1[i] * dv2 - e2[i] * dv1) * s)),
        t * 3,
      );
      frames.sv.set(
        normalize([0, 1, 2].map((i) => (e1[i] * du2 - e2[i] * du1) * s)),
        t * 3,
      );
    }
    const a1 = (uvs[B * 2] - uvs[A * 2]) * width,
      b1 = (uvs[B * 2 + 1] - uvs[A * 2 + 1]) * height,
      a2 = (uvs[C * 2] - uvs[A * 2]) * width,
      b2 = (uvs[C * 2 + 1] - uvs[A * 2 + 1]) * height;
    const d = a1 * b2 - a2 * b1;
    if (Math.abs(d) > 1e-12)
      frames.jacobian.set(
        [
          (du1 * b2 - du2 * b1) / d,
          (dv1 * b2 - dv2 * b1) / d,
          (du2 * a1 - du1 * a2) / d,
          (dv2 * a1 - dv1 * a2) / d,
        ],
        t * 4,
      );
  }
  return frames;
}

/** Texels hashed by their place in space: a brush that ignores UV seams. */
export class TexelCloud {
  constructor(map, cell = 0.006) {
    this.map = map;
    this.cell = cell;
    const p = map.position;
    const list = [];
    this.lo = [Infinity, Infinity, Infinity];
    const hi = [-Infinity, -Infinity, -Infinity];
    for (let o = 0; o < map.tri.length; o++) {
      if (map.tri[o] < 0) continue;
      list.push(o);
      for (let k = 0; k < 3; k++) {
        this.lo[k] = Math.min(this.lo[k], p[o * 3 + k]);
        hi[k] = Math.max(hi[k], p[o * 3 + k]);
      }
    }
    this.dim = hi.map((v, k) => Math.floor((v - this.lo[k]) / cell) + 1);
    const cells = this.dim[0] * this.dim[1] * this.dim[2];
    this.start = new Uint32Array(cells + 1);
    const where = Uint32Array.from(list, (o) => this.key(p, o * 3));
    for (const c of where) this.start[c + 1]++;
    for (let c = 0; c < cells; c++) this.start[c + 1] += this.start[c];
    const fill = this.start.slice(0, cells);
    this.items = new Uint32Array(list.length);
    list.forEach((o, i) => (this.items[fill[where[i]]++] = o));
    this.best = new Float32Array(map.tri.length).fill(Infinity);
    this.along = new Float32Array(map.tri.length);
  }
  key(p, i) {
    const x = Math.floor((p[i] - this.lo[0]) / this.cell),
      y = Math.floor((p[i + 1] - this.lo[1]) / this.cell),
      z = Math.floor((p[i + 2] - this.lo[2]) / this.cell);
    return (z * this.dim[1] + y) * this.dim[0] + x;
  }
  /** Calls visit(texel, distance) for the texels of a ball. */
  ball(c, radius, visit) {
    const { cell, lo, dim, start, items } = this;
    const p = this.map.position;
    const from = c.map((v, k) =>
        Math.max(0, Math.floor((v - radius - lo[k]) / cell)),
      ),
      to = c.map((v, k) =>
        Math.min(dim[k] - 1, Math.floor((v + radius - lo[k]) / cell)),
      );
    for (let z = from[2]; z <= to[2]; z++)
      for (let y = from[1]; y <= to[1]; y++) {
        const row = (z * dim[1] + y) * dim[0];
        for (let i = start[row + from[0]]; i < start[row + to[0] + 1]; i++) {
          const o = items[i];
          const d = Math.hypot(
            p[o * 3] - c[0],
            p[o * 3 + 1] - c[1],
            p[o * 3 + 2] - c[2],
          );
          if (d < radius) visit(o, d);
        }
      }
  }
  /**
   * Calls visit(texel, distance, position along) once per texel around a
   * polyline; `radius(t)` for t in [0, 1] bounds the search.
   */
  stroke(points, radius, visit, facing = null) {
    const { best, along } = this;
    const p = this.map.position,
      n = this.map.normal;
    const touched = [];
    const last = points.length - 1;
    for (let s = 0; s < last; s++) {
      const a = points[s],
        b = points[s + 1];
      const ab = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
      const l2 = ab[0] ** 2 + ab[1] ** 2 + ab[2] ** 2 || 1e-12;
      const r = Math.max(radius(s / last), radius((s + 1) / last));
      const middle = [0, 1, 2].map((k) => (a[k] + b[k]) / 2);
      this.ball(middle, r + Math.sqrt(l2) / 2, (o) => {
        const x = p[o * 3] - a[0],
          y = p[o * 3 + 1] - a[1],
          z = p[o * 3 + 2] - a[2];
        const t = Math.min(
          1,
          Math.max(0, (x * ab[0] + y * ab[1] + z * ab[2]) / l2),
        );
        const d = Math.hypot(x - ab[0] * t, y - ab[1] * t, z - ab[2] * t);
        if (d >= best[o] || d > r) return;
        if (facing) {
          const f = facing[s];
          if (
            n[o * 3] * f[0] + n[o * 3 + 1] * f[1] + n[o * 3 + 2] * f[2] <
            0.05
          )
            return;
        }
        if (best[o] === Infinity) touched.push(o);
        best[o] = d;
        along[o] = (s + t) / last;
      });
    }
    for (const o of touched) {
      visit(o, best[o], along[o]);
      best[o] = Infinity;
    }
  }
}
