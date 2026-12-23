// What damp, fire, bullets and fingernails do to a wall. Millimetres, y
// downwards.
import { clamp, fault, hash, mix, step } from "../sheet.mjs";
import { patchwork, scan } from "../scan.mjs";

const three = (s) => [s.field(), s.field(), s.field()];

const noise = (s, seed, scale = 1) => ({
  broad: s.fbm(210 * scale, { octaves: 4, seed: seed + 1 }),
  mid: s.fbm(56 * scale, { octaves: 6, seed: seed + 2, gain: 0.55 }),
  rag: s.fbm(12 * scale, { octaves: 5, seed: seed + 3, gain: 0.6 }),
  fine: s.fbm(3.4 * scale, { octaves: 3, seed: seed + 4, gain: 0.6 }),
});

// Water that came through at the top of the cell and ran down.
//   kind "rust": brown trickles, "damp": a dark wet sheet with white salts,
//   "grime": black soot-laden streaks.
export function leak(s, r, { kind, count, width, seed }) {
  const { broad, mid, rag, fine } = noise(s, seed);
  const streaks = [
    [5, 60, 2],
    [16, 26, 3],
    [60, 8, 3],
  ].map(([thin, long, octaves], k) =>
    s.fbm(thin, { octaves, seed: seed + 10 + k, stretch: [1, long] }),
  );
  // Where it comes through, how much of it, and the runs that leave from there.
  const source = s.field(),
    W = s.metres * 1000,
    H = s.h / s.mm,
    paths = [];
  for (let k = 0; k < count; k++) {
    const u = 0.5 + (r() + r() - 1) * width * 0.5,
      half = 5 + 46 * r() ** 2,
      amount = 0.35 + 0.65 * r(),
      x0 = u * s.w;
    for (
      let x = Math.max(0, Math.floor(x0 - half * 2 * s.mm));
      x < Math.min(s.w, x0 + half * 2 * s.mm);
      x++
    ) {
      const q =
        amount *
        Math.exp(-(((x - x0) / s.mm / half) ** 2)) *
        (0.75 + 0.35 * rag[x]);
      if (q > source[x]) source[x] = q;
    }
    // They leave the same crack close together, then part.
    for (let q = 0; q < 1.5 + half / 11; q++) {
      const path = [],
        first = H * (0.02 + 0.12 * r() ** 1.5),
        long = H * (0.1 + 0.82 * r() ** 1.5) * (0.6 + 0.4 * amount),
        radius = 1.2 + 5.5 * r() ** 2.6,
        aside = (r() + r() - 1) * half;
      let x = u * W + aside * 0.45,
        lean = aside * 0.02;
      for (let y = 0; y < long && first + y < H; y += 22) {
        path.push([
          x,
          first + y,
          radius * (1.2 - 0.6 * (y / long)) * (0.75 + 0.5 * r()),
        ]);
        lean = lean * 0.86 + (r() - 0.5) * 1.3;
        x += lean;
      }
      if (path.length > 1) paths.push(path);
    }
  }
  const wet = s.blur(
      s.drain(source, H * 0.36, { wander: 0.4, seed: seed + 20, size: 90 }),
      kind === "damp" ? 9 : 2.2,
    ),
    runs = s.strokes(paths, 9);
  const line = s.field((i) =>
    runs.k[i] < 0
      ? 0
      : (0.55 + 0.45 * hash(runs.k[i], seed)) *
        step(7, -3.5, runs.d[i] + 2 * rag[i]) *
        step(0, 0.1, runs.t[i]) *
        (1 - 0.8 * runs.t[i]) ** 0.8,
  );
  const alpha = s.field(),
    rough = s.field(),
    height = s.field(),
    color = three(s);
  s.field((i, x, y) => {
    const down = y / s.h;
    const veins =
      0.55 * streaks[0][i] + 0.6 * streaks[1][i] + 0.5 * streaks[2][i];
    const ceiling =
      Math.exp(-down * 13) *
      step(0.6, 0.12, Math.abs(x / s.w - 0.5) + 0.2 * mid[i] + 0.12 * broad[i]);
    let soak = clamp(
      wet[i] * 1.25 +
        0.75 * ceiling +
        0.42 * veins * (0.2 + wet[i]) -
        0.16 * down +
        0.12 * mid[i] * wet[i],
    );
    soak *= step(1.02, 0.72, down + 0.12 * streaks[1][i] + 0.06 * rag[i]);
    const run = clamp(
      line[i] *
        (0.9 + 0.5 * streaks[0][i] + 0.3 * streaks[1][i]) *
        step(1, 0.82, down + 0.1 * rag[i]),
    );
    // The top is ragged too: nothing says that a ceiling will hide it.
    const top = step(0.004, 0.05, down + 0.022 * mid[i] + 0.012 * rag[i]);
    // Each run leaves what it carried along its two borders.
    const border =
      Math.exp(-(((soak - 0.24) / 0.1) ** 2)) *
      step(-0.5, 0.6, rag[i] + mid[i]);
    if (kind === "rust") {
      const load = clamp(soak * 0.95 + run * 0.62 + 0.25 * border);
      for (let c = 0; c < 3; c++)
        color[c][i] =
          mix(
            [0.225, 0.098, 0.035][c],
            [0.066, 0.028, 0.0135][c],
            step(0.25, 0.95, load + 0.2 * rag[i]),
          ) *
          (1 + 0.16 * rag[i] + 0.1 * fine[i]);
      alpha[i] = clamp(1.25 * load ** 1.1) * 0.92 * top;
      rough[i] = 0.84 + 0.06 * rag[i];
      height[i] = 0.12 * load * (1 + rag[i]);
    } else if (kind === "damp") {
      const salt = border * step(0.1, 0.8, mid[i] + 0.5 * rag[i] + 0.2) * 0.8;
      for (let c = 0; c < 3; c++) {
        const dark = [0.05, 0.043, 0.031][c] * (1 + 0.2 * mid[i]);
        color[c][i] = mix(
          mix(
            dark,
            [0.021, 0.022, 0.016][c],
            step(0.45, 0.95, soak + 0.35 * mid[i]),
          ),
          [0.36, 0.335, 0.28][c] * (1 + 0.2 * fine[i]),
          salt,
        );
      }
      alpha[i] =
        clamp(0.8 * step(0.02, 0.75, soak + 0.5 * run) + 0.5 * salt) * top;
      rough[i] = mix(
        mix(0.72, 0.3, step(0.35, 0.95, soak + 0.6 * run)),
        0.95,
        salt,
      );
      height[i] = 0.25 * salt * (1 + rag[i] + fine[i]);
    } else {
      const load = clamp(soak * 0.9 + run * 0.66);
      for (let c = 0; c < 3; c++)
        color[c][i] =
          mix(
            [0.062, 0.052, 0.038][c],
            [0.017, 0.0155, 0.0125][c],
            step(0.2, 0.85, load + 0.2 * rag[i]),
          ) *
          (1 + 0.15 * rag[i]);
      alpha[i] = clamp(1.15 * load ** 1.15) * 0.92 * top;
      rough[i] = mix(0.88, 0.62, run);
      height[i] = 0.08 * load * (1 + rag[i]);
    }
    return 0;
  });
  return { color, alpha, rough, height };
}

