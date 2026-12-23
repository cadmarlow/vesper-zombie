// What a round, a blast, a mouthful of bile or a body coming up from below
// leaves behind. `bullet` (decay.mjs) is the round in plaster. Millimetres, y
// downwards.
import { clamp, fault, hash, mix, step } from "../sheet.mjs";
import { splat } from "./blood.mjs";

const TAU = Math.PI * 2;
const three = (s) => [s.field(), s.field(), s.field()];
const bell = (x, width) => Math.exp(-((x / width) ** 2));

function stage(s, r, seed, scale) {
  const noise = (size, octaves, k) =>
    s.fbm(size * scale, { octaves, seed: seed + k, gain: 0.58 });
  const cx = (s.metres * 500 + (r() - 0.5) * 4) * s.mm,
    cy = s.h * 0.5 + (r() - 0.5) * 4 * s.mm;
  return {
    mid: noise(40, 5, 2),
    rag: noise(9, 5, 3),
    fine: noise(2.6, 3, 4),
    at: [cx / s.mm, cy / s.mm],
    away: s.field((i, x, y) => Math.hypot(x - cx, y - cy) / s.mm),
    angle: s.field((i, x, y) => Math.atan2(y - cy, x - cx)),
  };
}
/** Cracks leaving a point: `count` of them, `reach` millimetres long. */
function rays(r, [cx, cy], count, near, reach, radius, rough = 0.12) {
  const paths = [];
  for (let k = 0; k < count; k++) {
    const a = ((k + 0.15 + r() * 0.7) / count) * TAU,
      long = reach * (0.45 + 0.75 * r() ** 1.4);
    paths.push(
      ...fault(
        r,
        [cx + Math.cos(a) * near, cy + Math.sin(a) * near],
        [cx + Math.cos(a) * long, cy + Math.sin(a) * long],
        radius * (0.6 + 0.6 * r()),
        { branches: r() < 0.45 ? 1 : 0, pace: 3, rough },
      ),
    );
  }
  return paths;
}

// Sheet metal: pushed in, pierced, its paint burst off around the hole.
export function dent(s, r, { seed, size }) {
  const { mid, rag, fine, at, away } = stage(s, r, seed, 0.35);
  const flake = s.fracture(4.2, { seed: seed + 7, wobble: 0.2, spread: 1.3 }),
    line = s.strokes(rays(r, at, 9, size, size * 3.6, 0.28, 0.08), 3),
    brush = s.fbm(0.9, { octaves: 3, seed: seed + 9, stretch: [18, 1] });
  const alpha = s.field(),
    rough = s.field(0.8),
    height = s.field(),
    color = three(s);
  for (let i = 0; i < s.n; i++) {
    const d = away[i] * (1 + 0.06 * mid[i]);
    const hole = 1 - step(size * 0.56, size * 0.56 + 0.7, d + 0.5 * rag[i]),
      dish = bell(d, size * 2),
      lip = bell(d - size * 0.82, 1.3);
    const chip = d + 6 * (hash(flake.id[i], 1) - 0.5) + 0.5 * rag[i];
    const bare = 1 - step(size * 1.9, size * 1.9 + 0.5, chip),
      open = (1 - step(-0.1, 0.3, line.d[i] + 0.1 * fine[i])) * (1 - bare);
    const lead = bell(d - size, 2.4) * (0.7 + 0.4 * rag[i]);
    const border = bare * bell(chip - size * 1.9 + 0.5, 0.7);
    height[i] = -dish * 3.4 - hole * 6 + lip * 1.5 - bare * 0.3 - open * 0.2;
    alpha[i] = clamp(Math.max(bare, open * 0.85, dish * 0.4 - 0.05));
    rough[i] = mix(mix(0.82, 0.36, bare), 0.6, clamp(lead));
    for (let c = 0; c < 3; c++) {
      let v = mix(
        [0.018, 0.016, 0.014][c],
        [0.43, 0.425, 0.41][c] * (0.72 + 0.3 * brush[i] + 0.12 * fine[i]),
        bare,
      );
      v = mix(v, [0.1, 0.1, 0.103][c], clamp(lead) * 0.75);
      v = mix(v, [0.11, 0.05, 0.02][c], border * 0.7);
      color[c][i] = mix(v, 0.003, hole);
    }
  }
  return { color, alpha, rough, height, reach: 8, strength: 1.2 };
}

