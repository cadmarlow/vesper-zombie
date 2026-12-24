// Triangle-mesh tools for the horde builder. A mesh is a bag of flat arrays:
//   positions, normals (3), uvs (2), joints, weights (4), indices, part (one
//   label per vertex) and `face`, the weights of the avatar's facial rig.

const SIZES = {
  positions: 3,
  normals: 3,
  uvs: 2,
  joints: 4,
  weights: 4,
  part: 1,
};

export const vertexCount = (mesh) => mesh.positions.length / 3;

const attributesOf = (mesh) => [
  ...Object.entries(SIZES).map(([key, size]) => [mesh, key, size]),
  ...Object.keys(mesh.face || {}).map((key) => [mesh.face, key, 1]),
];

/** Read a glTF primitive, with the facial weights kept as custom attributes. */
export function readPrimitive(prim, part = 0) {
  const get = (s) => prim.getAttribute(s).getArray().slice();
  const count = prim.getAttribute("POSITION").getCount();
  const face = {};
  for (const semantic of prim.listSemantics())
    if (semantic.startsWith("_")) face[semantic.slice(1)] = get(semantic);
  const indices = prim.getIndices();
  return {
    positions: get("POSITION"),
    normals: get("NORMAL"),
    uvs: get("TEXCOORD_0"),
    joints: Uint8Array.from(get("JOINTS_0")),
    weights: Float32Array.from(get("WEIGHTS_0")),
    part: new Uint8Array(count).fill(part),
    face,
    indices: indices
      ? Uint32Array.from(indices.getArray())
      : Uint32Array.from({ length: count }, (_, i) => i),
  };
}

export function concat(meshes) {
  const out = { face: {} };
  const count = meshes.reduce((s, m) => s + vertexCount(m), 0);
  const fill = (target, key, size, source) => {
    const Type = (source(meshes[0]) || new Float32Array(0)).constructor;
    const data = new Type(count * size);
    let at = 0;
    for (const mesh of meshes) {
      const part = source(mesh);
      if (part) data.set(part, at);
      at += vertexCount(mesh) * size;
    }
    target[key] = data;
  };
  for (const [key, size] of Object.entries(SIZES))
    fill(out, key, size, (m) => m[key]);
  for (const key of new Set(meshes.flatMap((m) => Object.keys(m.face || {}))))
    fill(out.face, key, 1, (m) => m.face?.[key]);
  const indices = [];
  let base = 0;
  for (const mesh of meshes) {
    for (const i of mesh.indices) indices.push(i + base);
    base += vertexCount(mesh);
  }
  out.indices = Uint32Array.from(indices);
  return out;
}

/** Keep the triangles whose index passes `keep`, dropping unused vertices. */
export function pickTriangles(mesh, keep) {
  const indices = [];
  for (let t = 0; t < mesh.indices.length; t += 3)
    if (keep(t / 3, mesh.indices[t], mesh.indices[t + 1], mesh.indices[t + 2]))
      indices.push(mesh.indices[t], mesh.indices[t + 1], mesh.indices[t + 2]);
  return compact({ ...mesh, indices: Uint32Array.from(indices) });
}

export function compact(mesh) {
  const count = vertexCount(mesh);
  const remap = new Int32Array(count).fill(-1);
  const order = [];
  for (const i of mesh.indices)
    if (remap[i] < 0) {
      remap[i] = order.length;
      order.push(i);
    }
  const pick = (data, size) => {
    const out = new data.constructor(order.length * size);
    order.forEach((from, to) => {
      for (let k = 0; k < size; k++) out[to * size + k] = data[from * size + k];
    });
    return out;
  };
  const out = { face: {} };
  for (const [key, size] of Object.entries(SIZES))
    out[key] = pick(mesh[key], size);
  for (const key of Object.keys(mesh.face || {}))
    out.face[key] = pick(mesh.face[key], 1);
  out.indices = Uint32Array.from(mesh.indices, (i) => remap[i]);
  return out;
}