// Black mould: round colonies of every size, merged where it is wettest.
export function mold(s, r, { spots, seed }) {
  const { broad, mid, rag, fine } = noise(s, seed);
  const W = s.metres * 1000,
    H = s.h / s.mm;
  const damp = s.field((i, x, y) => {
    let best = 0;
    for (const [cx, cy, radius] of spots)
      best = Math.max(
        best,
        1 - Math.hypot(x / s.mm - cx * W, y / s.mm - cy * H) / radius,
      );
    return best + 0.36 * broad[i] + 0.3 * mid[i] + 0.1 * rag[i];
  });
  const alpha = s.field(),
    height = s.field(),
    dark = s.field(),
    ring = s.field();
  // Colonies of 4 generations: rare large ones, countless small ones.
  for (const [size, k, share] of [
    [62, 1, 0.5],
    [27, 2, 0.62],
    [12, 3, 0.75],
    [5.5, 4, 0.8],
  ]) {
    const cell = s.cells(size, { seed: seed + 30 + k, jitter: 1 });
    for (let i = 0; i < s.n; i++) {
      const q = cell.id[i];
      const live = damp[i] - (1 - share) - 0.42 * hash(q, k);
      if (live <= 0) continue;
      const radius =
        size *
        (0.14 + 0.42 * hash(q, k + 9) ** 1.4) *
        Math.min(1, 0.45 + live * 1.6);
      const d = (cell.near[i] * (1 + 0.24 * rag[i] + 0.16 * fine[i])) / radius;
      if (d > 1.7) continue;
      const body =
        (1 - step(0.45, 1.05, d + 0.22 * fine[i])) *
        (0.6 + 0.4 * hash(q, k + 20));
      dark[i] = Math.max(dark[i], body);
      alpha[i] = Math.max(
        alpha[i],
        body,
        0.32 * (1 - step(0.8, 1.7, d)) * Math.min(1, live * 3),
      );
      if (k < 3)
        ring[i] = Math.max(
          ring[i],
          Math.exp(-(((d - 0.62) / 0.16) ** 2)) * body,
        );
      height[i] = Math.max(height[i], body * 0.5 * (1 - 0.5 * d));
    }
  }
  const rough = s.field(),
    color = three(s);
  for (let i = 0; i < s.n; i++) {
    const veil = 0.4 * step(0.3, 1.1, damp[i] + 0.25 * mid[i]);
    alpha[i] = clamp(
      Math.max(alpha[i] * 0.96, veil) + 0.08 * fine[i] * alpha[i],
    );
    for (let c = 0; c < 3; c++) {
      let v = mix(
        [0.066, 0.063, 0.043][c],
        [0.0125, 0.0138, 0.0105][c],
        clamp(dark[i] * 1.15),
      );
      v = mix(v, [0.082, 0.09, 0.066][c], ring[i] * 0.5);
      color[c][i] = v * (1 + 0.2 * fine[i] + 0.15 * rag[i]);
    }
    rough[i] = 0.95;
    height[i] = height[i] * (1 + 0.8 * fine[i]);
  }
  return { color, alpha, rough, height };
}