// Boards: the grain runs along y and tears that way, pale and dry inside.
export function splinter(s, r, { seed, size }) {
  const { mid, rag, fine, at, away } = stage(s, r, seed, 0.4),
    [cx, cy] = at;
  const grain = s.fbm(1.7, { octaves: 4, seed: seed + 8, stretch: [1, 26] });
  const tear = (count, long, radius) =>
    Array.from({ length: count }, () => {
      const side = r() < 0.5 ? -1 : 1,
        x = cx + (r() + r() - 1) * size * 1.25,
        reach = size * long * (0.35 + 0.8 * r()),
        lean = (r() - 0.5) * 0.09 + ((x - cx) / size) * 0.03;
      const from = cy + side * size * (0.1 + 0.5 * r());
      return [0, 0.35, 0.7, 1].map((t) => [
        x + lean * reach * t + (r() - 0.5) * 0.7,
        from + side * reach * t,
        radius * (0.7 + 0.6 * r()) * (1 - 0.92 * t),
      ]);
    });
  const raw = s.strokes(tear(30, 5.4, 1.9), 4),
    gap = s.strokes(tear(13, 6.6, 0.7), 3);
  const alpha = s.field(),
    rough = s.field(0.9),
    height = s.field(),
    color = three(s);
  s.field((i, x, y) => {
    const dx = x / s.mm - cx,
      dy = y / s.mm - cy;
    const d = Math.hypot(dx, dy * 0.62) * (1 + 0.1 * mid[i]);
    const hole = 1 - step(size * 0.5, size * 0.5 + 1.2, d + 0.9 * rag[i]),
      torn = Math.max(
        1 - step(-0.3, 0.4, raw.d[i] + 0.35 * rag[i]),
        1 - step(size * 1.02, size * 1.02 + 1.4, d + 1.6 * grain[i]),
      ),
      open = 1 - step(-0.2, 0.25, gap.d[i] + 0.15 * fine[i]);
    const lift = raw.k[i] < 0 ? 0 : hash(raw.k[i], seed);
    const smear = bell(d - size * 0.62, 1.7);
    alpha[i] = clamp(Math.max(torn, open * 0.9, hole, 0.22 * bell(d, 16)));
    height[i] =
      torn * (1.5 * lift - 0.9 + 0.55 * grain[i]) - hole * 8 - open * 1.8;
    for (let c = 0; c < 3; c++) {
      let v = mix(
        [0.05, 0.034, 0.021][c],
        [0.47, 0.32, 0.178][c] *
          (0.74 + 0.24 * grain[i] + 0.3 * lift - 0.1 * fine[i]),
        torn,
      );
      v = mix(v, [0.055, 0.045, 0.038][c], clamp(smear) * 0.8);
      color[c][i] = mix(v, [0.012, 0.008, 0.005][c], Math.max(hole, open));
    }
    return 0;
  });
  return { color, alpha, rough, height, reach: 7, strength: 1.2 };
}

// Cloth, paper, leather, plastic: a small burnt hole and its loose threads.
export function fray(s, r, { seed, size }) {
  const { mid, rag, fine, at, away } = stage(s, r, seed, 0.3);
  const threads = Array.from({ length: 34 }, () => {
    const a = r() * TAU,
      from = size * (0.7 + 0.5 * r()),
      long = size * (0.35 + 0.9 * r()),
      inward = r() < 0.55 ? -1 : 1,
      bend = (r() - 0.5) * 1.1;
    return [0, 0.5, 1].map((t) => {
      const q = from + inward * long * t * 0.8,
        w = a + bend * t * 0.5;
      return [at[0] + Math.cos(w) * q, at[1] + Math.sin(w) * q, 0.3 - 0.14 * t];
    });
  });
  const line = s.strokes(threads, 2);
  const alpha = s.field(),
    rough = s.field(0.95),
    height = s.field(),
    color = three(s);
  for (let i = 0; i < s.n; i++) {
    const d = away[i] * (1 + 0.16 * mid[i]) + 0.8 * rag[i];
    const hole = 1 - step(size * 0.8, size * 0.8 + 0.9, d),
      singe = bell(Math.max(0, d - size), 3.2),
      hair = 1 - step(-0.1, 0.2, line.d[i]);
    alpha[i] = clamp(Math.max(hole, singe * 0.85, hair * 0.9));
    height[i] = -hole * 4 + singe * 0.5 + hair * 0.8;
    for (let c = 0; c < 3; c++)
      color[c][i] = mix(
        mix([0.035, 0.026, 0.019][c], 0.0035, hole),
        [0.2, 0.18, 0.15][c] * (0.8 + 0.3 * fine[i]),
        hair * 0.8,
      );
  }
  return { color, alpha, rough, height, reach: 5, strength: 1 };
}