/** Vertices at one place (split by a UV seam or a hard edge) share a group. */
export function weld(mesh, precision = 2e4) {
  const count = vertexCount(mesh),
    p = mesh.positions;
  const group = new Int32Array(count),
    seen = new Map();
  for (let i = 0; i < count; i++) {
    const key = `${Math.round(p[i * 3] * precision)},${Math.round(p[i * 3 + 1] * precision)},${Math.round(p[i * 3 + 2] * precision)}`;
    if (!seen.has(key)) seen.set(key, seen.size);
    group[i] = seen.get(key);
  }
  return { group, groups: seen.size };
}

/** Area-weighted normals, continuous across seams. */
export function smoothNormals(mesh, { group, groups } = weld(mesh)) {
  const p = mesh.positions,
    sum = new Float32Array(groups * 3);
  for (let t = 0; t < mesh.indices.length; t += 3) {
    const [a, b, c] = mesh.indices.subarray(t, t + 3);
    const ux = p[b * 3] - p[a * 3],
      uy = p[b * 3 + 1] - p[a * 3 + 1],
      uz = p[b * 3 + 2] - p[a * 3 + 2];
    const vx = p[c * 3] - p[a * 3],
      vy = p[c * 3 + 1] - p[a * 3 + 1],
      vz = p[c * 3 + 2] - p[a * 3 + 2];
    const n = [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx];
    for (const i of [a, b, c])
      for (let k = 0; k < 3; k++) sum[group[i] * 3 + k] += n[k];
  }
  const out = new Float32Array(p.length);
  for (let i = 0; i < group.length; i++) {
    const g = group[i] * 3;
    const l = Math.hypot(sum[g], sum[g + 1], sum[g + 2]) || 1;
    for (let k = 0; k < 3; k++) out[i * 3 + k] = sum[g + k] / l;
  }
  return out;
}

/**
 * Turn the authored normals by as much as the surface under them turned:
 * hard edges and the artist's shading survive a deformation.
 */
export function carryNormals(mesh, before) {
  const after = smoothNormals(mesh);
  const n = mesh.normals;
  for (let i = 0; i < n.length; i += 3) {
    const ax = before[i],
      ay = before[i + 1],
      az = before[i + 2];
    const bx = after[i],
      by = after[i + 1],
      bz = after[i + 2];
    // Rodrigues' rotation taking the old surface normal to the new one.
    const vx = ay * bz - az * by,
      vy = az * bx - ax * bz,
      vz = ax * by - ay * bx;
    const c = ax * bx + ay * by + az * bz;
    if (c < -0.95) continue;
    const k = 1 / (1 + c);
    const x = n[i],
      y = n[i + 1],
      z = n[i + 2];
    const d = (vx * x + vy * y + vz * z) * k;
    const rx = c * x + vy * z - vz * y + vx * d,
      ry = c * y + vz * x - vx * z + vy * d,
      rz = c * z + vx * y - vy * x + vz * d;
    const l = Math.hypot(rx, ry, rz) || 1;
    n[i] = rx / l;
    n[i + 1] = ry / l;
    n[i + 2] = rz / l;
  }
}