// A crack that opened in plaster or stone and took chips with it.
// `runs`: [x0, y0, x1, y1, radius in mm, branches], in shares of the cell.
export async function crack(
  s,
  r,
  { runs, chips = 1, tone = [0.31, 0.275, 0.215], seed },
) {
  const { broad, mid, rag, fine } = noise(s, seed);
  const W = s.metres * 1000,
    H = s.h / s.mm;
  const grit = patchwork(s, await scan("concrete"), {
    scale: 0.5,
    patch: 120,
    crop: [0, 0, 1024, 730],
    even: 60,
    seed: seed + 5,
  });
  const paths = runs.flatMap(([x0, y0, x1, y1, radius, branches]) =>
    fault(r, [x0 * W, y0 * H], [x1 * W, y1 * H], radius, { branches }),
  );
  const line = s.strokes(paths, 70);
  // It chips in bunches, where the wall moved, in plates that follow the line.
  const bunch = s.fbm(260, { octaves: 3, seed: seed + 6 }),
    plate = s.fracture(19, { seed: seed + 7, wobble: 0.2, spread: 1.8 });
  const vote = new Float32Array(plate.count),
    many = new Float32Array(plate.count);
  for (let i = 0; i < s.n; i++) {
    const k = plate.id[i];
    vote[k] +=
      chips * (34 * step(-0.05, 0.9, bunch[i] + 0.35 * mid[i]) - 2) - line.d[i];
    many[k]++;
  }
  const out = new Uint8Array(s.n),
    kept = new Uint8Array(s.n);
  for (let i = 0; i < s.n; i++) {
    const k = plate.id[i];
    (vote[k] / many[k] > 5 * hash(k, 3) ? out : kept)[i] = 1;
  }
  const inside = s.scale(s.distance(kept), 1 / s.mm),
    outside = s.scale(s.distance(out), 1 / s.mm);
  const alpha = s.field(),
    rough = s.field(0.94),
    height = s.field(),
    color = three(s);
  for (let i = 0; i < s.n; i++) {
    const d = line.d[i] + 0.5 * rag[i];
    const open = 1 - step(-0.6, 0.5, d),
      bare = step(0.2, 1.6, inside[i] + 0.7 * rag[i] + 0.4 * fine[i]);
    // A few plates around the gap are loose but still hold.
    const loose =
      (1 - step(0.1, 0.9, plate.edge[i])) *
      step(17, 4, Math.min(outside[i], line.d[i]) + 9 * mid[i]) *
      (1 - bare) *
      0.7;
    const dirt =
      0.42 * Math.exp(-Math.max(0, d) / 5) * (0.75 + 0.6 * mid[i]) * (1 - bare);
    height[i] =
      -bare *
        (2.6 * (1 - Math.exp(-inside[i] / 2)) +
          0.8 * mid[i] +
          0.6 * rag[i] +
          0.25 * fine[i]) -
      open * 3.4 -
      loose * 0.6;
    if (!bare) height[i] += 0.5 * Math.exp(-outside[i] / 1.4);
    alpha[i] = clamp(Math.max(open, bare, loose, dirt));
    // The broken lip is in shadow above and keeps dust below.
    const lip = bare * Math.exp(-inside[i] / 1.6);
    for (let c = 0; c < 3; c++) {
      let v = bare
        ? tone[c] *
          (0.35 + 0.65 * grit.l[i]) *
          (1 + 0.2 * mid[i] + 0.16 * rag[i] + 0.1 * broad[i]) *
          (1 - 0.45 * lip)
        : [0.055, 0.047, 0.036][c];
      v = mix(v, [0.0115, 0.01, 0.008][c], Math.max(open, loose));
      color[c][i] = v;
    }
  }
  return { color, alpha, rough, height, reach: 9, strength: 1.2 };
}