// Glazed tile: the glaze jumps off in angular plates and bares the clay.
export function shard(s, r, { seed, size }) {
  const { mid, rag, fine, at, away } = stage(s, r, seed, 0.4);
  const plate = s.fracture(11, { seed: seed + 7, wobble: 0.05, spread: 1.4 }),
    line = s.strokes(rays(r, at, 8, size * 0.8, size * 4.6, 0.42, 0.07), 3),
    grit = s.cells(1.9, { seed: seed + 8, jitter: 1 });
  const alpha = s.field(),
    rough = s.field(0.92),
    height = s.field(),
    color = three(s);
  // A plate leaves in one piece: decided at its mean distance to the round.
  const sum = new Map();
  for (let i = 0; i < s.n; i++) {
    const q = sum.get(plate.id[i]) || [0, 0];
    q[0] += away[i];
    q[1]++;
    sum.set(plate.id[i], q);
  }
  const gone = (id) => {
    const [total, count] = sum.get(id);
    return total / count < size * (1.05 + 0.75 * (hash(id, 3) - 0.4)) ? 1 : 0;
  };
  for (let i = 0; i < s.n; i++) {
    const id = plate.id[i],
      d = away[i] * (1 + 0.08 * mid[i]);
    const bare = Math.max(gone(id), 1 - step(size * 0.62, size * 0.62 + 1, d)),
      pit = 1 - step(size * 0.3, size * 0.52, d + 1.4 * rag[i]),
      open = 1 - step(-0.12, 0.22, line.d[i] + 0.1 * fine[i]),
      edge = bare * (1 - step(0.2, 1.1, plate.edge[i])),
      dust =
        0.36 * Math.exp(-Math.max(0, d - size) / 16) * (0.6 + 0.6 * mid[i]);
    alpha[i] = clamp(Math.max(bare, open * 0.9, dust));
    height[i] =
      -bare * (2.2 + 0.5 * rag[i] - 0.5 * grit.near[i]) - pit * 5 - open * 0.7;
    for (let c = 0; c < 3; c++) {
      let v =
        [0.31, 0.235, 0.165][c] * (0.8 + 0.2 * rag[i] - 0.16 * grit.near[i]);
      // Outside, only the pale powder of the clay.
      if (!bare) v = [0.42, 0.385, 0.32][c];
      v = mix(v, [0.52, 0.49, 0.43][c], edge * 0.7);
      v = mix(v, [0.05, 0.042, 0.036][c], pit * 0.85);
      color[c][i] = mix(v, [0.016, 0.013, 0.01][c], open * (1 - bare * 0.5));
    }
  }
  return { color, alpha, rough, height, reach: 8, strength: 1.3 };
}

// Building stone: a shallow shell-shaped break, fresh and paler than its skin.
export function spall(s, r, { seed, size }) {
  const { mid, rag, fine, at, away } = stage(s, r, seed, 0.45);
  const facet = s.fracture(8, { seed: seed + 7, wobble: 0.12, spread: 1.4 }),
    line = s.strokes(rays(r, at, 5, size * 0.8, size * 2.5, 0.34, 0.16), 3);
  const alpha = s.field(),
    rough = s.field(0.95),
    height = s.field(),
    color = three(s);
  for (let i = 0; i < s.n; i++) {
    const id = facet.id[i],
      d =
        away[i] * (1 + 0.14 * mid[i]) + 5 * (hash(id, 1) - 0.5) + 0.7 * rag[i];
    const shell = 1 - step(size - 0.5, size + 0.8, d),
      pit = 1 - step(size * 0.12, size * 0.42, away[i] + 1.2 * rag[i]),
      open = 1 - step(-0.12, 0.22, line.d[i] + 0.1 * fine[i]),
      dust =
        0.4 * Math.exp(-Math.max(0, d - size) / 13) * (0.55 + 0.6 * mid[i]);
    const deep = clamp(1 - away[i] / (size * 1.05));
    alpha[i] = clamp(Math.max(shell, open * 0.8, dust));
    height[i] =
      -shell * (0.8 + 5.4 * deep + 1.3 * hash(id, 2) - 0.6 * rag[i]) -
      pit * 3 -
      open * 0.5;
    for (let c = 0; c < 3; c++) {
      let v =
        [0.375, 0.352, 0.305][c] *
        (0.76 + 0.34 * hash(id, 4) + 0.14 * rag[i] + 0.1 * fine[i]);
      v = mix(v, [0.09, 0.085, 0.08][c], clamp(pit) * 0.7);
      color[c][i] = mix(v, [0.03, 0.027, 0.022][c], open * (1 - shell));
    }
  }
  return { color, alpha, rough, height, reach: 9, strength: 1.2 };
}

