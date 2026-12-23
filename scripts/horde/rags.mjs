// Loose edges of the clothes. The avatars are closed skins, so a hem cannot be
// cut open: it is drawn back unevenly, and the painter starts his rips there.
import { createNoise } from "./noise.mjs";
import {
  add,
  cross,
  distance,
  dot,
  normalize,
  sub,
  subdivide,
  weld,
} from "./geometry.mjs";
import { BODY } from "./sculpt.mjs";

const at3 = (data, i) => [data[i * 3], data[i * 3 + 1], data[i * 3 + 2]];

/** Where the cloth turns under itself: { a, b, p, q, up, key }. */
function findHems(mesh, at) {
  const { group } = weld(mesh);
  const P = (i) => at3(mesh.positions, i);
  const edges = new Map();
  for (let t = 0; t < mesh.indices.length; t += 3) {
    const v = mesh.indices.subarray(t, t + 3);
    if (mesh.part[v[0]] !== BODY) continue;
    const n = normalize(cross(sub(P(v[1]), P(v[0])), sub(P(v[2]), P(v[0]))));
    for (let k = 0; k < 3; k++) {
      const a = v[k],
        b = v[(k + 1) % 3];
      const key = edgeKey(group, a, b);
      if (!edges.has(key)) edges.set(key, []);
      edges.get(key).push({ n, a, b, c: v[(k + 2) % 3] });
    }
  }
  const hems = [];
  for (const [key, faces] of edges) {
    if (faces.length !== 2) continue;
    const [F, G] = faces;
    if (dot(F.n, G.n) > 0.35) continue;
    const p = P(F.a),
      q = P(F.b);
    if (dot(sub(P(G.c), p), F.n) > -1e-4) continue;
    const down = hangs(at, p);
    if (!down || Math.max(dot(F.n, down), dot(G.n, down)) < 0.5) continue;
    hems.push({ key, p, q, up: down.map((v) => -v) });
  }
  return { hems, group };
}

const edgeKey = (group, a, b) => {
  const x = group[a],
    y = group[b];
  return x < y ? x * 1048576 + y : y * 1048576 + x;
};

/** The way the garment ends at `p`; null for collars, gloves and shoes. */
function hangs(at, p) {
  const f = p[0] > 0 ? at.left : at.right;
  if (Math.abs(p[0]) > Math.abs(f.arm[0]) + 0.04) {
    const along = normalize(sub(f.hand, f.forearm));
    return dot(sub(p, f.hand), along) > -0.025 ? null : along;
  }
  return p[1] < 0.16 || p[1] > at.neck[1] - 0.17 ? null : [0, -1, 0];
}

/** Draw the hems back by up to `style.frayed` metres. */
export function fray(mesh, at, style) {
  const reach = style.frayed;
  if (!reach) return { mesh, hems: [] };
  let found = findHems(mesh, at);
  const long = new Set(
    found.hems.filter((h) => distance(h.p, h.q) > 0.024).map((h) => h.key),
  );
  if (long.size) {
    const { group } = found;
    mesh = subdivide(
      mesh,
      (centre, a, b, c) =>
        mesh.part[a] === BODY &&
        [
          [a, b],
          [b, c],
          [c, a],
        ].some(([i, j]) => long.has(edgeKey(group, i, j))),
    );
    found = findHems(mesh, at);
  }
  const { hems } = found;
  const noise = createNoise(style.seed + 40);
  const pull = (p) =>
    reach *
    Math.max(
      -0.25,
      0.3 +
        noise.noise(p[0] * 21, p[1] * 9, p[2] * 21) * 1.5 +
        noise.noise(p[0] * 60, 3, p[2] * 60) * 0.5,
    );
  const spots = hems.flatMap(({ p, q, up }) => [
    { p, up, pull: pull(p) },
    { p: q, up, pull: pull(q) },
  ]);
  const positions = mesh.positions;
  const wide = reach * 2.2;
  for (let i = 0; i < mesh.part.length; i++) {
    if (mesh.part[i] !== BODY) continue;
    const v = at3(positions, i);
    let near = null,
      gap = wide;
    for (const spot of spots) {
      const d = distance(spot.p, v);
      if (d < gap) [near, gap] = [spot, d];
    }
    if (near)
      positions.set(add(v, near.up, near.pull * (1 - gap / wide)), i * 3);
  }
  return {
    mesh,
    hems: hems.map(({ p, q, up }) => ({
      p: add(p, up, pull(p)),
      q: add(q, up, pull(q)),
      up,
    })),
  };
}