// Smoke licking up a wall from a flame below the cell.
export function soot(s, r, { lean = 0, seed }) {
  const { broad, mid, rag, fine } = noise(s, seed, 1.2);
  const curl = s.fbm(330, { octaves: 4, seed: seed + 6, stretch: [1, 1.7] });
  const drift = s.warp(
    s.fbm(80, { octaves: 5, seed: seed + 7, stretch: [1, 2.6] }),
    curl,
    broad,
    70,
  );
  const alpha = s.field(),
    rough = s.field(),
    height = s.field(),
    color = three(s);
  s.field((i, x, y) => {
    const up = 1 - y / s.h,
      v =
        (x / s.w - 0.5 - lean * up * up - 0.09 * curl[i] * up) /
        (0.17 + 0.36 * up ** 0.7);
    const plume =
      Math.exp(-(v * v) * 1.5) *
      step(0, 0.3, up + 0.05 * mid[i]) *
      step(1.04, 0.3, up + 0.2 * drift[i] + 0.05 * mid[i]);
    const load = clamp(plume * (1.2 + 0.62 * drift[i] + 0.26 * mid[i]) - 0.07);
    alpha[i] = clamp(
      0.93 * step(0, 1.05, load) * (0.94 + 0.12 * rag[i]) +
        0.05 * load * fine[i],
    );
    for (let c = 0; c < 3; c++)
      color[c][i] =
        mix(
          [0.05, 0.035, 0.02][c],
          [0.0095, 0.0083, 0.0072][c],
          step(0.1, 0.9, load),
        ) *
        (1 + 0.14 * fine[i]);
    rough[i] = 0.97;
    height[i] = 0.05 * load * fine[i];
    return 0;
  });
  return { color, alpha, rough, height };
}