/** Append a vertex interpolated between two others; returns its index. */
function growable(mesh) {
  const lists = attributesOf(mesh).map(([owner, key, size]) => ({
    owner,
    key,
    size,
    type: owner[key].constructor,
    data: Array.from(owner[key]),
  }));
  let count = vertexCount(mesh);
  const joints = lists.find((l) => l.key === "joints"),
    weights = lists.find((l) => l.key === "weights");
  return {
    lists,
    between(a, b, t) {
      for (const l of lists) {
        if (l === joints || l === weights) continue;
        for (let k = 0; k < l.size; k++) {
          const x = l.data[a * l.size + k],
            y = l.data[b * l.size + k];
          l.data.push(l.key === "part" ? x : x + (y - x) * t);
        }
      }
      const share = new Map();
      for (const [v, f] of [
        [a, 1 - t],
        [b, t],
      ])
        for (let k = 0; k < 4; k++) {
          const w = weights.data[v * 4 + k] * f,
            j = joints.data[v * 4 + k];
          if (w > 0) share.set(j, (share.get(j) || 0) + w);
        }
      const top = [...share].sort((p, q) => q[1] - p[1]).slice(0, 4);
      const total = top.reduce((s, [, w]) => s + w, 0) || 1;
      for (let k = 0; k < 4; k++) {
        joints.data.push(top[k]?.[0] ?? 0);
        weights.data.push((top[k]?.[1] ?? 0) / total);
      }
      return count++;
    },
    push(id, offset) {
      const { data } = lists.find((l) => l.key === "positions");
      for (let k = 0; k < 3; k++) data[id * 3 + k] += offset[k];
    },
    finish(indices) {
      const out = { face: {} };
      for (const l of lists)
        (l.owner === mesh ? out : out.face)[l.key] = l.type.from(l.data);
      out.indices = Uint32Array.from(indices);
      const n = out.normals;
      for (let i = 0; i < n.length; i += 3) {
        const s = Math.hypot(n[i], n[i + 1], n[i + 2]) || 1;
        n[i] /= s;
        n[i + 1] /= s;
        n[i + 2] /= s;
      }
      return out;
    },
  };
}

/**
 * Split the triangles whose centre passes `select` in four, and their
 * neighbours as needed to stay watertight. New vertices leave the flat facet
 * by `round` (Phong tessellation), which rounds the silhouette.
 */
export function subdivide(mesh, select, round = 0) {
  const welded = weld(mesh),
    { group } = welded;
  const smooth = round ? smoothNormals(mesh, welded) : null;
  const edgeKey = (a, b) => {
    const x = group[a],
      y = group[b];
    return x < y ? x * 1048576 + y : y * 1048576 + x;
  };
  const p = mesh.positions,
    ix = mesh.indices;
  const split = new Set();
  for (let t = 0; t < ix.length; t += 3) {
    const [a, b, c] = ix.subarray(t, t + 3);
    const centre = [0, 1, 2].map(
      (k) => (p[a * 3 + k] + p[b * 3 + k] + p[c * 3 + k]) / 3,
    );
    if (!select(centre, a, b, c)) continue;
    split.add(edgeKey(a, b)).add(edgeKey(b, c)).add(edgeKey(c, a));
  }
  if (!split.size) return mesh;
  const grow = growable(mesh),
    middles = new Map(),
    out = [];
  const middle = (a, b) => {
    const key = a < b ? `${a}:${b}` : `${b}:${a}`;
    if (!middles.has(key)) {
      const id = grow.between(a, b, 0.5);
      if (round) {
        // Mean of the midpoint's projections on both tangent planes.
        const d = [0, 1, 2].map((k) => p[b * 3 + k] - p[a * 3 + k]);
        const da = [0, 1, 2].reduce((s, k) => s + d[k] * smooth[a * 3 + k], 0),
          db = [0, 1, 2].reduce((s, k) => s + d[k] * smooth[b * 3 + k], 0);
        grow.push(
          id,
          [0, 1, 2].map(
            (k) =>
              (round * (db * smooth[b * 3 + k] - da * smooth[a * 3 + k])) / 4,
          ),
        );
      }
      middles.set(key, id);
    }
    return middles.get(key);
  };
  for (let t = 0; t < ix.length; t += 3) {
    let [a, b, c] = ix.subarray(t, t + 3);
    let ab = split.has(edgeKey(a, b)),
      bc = split.has(edgeKey(b, c)),
      ca = split.has(edgeKey(c, a));
    const n = ab + bc + ca;
    if (n === 0) out.push(a, b, c);
    else if (n === 3) {
      const x = middle(a, b),
        y = middle(b, c),
        z = middle(c, a);
      out.push(a, x, z, x, b, y, z, y, c, x, y, z);
    } else {
      // Rotate until the first edge is split (and the last is not, for two).
      while (!(ab && (n === 1 || bc))) {
        [a, b, c] = [b, c, a];
        [ab, bc, ca] = [bc, ca, ab];
      }
      const x = middle(a, b);
      if (n === 1) out.push(a, x, c, x, b, c);
      else {
        const y = middle(b, c);
        out.push(x, b, y, a, x, y, a, y, c);
      }
    }
  }
  return grow.finish(out);
}