// Glass: crushed white where it was hit, long straight cracks, a few rings.
export function star(s, r, { seed, size }) {
  const { mid, rag, fine, at, away } = stage(s, r, seed, 0.4),
    [cx, cy] = at;
  const spokes = 13,
    paths = [],
    ends = [];
  for (let k = 0; k < spokes; k++) {
    const a = ((k + 0.2 + 0.6 * r()) / spokes) * TAU,
      long = size * (8 + 13 * r() ** 1.3);
    ends.push([a, long]);
    paths.push(
      ...fault(
        r,
        [cx + Math.cos(a) * size, cy + Math.sin(a) * size],
        [cx + Math.cos(a) * long, cy + Math.sin(a) * long],
        0.42,
        { branches: r() < 0.5 ? 1 : 0, pace: 9, rough: 0.05 },
      ),
    );
  }
  for (const ring of [2.1, 3.9, 6.8, 10.5])
    for (let k = 0; k < spokes; k++) {
      const [a, one] = ends[k],
        [b, two] = ends[(k + 1) % spokes];
      const q = size * ring * (0.9 + 0.2 * r());
      if (q > one || q > two || r() < 0.28) continue;
      paths.push(
        ...fault(
          r,
          [cx + Math.cos(a) * q, cy + Math.sin(a) * q],
          [cx + Math.cos(b) * q * 1.03, cy + Math.sin(b) * q * 1.03],
          0.3,
          { pace: 7, rough: 0.05 },
        ),
      );
    }
  const line = s.strokes(paths, 3);
  const alpha = s.field(),
    rough = s.field(0.32),
    height = s.field(),
    color = three(s);
  for (let i = 0; i < s.n; i++) {
    const d = away[i] * (1 + 0.1 * mid[i]) + 0.6 * rag[i];
    const hole = 1 - step(size * 0.62, size * 0.62 + 0.6, d),
      crush = bell(Math.max(0, d - size * 0.6), size * 0.75),
      open = 1 - step(-0.15, 0.3, line.d[i]);
    alpha[i] = clamp(
      Math.max(
        hole,
        crush * (0.75 + 0.3 * fine[i]),
        open * (0.95 - 0.3 * line.t[i]),
        0.05 * bell(d, size * 9),
      ),
    );
    height[i] = -hole * 3 - open * 0.8 + crush * fine[i] * 0.7;
    rough[i] = 0.3 + 0.4 * crush;
    for (let c = 0; c < 3; c++)
      color[c][i] = mix(
        [0.5, 0.56, 0.55][c] * (0.9 + 0.3 * fine[i] * crush),
        0.004,
        hole,
      );
  }
  return { color, alpha, rough, height, reach: 4, strength: 0.7 };
}

// A grenade on a floor: a scoured heart, then soot thrown out in rays.
export function blast(s, r, { seed }) {
  const { mid, rag, fine, away, angle } = stage(s, r, seed, 2.4);
  const strip = s.fbm(150, { octaves: 6, seed: seed + 5, gain: 0.68 }),
    grit = s.cells(9, { seed: seed + 6, jitter: 1 });
  const alpha = s.field(),
    rough = s.field(1),
    height = s.field(),
    color = three(s),
    R = s.metres * 500;
  for (let i = 0; i < s.n; i++) {
    const q = away[i] / R;
    // The same strip of noise read by direction: it streaks outward.
    const a = (angle[i] / TAU + 0.5) * s.w,
      ray =
        s.at(strip, a, s.h * (0.2 + 0.05 * q)) * 0.75 +
        s.at(strip, a * 3, s.h * (0.7 + 0.08 * q)) * 0.55;
    const reach = 0.66 + 0.26 * ray + 0.07 * mid[i];
    const soot = clamp(1 - step(reach * 0.3, reach * 1.2, q)) ** 0.9,
      heart = 1 - step(0.045, 0.17, q + 0.035 * rag[i] + 0.02 * mid[i]),
      id = grit.id[i],
      bit =
        hash(id, 1) < 0.34 * (1 - q)
          ? 1 - step(0.8, 1.2 + 2.6 * hash(id, 2) ** 2, grit.near[i])
          : 0;
    alpha[i] = clamp(
      Math.max(
        soot * (0.93 + 0.12 * rag[i]),
        heart * 0.95,
        bit * step(0.95, 0.6, q) * 0.9,
      ),
    );
    const pale = heart * (0.3 + 0.4 * rag[i]);
    height[i] = -heart * (5 + 3 * rag[i]) + bit * 1.6 + soot * 0.12 * fine[i];
    for (let c = 0; c < 3; c++) {
      let v = mix(
        [0.052, 0.043, 0.035][c],
        [0.0062, 0.0057, 0.0053][c],
        clamp(soot * 1.6 + 0.2 * rag[i]),
      );
      v = mix(v, [0.17, 0.155, 0.13][c], clamp(pale));
      v = mix(
        v,
        [0.12, 0.108, 0.09][c] * (0.4 + hash(id, 3)),
        bit * (0.4 + 0.5 * hash(id, 4)),
      );
      color[c][i] = v * (1 + 0.16 * fine[i]);
    }
  }
  return { color, alpha, rough, height, reach: 12, strength: 1 };
}