// Moss: cushions packed side by side, thin and yellow where it dies.
export function moss(s, r, { spots, seed }) {
  const { broad, mid, rag, fine } = noise(s, seed);
  const W = s.metres * 1000,
    H = s.h / s.mm;
  const grown = s.field((i, x, y) => {
    let best = -1;
    for (const [cx, cy, rx, ry] of spots)
      best = Math.max(
        best,
        1 - Math.hypot((x / s.mm - cx * W) / rx, (y / s.mm - cy * H) / ry),
      );
    return best + 0.42 * broad[i] + 0.36 * mid[i] + 0.15 * rag[i];
  });
  const tuft = s.cells(15, {
      seed: seed + 20,
      jitter: 1,
      warp: [rag.map((v) => v * 3 * s.mm), mid.map((v) => v * 6 * s.mm)],
    }),
    sprig = s.cells(3.6, { seed: seed + 21, jitter: 1 });
  const alpha = s.field(),
    rough = s.field(),
    height = s.field(),
    color = three(s);
  for (let i = 0; i < s.n; i++) {
    const k = tuft.id[i];
    const live = grown[i] - 0.34 * hash(k, 1);
    const cover = step(0.06, 0.2, live + 0.09 * fine[i]),
      crumbs =
        hash(sprig.id[i], 2) < 0.5 * step(-0.35, 0.1, live)
          ? 1 - step(0.5, 1.5, sprig.near[i] + 0.4 * fine[i])
          : 0;
    const dome = Math.sqrt(clamp(tuft.edge[i] / 6)),
      star = 1 - clamp(sprig.near[i] / 2.4);
    const lush = step(0.05, 0.75, live);
    height[i] =
      cover * (1.2 + 4.2 * dome * lush + 1.5 * star + 0.9 * fine[i]) +
      crumbs * 0.9;
    alpha[i] = Math.max(cover, crumbs * 0.9, 0.3 * step(-0.3, 0.2, live));
    for (let c = 0; c < 3; c++) {
      let v =
        mix([0.076, 0.062, 0.034][c], [0.036, 0.0375, 0.0185][c], lush) *
        (0.7 + 0.6 * hash(k, 3));
      v *= (0.36 + 0.4 * dome + 0.45 * star) * (1 + 0.2 * fine[i]);
      v = mix(v, [0.03, 0.025, 0.017][c], 1 - Math.max(cover, crumbs));
      color[c][i] = v;
    }
    rough[i] = 0.95;
  }
  return { color, alpha, rough, height, reach: 7, strength: 1.2 };
}

// Splashed and swept dirt along the foot of a wall: the cell stands on the
// floor.
export function dirt(s, r, { level, seed }) {
  const { broad, mid, rag, fine } = noise(s, seed);
  const streak = s.fbm(14, { octaves: 3, seed: seed + 8, stretch: [1, 12] }),
    splash = s.cells(15, { seed: seed + 9, jitter: 1 }),
    fleck = s.cells(6, { seed: seed + 10, jitter: 1 });
  const H = s.h / s.mm;
  const alpha = s.field(),
    rough = s.field(),
    height = s.field(),
    color = three(s);
  s.field((i, x, y) => {
    const up = H - y / s.mm,
      side = Math.min(x, s.w - 1 - x) / s.w;
    const ends = step(0, 0.2, side + 0.05 * broad[i] + 0.03 * mid[i]);
    // Damp climbs to an uneven line and leaves its dirt there.
    const line = level * (1 + 0.42 * broad[i] + 0.2 * mid[i] + 0.05 * rag[i]);
    const wet = step(line + 9, line - 26, up),
      tide =
        Math.exp(-(((up - line) / 7) ** 2)) * step(-0.5, 0.5, mid[i]) +
        0.4 * Math.exp(-(((up - line * 0.62) / 6) ** 2));
    const foot = Math.exp(-up / 48) * (1 + 0.3 * rag[i]),
      veil =
        Math.exp(-up / (level * 1.3)) *
        (0.75 + 0.5 * streak[i] + 0.35 * mid[i]);
    const chance = Math.exp(-up / 210);
    let dots = 0;
    for (const [cell, k, size] of [
      [splash, 1, 4.6],
      [fleck, 3, 1.9],
    ]) {
      const q = cell.id[i];
      if (hash(q, k) < 0.75 * chance)
        dots = Math.max(
          dots,
          1 -
            step(
              0.6,
              1.15,
              (cell.near[i] * (1 + 0.3 * rag[i])) /
                (size * (0.2 + 0.8 * hash(q, k + 1) ** 2)),
            ),
        );
    }
    const load = clamp(
      0.34 * wet + 0.3 * tide + 0.75 * foot + 0.5 * veil + 0.75 * dots - 0.09,
    );
    alpha[i] = clamp(load * 1.05) * ends * 0.94;
    for (let c = 0; c < 3; c++)
      color[c][i] =
        mix(
          [0.088, 0.071, 0.049][c],
          [0.027, 0.0225, 0.0165][c],
          step(0.2, 0.95, load + 0.2 * mid[i]),
        ) *
        (1 + 0.16 * rag[i] + 0.1 * fine[i]);
    rough[i] = mix(0.92, 0.7, wet * step(0.3, 0.9, load));
    height[i] = 0.5 * foot * (1 + rag[i]) + 0.5 * dots + 0.06 * load * fine[i];
    return 0;
  });
  return { color, alpha, rough, height };
}