/** Cut the mesh along field = 0 and keep the positive side. */
export function clip(mesh, field) {
  const count = vertexCount(mesh),
    p = mesh.positions;
  const f = new Float32Array(count);
  for (let i = 0; i < count; i++) {
    f[i] = field([p[i * 3], p[i * 3 + 1], p[i * 3 + 2]], i);
    if (Math.abs(f[i]) < 1e-6) f[i] = 1e-6;
  }
  const grow = growable(mesh),
    cuts = new Map(),
    out = [];
  // Always from the lower index: the two sides of a cut share exact points.
  const cut = (...edge) => {
    const [a, b] = edge.sort((p, q) => p - q),
      key = `${a}:${b}`;
    if (!cuts.has(key)) cuts.set(key, grow.between(a, b, f[a] / (f[a] - f[b])));
    return cuts.get(key);
  };
  for (let t = 0; t < mesh.indices.length; t += 3) {
    let [a, b, c] = mesh.indices.subarray(t, t + 3);
    const inside = (f[a] > 0) + (f[b] > 0) + (f[c] > 0);
    if (inside === 3) out.push(a, b, c);
    else if (inside === 1) {
      while (f[a] <= 0) [a, b, c] = [b, c, a];
      const x = cut(a, b),
        y = cut(a, c);
      out.push(a, x, y);
    } else if (inside === 2) {
      while (f[c] > 0) [a, b, c] = [b, c, a];
      const x = cut(b, c),
        y = cut(a, c);
      out.push(a, b, x, a, x, y);
    }
  }
  return grow.finish(out);
}