// Ground pushed up from below: clods around a hollow, still damp.
export function churn(s, r, { seed }) {
  const { mid, rag, fine, away } = stage(s, r, seed, 1.6);
  const broad = s.fbm(420, { octaves: 4, seed: seed + 1 });
  const big = s.cells(64, { seed: seed + 5, jitter: 1 }),
    small = s.cells(24, { seed: seed + 6, jitter: 1 });
  const alpha = s.field(),
    rough = s.field(0.94),
    height = s.field(),
    color = three(s),
    R = s.metres * 500;
  const clod = (net, i, size, chance) => {
    const id = net.id[i],
      radius = size * (0.3 + 0.34 * hash(id, 2));
    if (hash(id, 1) > chance) return 0;
    const q = net.near[i] / radius + 0.24 * rag[i] + 0.14 * mid[i];
    return q < 1 ? Math.sqrt(1 - q * q) * radius : 0;
  };
  for (let i = 0; i < s.n; i++) {
    const q = away[i] / R + 0.2 * broad[i] + 0.09 * mid[i];
    const inside = 1 - step(0.55, 0.72, q),
      ring = bell(q - 0.5, 0.2),
      hollow = 1 - step(0.06, 0.4, q);
    const chance = clamp(1.12 - step(0.45, 1, q) * 1.05);
    const lump = Math.max(
      clod(big, i, 64, chance * 0.8),
      clod(small, i, 24, chance),
    );
    const body = step(0.4, 3, lump);
    alpha[i] = clamp(Math.max(inside, body * step(1.12, 0.86, q)));
    height[i] =
      lump * 0.55 + ring * 9 - hollow * 20 + (2.2 * rag[i] + fine[i]) * inside;
    const damp = clamp(0.55 * hollow + 0.35 - 0.05 * lump + 0.25 * mid[i]);
    rough[i] = mix(0.97, 0.62, damp * (1 - body));
    for (let c = 0; c < 3; c++)
      color[c][i] =
        mix([0.074, 0.054, 0.036][c], [0.02, 0.0145, 0.0095][c], damp) *
        (1 + 0.24 * rag[i] + 0.16 * fine[i]);
  }
  return { color, alpha, rough, height, reach: 26, strength: 1.5 };
}

// What a bloated body throws up: thick, yellow and green, with darker clots.
export async function bile(s, r, options) {
  const layers = await splat(s, r, options);
  const curd = s.fbm(16, { octaves: 5, seed: options.seed + 31, gain: 0.6 }),
    clot = s.cells(13, { seed: options.seed + 32, jitter: 1 });
  for (let i = 0; i < s.n; i++) {
    const id = clot.id[i],
      thick = step(0.45, 0.95, layers.alpha[i]),
      lump =
        hash(id, 1) < 0.3
          ? (1 - step(1.4, 2.2 + 2.4 * hash(id, 2), clot.near[i])) * thick
          : 0,
      foam = step(0.35, 1.1, curd[i]) * thick;
    for (let c = 0; c < 3; c++) {
      let v = mix(
        [0.165, 0.135, 0.042][c],
        [0.066, 0.062, 0.017][c],
        clamp(0.5 + 0.55 * curd[i]),
      );
      v = mix(v, [0.34, 0.31, 0.16][c], foam * 0.55);
      layers.color[c][i] = mix(v, [0.055, 0.02, 0.012][c], lump);
    }
    layers.rough[i] = mix(0.16, 0.45, foam);
    layers.height[i] += lump * 1.4 + foam * 0.4;
  }
  return layers;
}