// Gouges in paint and plaster: crumbled lips, pale dust in the groove.
function gouge(
  s,
  paths,
  seed,
  { tone = [0.44, 0.405, 0.325], stain = 0 } = {},
) {
  const { mid, rag, fine } = noise(s, seed, 0.35);
  const line = s.strokes(paths, 5),
    flake = s.cells(3.4, { seed: seed + 40, jitter: 1 });
  const alpha = s.field(),
    rough = s.field(0.94),
    height = s.field(),
    color = three(s);
  for (let i = 0; i < s.n; i++) {
    const d = line.d[i] + 0.42 * rag[i] + 0.22 * fine[i];
    const chip =
      hash(flake.id[i], 1) < 0.42 ? step(1.7, 0.7, d + 0.5 * mid[i]) : 0;
    const cut = Math.max(1 - step(-0.4, 0.4, d), chip * 0.9);
    // Dirt settled in the deepest part.
    const heart = 1 - step(-1.5, -0.3, d + 0.4 * fine[i]);
    const dust =
      0.3 * Math.exp(-Math.max(0, d) / 1.7) * step(-0.3, 0.6, mid[i]);
    alpha[i] = clamp(Math.max(cut, dust));
    const red = stain * step(0.45, 0.95, line.t[i] + 0.28 * mid[i]) * cut;
    for (let c = 0; c < 3; c++) {
      let v =
        tone[c] * (1 + 0.16 * fine[i] + 0.12 * rag[i]) * (1 - 0.82 * heart);
      v = mix(v, [0.07, 0.014, 0.008][c], red * 0.85);
      color[c][i] = v;
    }
    height[i] =
      -1.1 * cut -
      1.1 * heart +
      0.22 * Math.exp(-(((d - 0.7) / 0.5) ** 2)) +
      0.12 * fine[i] * cut;
  }
  return { color, alpha, rough, height, reach: 3, strength: 1, gain: 1 };
}

// Nails dragged down a wall, again and again.
export function scratch(s, r, { hands, stain = 0.8, seed }) {
  const W = s.metres * 1000,
    H = s.h / s.mm;
  const paths = [];
  for (const [x, y, angle, long, bow] of hands)
    for (let f = 0; f < 4; f++) {
      const a0 = angle + (r() - 0.5) * 0.06,
        run = H * long * (0.7 + 0.45 * r()) * (f === 3 ? 0.75 : 1);
      let px =
          x * W + (f - 1.5) * (17 + 2 * r()) * Math.cos(angle - Math.PI / 2),
        py = y * H + Math.abs(f - 1.3) * 7 + (r() - 0.5) * 5,
        a = a0;
      let path = [];
      const force = 0.55 + 0.75 * r();
      for (let q = 0; q <= 26; q++) {
        const t = q / 26;
        path.push([
          px,
          py,
          1.9 *
            force *
            (0.35 +
              0.85 * Math.sin(Math.PI * Math.min(1, t * 1.15 + 0.08)) ** 0.7) *
            (0.55 + 0.9 * r()),
        ]);
        a += bow / 26 + (r() - 0.5) * 0.09;
        px += (Math.cos(a) * run) / 26;
        py += (Math.sin(a) * run) / 26;
        // The nail jumps and bites again a little further.
        if (r() < 0.07 && path.length > 3) {
          paths.push(path);
          path = [];
          px += Math.cos(a) * 5;
          py += Math.sin(a) * 5;
        }
      }
      if (path.length > 1) paths.push(path);
    }
  return gouge(s, paths, seed, { stain });
}