/** Bounding-volume hierarchy: nearest point and ray queries on triangles. */
export class Surface {
  constructor(mesh) {
    const { positions: p, indices: ix } = mesh;
    this.mesh = mesh;
    this.p = p;
    this.ix = ix;
    const n = ix.length / 3;
    const centres = new Float32Array(n * 3),
      lo = new Float32Array(n * 3),
      hi = new Float32Array(n * 3);
    for (let t = 0; t < n; t++)
      for (let k = 0; k < 3; k++) {
        const a = p[ix[t * 3] * 3 + k],
          b = p[ix[t * 3 + 1] * 3 + k],
          c = p[ix[t * 3 + 2] * 3 + k];
        lo[t * 3 + k] = Math.min(a, b, c);
        hi[t * 3 + k] = Math.max(a, b, c);
        centres[t * 3 + k] = (a + b + c) / 3;
      }
    this.order = Uint32Array.from({ length: n }, (_, i) => i);
    this.box = [];
    this.node = [];
    const build = (from, to) => {
      const id = this.node.length;
      const box = [1e9, 1e9, 1e9, -1e9, -1e9, -1e9];
      for (let i = from; i < to; i++)
        for (let k = 0; k < 3; k++) {
          box[k] = Math.min(box[k], lo[this.order[i] * 3 + k]);
          box[k + 3] = Math.max(box[k + 3], hi[this.order[i] * 3 + k]);
        }
      this.node.push(null);
      this.box.push(box);
      if (to - from <= 4) this.node[id] = [-1, from, to];
      else {
        const size = [0, 1, 2].map((k) => box[k + 3] - box[k]);
        const axis = size.indexOf(Math.max(...size));
        const part = this.order
          .slice(from, to)
          .sort((a, b) => centres[a * 3 + axis] - centres[b * 3 + axis]);
        this.order.set(part, from);
        const mid = (from + to) >> 1;
        const left = build(from, mid),
          right = build(mid, to);
        this.node[id] = [left, right, 0];
      }
      return id;
    };
    build(0, n);
    this.boxes = Float32Array.from(this.box.flat());
    this.nodes = Int32Array.from(this.node.flat());
    this.stack = new Int32Array(128);
  }
  /** Nearest surface point: { point, t (triangle), u, v, w, distance }. */
  closest(q, limit = Infinity) {
    const { boxes, nodes, order, ix, p, stack } = this;
    let best = limit * limit,
      hit = null;
    let top = 0;
    stack[top++] = 0;
    const out = [0, 0, 0];
    while (top) {
      const id = stack[--top];
      if (this.boxDistance(id, q) >= best) continue;
      const a = nodes[id * 3],
        b = nodes[id * 3 + 1],
        c = nodes[id * 3 + 2];
      if (a >= 0) {
        const near = this.boxDistance(a, q) < this.boxDistance(b, q);
        stack[top++] = near ? b : a;
        stack[top++] = near ? a : b;
        continue;
      }
      for (let i = b; i < c; i++) {
        const t = order[i];
        const w = nearestOnTriangle(
          q,
          p,
          ix[t * 3] * 3,
          ix[t * 3 + 1] * 3,
          ix[t * 3 + 2] * 3,
          out,
        );
        const d =
          (out[0] - q[0]) ** 2 + (out[1] - q[1]) ** 2 + (out[2] - q[2]) ** 2;
        if (d < best) {
          best = d;
          hit = { point: [...out], t, bary: w };
        }
      }
    }
    if (hit) hit.distance = Math.sqrt(best);
    return hit;
  }
  boxDistance(id, q) {
    const o = id * 6;
    let d = 0;
    for (let k = 0; k < 3; k++) {
      const v = Math.max(
        this.boxes[o + k] - q[k],
        0,
        q[k] - this.boxes[o + 3 + k],
      );
      d += v * v;
    }
    return d;
  }
  /** Distance to the first triangle along a ray, whatever its side. */
  raycast(ox, oy, oz, dx, dy, dz, far = Infinity) {
    const { boxes, nodes, order, ix, p, stack } = this;
    const ix_ = 1 / (dx || 1e-12),
      iy_ = 1 / (dy || 1e-12),
      iz_ = 1 / (dz || 1e-12);
    let best = far,
      top = 0;
    stack[top++] = 0;
    while (top) {
      const id = stack[--top],
        o = id * 6;
      const x1 = (boxes[o] - ox) * ix_,
        x2 = (boxes[o + 3] - ox) * ix_;
      const y1 = (boxes[o + 1] - oy) * iy_,
        y2 = (boxes[o + 4] - oy) * iy_;
      const z1 = (boxes[o + 2] - oz) * iz_,
        z2 = (boxes[o + 5] - oz) * iz_;
      const near = Math.max(
        Math.min(x1, x2),
        Math.min(y1, y2),
        Math.min(z1, z2),
        0,
      );
      const end = Math.min(
        Math.max(x1, x2),
        Math.max(y1, y2),
        Math.max(z1, z2),
        best,
      );
      if (near > end) continue;
      const a = nodes[id * 3],
        b = nodes[id * 3 + 1],
        c = nodes[id * 3 + 2];
      if (a >= 0) {
        stack[top++] = a;
        stack[top++] = b;
        continue;
      }
      for (let i = b; i < c; i++) {
        const t = order[i] * 3;
        const A = ix[t] * 3,
          B = ix[t + 1] * 3,
          C = ix[t + 2] * 3;
        const e1x = p[B] - p[A],
          e1y = p[B + 1] - p[A + 1],
          e1z = p[B + 2] - p[A + 2];
        const e2x = p[C] - p[A],
          e2y = p[C + 1] - p[A + 1],
          e2z = p[C + 2] - p[A + 2];
        const hx = dy * e2z - dz * e2y,
          hy = dz * e2x - dx * e2z,
          hz = dx * e2y - dy * e2x;
        const det = e1x * hx + e1y * hy + e1z * hz;
        if (Math.abs(det) < 1e-14) continue;
        const f = 1 / det;
        const sx = ox - p[A],
          sy = oy - p[A + 1],
          sz = oz - p[A + 2];
        const u = f * (sx * hx + sy * hy + sz * hz);
        if (u < 0 || u > 1) continue;
        const qx = sy * e1z - sz * e1y,
          qy = sz * e1x - sx * e1z,
          qz = sx * e1y - sy * e1x;
        const v = f * (dx * qx + dy * qy + dz * qz);
        if (v < 0 || u + v > 1) continue;
        const d = f * (e2x * qx + e2y * qy + e2z * qz);
        if (d > 1e-6 && d < best) best = d;
      }
    }
    return best;
  }
  /** Interpolated normal at a hit returned by closest(). */
  normalAt(hit) {
    const n = this.mesh.normals,
      out = [0, 0, 0];
    for (let c = 0; c < 3; c++) {
      const v = this.ix[hit.t * 3 + c] * 3;
      for (let k = 0; k < 3; k++) out[k] += n[v + k] * hit.bary[c];
    }
    return normalize(out);
  }
}

