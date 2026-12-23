// The inside of clothes. A loose collar, a hood or a torn hem turns its back
// to the eye, and the game draws no back faces: without a lining one looks
// straight through the body.
import { concat, cross, dot, pickTriangles } from "./geometry.mjs";

const CELL = 0.005; // metres between two rays
const SIZE = 480; // cells across a view: a body with its arms spread
// All around, from under the hems to over the collar: [height, directions].
const VIEWS = [
  [-0.35, 8],
  [0.1, 12],
  [0.7, 8],
].flatMap(([rise, turns]) =>
  Array.from({ length: turns }, (_, i) => [(i / turns) * 2 * Math.PI, rise]),
);

/**
 * Give a second face to the triangles seen from behind by someone outside, and
 * to those that `always` accepts by their part.
 */
export function lining(mesh, always = () => false) {
  const { positions, indices, part } = mesh;
  const behind = new Uint8Array(indices.length / 3);
  const depth = new Float32Array(SIZE * SIZE),
    nearest = new Int32Array(SIZE * SIZE),
    flat = new Float32Array(positions.length);
  let low = Infinity,
    high = -Infinity;
  for (let i = 1; i < positions.length; i += 3) {
    low = Math.min(low, positions[i]);
    high = Math.max(high, positions[i]);
  }
  const middle = (low + high) / 2;
  for (const [turn, rise] of VIEWS) {
    const eye = [
      Math.sin(turn) * Math.cos(rise),
      Math.sin(rise),
      Math.cos(turn) * Math.cos(rise),
    ];
    const right = [Math.cos(turn), 0, -Math.sin(turn)],
      up = cross(eye, right);
    for (let i = 0; i < positions.length; i += 3) {
      const p = [positions[i], positions[i + 1] - middle, positions[i + 2]];
      flat[i] = dot(p, right) / CELL + SIZE / 2;
      flat[i + 1] = dot(p, up) / CELL + SIZE / 2;
      flat[i + 2] = dot(p, eye);
    }
    depth.fill(-Infinity);
    nearest.fill(-1);
    for (let t = 0; t < indices.length; t += 3)
      draw(flat, indices, t, depth, nearest);
    for (const seen of nearest)
      if (seen >= 0 && seen & 1) behind[seen >> 1] = 1;
  }
  const back = pickTriangles(mesh, (t, a) => behind[t] || always(part[a]));
  if (!back.indices.length) return mesh;
  for (let t = 0; t < back.indices.length; t += 3)
    [back.indices[t], back.indices[t + 1]] = [
      back.indices[t + 1],
      back.indices[t],
    ];
  for (let i = 0; i < back.normals.length; i++) back.normals[i] *= -1;
  return concat([mesh, back]);
}

/** Keep the triangle where it is the nearest; the low bit marks its back. */
function draw(flat, indices, t, depth, nearest) {
  const [a, b, c] = [indices[t] * 3, indices[t + 1] * 3, indices[t + 2] * 3];
  const [ax, ay, az] = [flat[a], flat[a + 1], flat[a + 2]],
    [bx, by, bz] = [flat[b], flat[b + 1], flat[b + 2]],
    [cx, cy, cz] = [flat[c], flat[c + 1], flat[c + 2]];
  const area = (bx - ax) * (cy - ay) - (cx - ax) * (by - ay);
  if (Math.abs(area) < 1e-9) return;
  const label = (t / 3) * 2 + (area < 0 ? 1 : 0);
  const x0 = Math.max(0, Math.ceil(Math.min(ax, bx, cx))),
    x1 = Math.min(SIZE - 1, Math.floor(Math.max(ax, bx, cx))),
    y0 = Math.max(0, Math.ceil(Math.min(ay, by, cy))),
    y1 = Math.min(SIZE - 1, Math.floor(Math.max(ay, by, cy)));
  for (let y = y0; y <= y1; y++)
    for (let x = x0; x <= x1; x++) {
      const v = ((x - ax) * (cy - ay) - (cx - ax) * (y - ay)) / area,
        w = ((bx - ax) * (y - ay) - (x - ax) * (by - ay)) / area;
      if (v < 0 || w < 0 || v + w > 1) continue;
      const z = az + (bz - az) * v + (cz - az) * w,
        at = y * SIZE + x;
      if (z <= depth[at]) continue;
      depth[at] = z;
      nearest[at] = label;
    }
}