// Days counted on a wall with a nail.
export function tally(s, r, { groups, seed }) {
  const W = s.metres * 1000,
    H = s.h / s.mm;
  const paths = [];
  const cut = (x0, y0, x1, y1) => {
    // Every stroke is scratched two or three times over.
    for (let pass = 0; pass < 2 + Math.floor(r() * 2); pass++) {
      const path = [];
      const ox = (r() - 0.5) * 2,
        oy = (r() - 0.5) * 9;
      for (let q = 0; q <= 9; q++) {
        const t = q / 9;
        path.push([
          mix(x0, x1, t) + ox + (r() - 0.5) * 1.5,
          mix(y0, y1, t) + oy,
          (1 + 0.9 * r()) * (0.5 + 0.7 * Math.sin(Math.PI * (t * 0.86 + 0.1))),
        ]);
      }
      paths.push(path);
    }
  };
  for (const [x, y, count] of groups) {
    const tall = 52 + 12 * r(),
      px = x * W,
      py = y * H;
    for (let k = 0; k < Math.min(4, count); k++)
      cut(
        px + k * 14 + (r() - 0.5) * 4,
        py - tall / 2 + (r() - 0.5) * 8,
        px + k * 14 + (r() - 0.5) * 7,
        py + tall / 2 + (r() - 0.5) * 8,
      );
    if (count > 4)
      cut(
        px - 11,
        py + tall * (0.3 - 0.1 * r()),
        px + 54,
        py - tall * (0.3 - 0.1 * r()),
      );
  }
  return gouge(s, paths, seed);
}

// A bullet in plaster: hole, crater, lead smear, cracks, dust.
export async function bullet(s, r, { size, seed }) {
  const { mid, rag, fine } = noise(s, seed, 0.3);
  const W = s.metres * 1000,
    H = s.h / s.mm,
    cx = W * 0.5 + (r() - 0.5) * 6,
    cy = H * 0.5 + (r() - 0.5) * 6;
  const grit = patchwork(s, await scan("concrete"), {
    scale: 0.12,
    patch: 30,
    crop: [0, 0, 1024, 730],
    even: 60,
    seed: seed + 5,
  });
  const plate = s.fracture(9, { seed: seed + 7, wobble: 0.14, spread: 1.2 });
  const cracks = [];
  for (let k = 0; k < 7; k++) {
    const a = ((k + r() * 0.8) / 7) * 6.28;
    const from = [cx + Math.cos(a) * size * 0.6, cy + Math.sin(a) * size * 0.6],
      reach = size * (0.8 + 1.7 * r() ** 1.5);
    cracks.push(
      ...fault(
        r,
        from,
        [from[0] + Math.cos(a) * reach, from[1] + Math.sin(a) * reach],
        0.45 + 0.25 * r(),
        { branches: r() < 0.4 ? 1 : 0, pace: 2 },
      ),
    );
  }
  const line = s.strokes(cracks, 6);
  const shape = s.field((i, x, y) => {
    const dx = x / s.mm - cx,
      dy = y / s.mm - cy;
    return Math.hypot(dx, dy) * (1 + 0.16 * mid[i]);
  });
  const alpha = s.field(),
    rough = s.field(0.94),
    height = s.field(),
    color = three(s);
  for (let i = 0; i < s.n; i++) {
    const q = plate.id[i],
      d = shape[i] + 5.5 * (hash(q, 1) - 0.5) + 1.3 * rag[i];
    const crater = 1 - step(size - 0.5, size + 0.7, d),
      hole = 1 - step(4, 5.4, shape[i] + 0.8 * rag[i]);
    const open = 1 - step(-0.15, 0.25, line.d[i] + 0.12 * fine[i]);
    const slope = clamp(1 - shape[i] / (size * 1.1));
    const lead =
      Math.exp(-(((shape[i] - 7.2) / 2.6) ** 2)) * (0.75 + 0.4 * rag[i]);
    const dust =
        0.42 * Math.exp(-Math.max(0, d - size) / 11) * (0.6 + 0.6 * mid[i]),
      lip = crater * Math.exp(-(((d - size + 1.4) / 1.6) ** 2));
    height[i] =
      -crater * (1.3 + 5 * slope + 0.6 * rag[i] - grit.height[i] * 3) -
      hole * 7 -
      open * 0.7;
    alpha[i] = clamp(Math.max(crater, open, dust));
    for (let c = 0; c < 3; c++) {
      let v =
        [0.47, 0.435, 0.355][c] * (0.5 + 0.5 * grit.l[i]) * (1 + 0.12 * rag[i]);
      v *= 1 - 0.4 * lip;
      v = mix(v, [0.04, 0.0375, 0.036][c], clamp(lead) * 0.92);
      v = mix(
        v,
        [0.012, 0.0105, 0.009][c],
        Math.max(hole, open * (1 - crater * 0.4)),
      );
      color[c][i] = v;
    }
  }
  return { color, alpha, rough, height, reach: 9, strength: 1.3, gain: 1 };
}

