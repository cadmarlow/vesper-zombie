// Bowels pushed out of an open belly: one long tube, coiled in the wound, that
// falls out over its lower edge in a loop and goes back in.
import { createNoise, mix, smoothstep } from "./noise.mjs";
import {
  add,
  cross,
  distance,
  dot,
  normalize,
  sub,
  Surface,
} from "./geometry.mjs";

const STRIPS = 3, // the tube is cut in as many lengths to fill its chart
  SIDES = 8,
  STEP = 0.0105; // metres between two rings

/** Points of the path in the plane of the wound, across and up. */
function course([w, h], { rows, hang, side }, random) {
  const path = [];
  for (let k = 0; k < rows; k++) {
    const b = h * mix(0.56, -0.56, k / (rows - 1)),
      half = w * 0.8 * Math.sqrt(1 - (b / h) ** 2);
    const way = (k % 2 ? -1 : 1) * side;
    for (const t of [-1, -0.4, 0.3, 1])
      path.push([way * half * t, b + (random() - 0.5) * h * 0.34]);
  }
  const [a] = path.at(-1),
    back = -Math.sign(a);
  return [
    ...path,
    [a * 1.05, -h * 1.02],
    [a * 0.95, -h - hang * 0.55],
    [a + back * 0.012, -h - hang],
    [a + back * 0.036, -h - hang * 0.93],
    [a + back * 0.05, -h - hang * 0.4],
    [a + back * 0.048, -h * 0.9],
    [a + back * 0.04, -h * 0.35],
  ];
}

const spline = ([p, q, r, s], t) =>
  q.map(
    (v, k) =>
      v +
      0.5 *
        t *
        (r[k] -
          p[k] +
          t *
            (2 * p[k] -
              5 * v +
              4 * r[k] -
              s[k] +
              t * (3 * (v - r[k]) + s[k] - p[k]))),
  );

/** The tube as a mesh of its own, resting on the \`skin\` it came out of. */
export function entrails(skin, wound, part, seed) {
  const surface = new Surface(skin);
  const { random, noise } = createNoise(seed + 900);
  const { rows = 4, hang = 0.085, side = 1 } = wound.spill;
  const radius = (wound.size[1] * 1.12) / (rows - 1) / 2 + 0.0006;
  const [X, Y] = wound.where(wound.at).axes;
  const path = course(wound.size, { rows, hang, side }, random);

  // Lay it on the belly: sunk into the wound, on top of the clothes below.
  const rings = [];
  for (let i = 0; i + 1 < path.length; i++) {
    const nodes = [-1, 0, 1, 2].map(
      (k) => path[Math.min(path.length - 1, Math.max(0, i + k))],
    );
    for (let t = 0; t < 1; t += 0.04) {
      const [a, b] = spline(nodes, t);
      const q = add(add(wound.at, X, a), Y, b);
      const hit = surface.closest(q);
      const n = surface.normalAt(hit);
      const over = smoothstep(0.8, 1.15, wound.where(hit.point).r);
      const loose = noise(a * 40, b * 40, 1) * 0.006;
      const ends = smoothstep(0, 1.4, Math.min(i + t, path.length - 1 - i - t));
      const lift = mix(0.002 + loose, radius + 0.001, over) - (1 - ends) * 0.03;
      const p = add(hit.point, n, lift);
      const last = rings.at(-1);
      if (last && distance(last.p, p) < STEP) continue;
      const corner =
        skin.indices[hit.t * 3 + hit.bary.indexOf(Math.max(...hit.bary))];
      rings.push({ p, n, corner, s: last ? last.s + distance(last.p, p) : 0 });
    }
  }
  for (let pass = 0; pass < 2; pass++)
    for (let i = 1; i + 1 < rings.length; i++)
      rings[i].p = rings[i].p.map(
        (v, k) => (v * 2 + rings[i - 1].p[k] + rings[i + 1].p[k]) / 4,
      );

  const count = rings.length;
  const out = {
    positions: [],
    normals: [],
    uvs: [],
    joints: [],
    weights: [],
    indices: [],
  };
  const span = (count - 1) / STRIPS;
  for (let strip = 0; strip < STRIPS; strip++) {
    const from = Math.round(strip * span),
      to = Math.round((strip + 1) * span);
    for (let i = from; i <= to; i++) {
      const { p, n, corner, s } = rings[i];
      const along = normalize(
        sub(rings[Math.min(count - 1, i + 1)].p, rings[Math.max(0, i - 1)].p),
      );
      const up = normalize(add(n, along, -dot(n, along)));
      const right = cross(along, up);
      // Slack here, pinched there.
      const pinch =
        Math.max(0, Math.cos(s * 190 + noise(s * 20, 2, 5) * 4)) ** 6;
      const size = radius * (1 + noise(s * 28, 7, 3) * 0.22 - pinch * 0.17);
      for (let k = 0; k <= SIDES; k++) {
        const angle = (k / SIDES) * Math.PI * 2;
        const m = add(
          up.map((v) => -v * Math.cos(angle)),
          right,
          Math.sin(angle),
        );
        out.positions.push(...add(p, m, size));
        out.normals.push(...m);
        out.uvs.push(
          mix(0.02, 0.98, (i - from) / (to - from)),
          (strip + mix(0.05, 0.95, k / SIDES)) / STRIPS,
        );
        out.joints.push(...skin.joints.slice(corner * 4, corner * 4 + 4));
        out.weights.push(...skin.weights.slice(corner * 4, corner * 4 + 4));
        if (i === to || k === SIDES) continue;
        const v = out.positions.length / 3 - 1,
          w = v + SIDES + 1;
        out.indices.push(v, w, v + 1, v + 1, w, w + 1);
      }
    }
  }
  const mesh = { face: {} };
  for (const key of ["positions", "normals", "uvs", "joints", "weights"])
    mesh[key] = skin[key].constructor.from(out[key]);
  mesh.part = new skin.part.constructor(out.positions.length / 3).fill(part);
  mesh.indices = Uint32Array.from(out.indices);
  return mesh;
}