function nearestOnTriangle(q, p, a, b, c, out) {
  const abx = p[b] - p[a],
    aby = p[b + 1] - p[a + 1],
    abz = p[b + 2] - p[a + 2];
  const acx = p[c] - p[a],
    acy = p[c + 1] - p[a + 1],
    acz = p[c + 2] - p[a + 2];
  const apx = q[0] - p[a],
    apy = q[1] - p[a + 1],
    apz = q[2] - p[a + 2];
  const put = (u, v, w) => {
    for (let k = 0; k < 3; k++)
      out[k] = p[a + k] * u + p[b + k] * v + p[c + k] * w;
    return [u, v, w];
  };
  const d1 = abx * apx + aby * apy + abz * apz,
    d2 = acx * apx + acy * apy + acz * apz;
  if (d1 <= 0 && d2 <= 0) return put(1, 0, 0);
  const bpx = q[0] - p[b],
    bpy = q[1] - p[b + 1],
    bpz = q[2] - p[b + 2];
  const d3 = abx * bpx + aby * bpy + abz * bpz,
    d4 = acx * bpx + acy * bpy + acz * bpz;
  if (d3 >= 0 && d4 <= d3) return put(0, 1, 0);
  const vc = d1 * d4 - d3 * d2;
  if (vc <= 0 && d1 >= 0 && d3 <= 0) {
    const v = d1 / (d1 - d3);
    return put(1 - v, v, 0);
  }
  const cpx = q[0] - p[c],
    cpy = q[1] - p[c + 1],
    cpz = q[2] - p[c + 2];
  const d5 = abx * cpx + aby * cpy + abz * cpz,
    d6 = acx * cpx + acy * cpy + acz * cpz;
  if (d6 >= 0 && d5 <= d6) return put(0, 0, 1);
  const vb = d5 * d2 - d1 * d6;
  if (vb <= 0 && d2 >= 0 && d6 <= 0) {
    const w = d2 / (d2 - d6);
    return put(1 - w, 0, w);
  }
  const va = d3 * d6 - d5 * d4;
  if (va <= 0 && d4 - d3 >= 0 && d5 - d6 >= 0) {
    const w = (d4 - d3) / (d4 - d3 + (d5 - d6));
    return put(0, 1 - w, w);
  }
  const s = 1 / (va + vb + vc);
  return put(1 - vb * s - vc * s, vb * s, vc * s);
}

export const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const add = (a, b, k = 1) => [
  a[0] + b[0] * k,
  a[1] + b[1] * k,
  a[2] + b[2] * k,
];
export const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a, b) => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];
export const length = (a) => Math.hypot(a[0], a[1], a[2]);
export const normalize = (a) => {
  const l = length(a) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};
export const distance = (a, b) =>
  Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