// Scorched ground: ash in the middle, char around it, brown where it stopped.
export function burn(s, r, { seed }) {
  const { broad, mid, rag, fine } = noise(s, seed);
  const blister = s.fracture(17, { seed: seed + 7, wobble: 0.2, spread: 1.2 }),
    cinder = s.cells(6, { seed: seed + 8, jitter: 1 });
  const spoke = s.field((i, x, y) => {
    const a = Math.atan2(y - s.h / 2, x - s.w / 2);
    return (
      Math.sin(a * 5 + 3 * broad[i]) * 0.4 +
      Math.sin(a * 13 + 5 * mid[i]) * 0.35
    );
  });
  const alpha = s.field(),
    rough = s.field(),
    height = s.field(),
    color = three(s);
  s.field((i, x, y) => {
    const d =
      Math.hypot(x - s.w / 2, y - s.h / 2) / (s.w * 0.4) +
      0.24 * broad[i] +
      0.16 * mid[i] +
      0.05 * rag[i] -
      0.07 * spoke[i];
    const char = 1 - step(0.45, 0.95, d + 0.12 * rag[i]),
      ash =
        (1 - step(0.12, 0.5, d + 0.2 * mid[i])) *
        step(-0.25, 0.5, rag[i] + mid[i]),
      brown = 1 - step(0.7, 1.16, d);
    const crackle =
      char * (1 - step(0.2, 1.1, blister.edge[i] + 0.3 * fine[i]));
    const k = cinder.id[i],
      bit =
        hash(k, 1) < 0.3 * char
          ? 1 - step(0.4, 0.6 + 2 * hash(k, 2) ** 2, cinder.near[i])
          : 0;
    alpha[i] = clamp(
      Math.max(char * 0.97, brown * 0.72 * (1 + 0.3 * mid[i]), bit),
    );
    for (let c = 0; c < 3; c++) {
      let v = mix(
        [0.092, 0.057, 0.03][c],
        [0.0115, 0.0102, 0.0092][c],
        step(0.05, 0.75, char),
      );
      v = mix(v, [0.21, 0.2, 0.185][c], ash * 0.5 * (0.7 + 0.4 * fine[i]));
      v = mix(v, [0.007, 0.0065, 0.006][c], clamp(crackle + bit * 0.8));
      color[c][i] = v * (1 + 0.14 * fine[i]);
    }
    rough[i] = 0.95 - 0.1 * char;
    height[i] =
      char * (0.6 * Math.min(1, blister.edge[i] / 3) + 0.25 * rag[i]) -
      crackle * 0.8 +
      bit * 1.4 +
      ash * 0.3 * fine[i];
    return 0;
  });
  return { color, alpha, rough, height };
}
