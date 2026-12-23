// Winding sheet: coarse linen that has lain on a body for weeks. Creased by the
// cords, marked by the tides of what ran through it, spotted with mould.
import { clamp, hash, mix, step } from "../sheet.mjs";
import { patchwork, scan } from "../scan.mjs";

export const metres = 1;

export default async function shroud(s) {
  const wave = s.fbm(520, { octaves: 5, seed: 5, gain: 0.55 }),
    broad = s.fbm(300, { octaves: 6, seed: 15, gain: 0.52 }),
    mid = s.fbm(90, { octaves: 6, seed: 6, gain: 0.56 }),
    rag = s.fbm(12, { octaves: 5, seed: 7, gain: 0.6 }),
    fine = s.fbm(2.6, { octaves: 2, seed: 8, gain: 0.7 });
  // Threads, thick and thin, both ways.
  const warp = s.fbm(3.2, { octaves: 2, seed: 9, stretch: [1, 26], gain: 0.7 }),
    weft = s.fbm(3.2, { octaves: 2, seed: 10, stretch: [26, 1], gain: 0.7 });
  // Long folds pulled by the cords, lesser ones between them, then crumple.
  const bend = [31, 32].map((seed) =>
    s.fbm(260, { octaves: 5, seed, gain: 0.5 }),
  );
  const folds = (size, stretch, seed, much) =>
    s.warp(
      s.fbm(size, { octaves: 2, seed, stretch, gain: 0.4, ridge: true }),
      ...bend,
      much,
    );
  const pull = folds(170, [1, 5], 21, 60),
    lesser = folds(80, [1, 3.2], 24, 44),
    across = folds(120, [3, 1], 25, 40);
  const sway = bend.map((f) => s.scale(Float32Array.from(f), 15 * s.mm));
  const small = s.cells(58, {
    seed: 23,
    jitter: 1,
    warp: sway,
    stretch: [1, 1.5],
  });
  const cotton = patchwork(s, await scan("cloth"), {
    scale: 0.5,
    patch: 120,
    // Between the seams of the scan.
    crop: [455, 0, 480, 1024],
    even: 60,
    seed: 3,
  });
  const film = patchwork(s, await scan("plaster"), {
    scale: 0.9,
    patch: 200,
    even: 160,
    seed: 4,
  });
  const spot = s.cells(7, { seed: 41, jitter: 1 }),
    colony = s.rank(s.field((i) => mid[i] + 0.7 * broad[i] + 0.2 * rag[i]));

  // Folds first: the filth follows them.
  const crest = (v) => clamp((v + 0.9) / 2) ** 2.2;
  const fold = s.field(
    (i) =>
      34 * crest(pull[i]) +
      13 * crest(lesser[i]) * (0.4 + 0.6 * step(-0.6, 0.8, broad[i])) +
      15 * crest(across[i]) * step(0.1, 0.9, wave[i]) +
      3.4 *
        (1 - Math.sqrt(clamp(small.edge[i] / 13))) *
        (0.2 + 0.8 * hash(small.id[i], 3)) +
      2.2 * mid[i],
  );
  const soft = s.blur(fold, 2.6),
    low = s.blur(fold, 40);

  const height = s.field(),
    rough = s.field(),
    color = [s.field(), s.field(), s.field()];
  const tide = s.field((i) => wave[i] + 0.22 * mid[i] + 0.05 * rag[i]),
    second = s.field((i) => broad[i] + 0.16 * mid[i] + 0.05 * rag[i]);
  const mark = (v, level, wide) =>
    v > level ? Math.exp(-(v - level) / wide) : Math.exp((v - level) / 0.008);
  for (let i = 0; i < s.n; i++) {
    const up = clamp((soft[i] - low[i]) / 8, -1, 1),
      thread = 0.5 * (warp[i] + weft[i]);
    height[i] = soft[i] + thread * 0.32 + rag[i] * 0.22 + fine[i] * 0.05;
    // Dried pools: brown inside, a dark line where each tide stopped.
    const pool = step(0.05, 0.3, tide[i]),
      stop =
        0.9 * mark(tide[i], 0.05, 0.05) +
        0.55 * mark(tide[i], 0.42, 0.04) +
        0.8 * mark(second[i], 0.3, 0.05);
    const seep = step(0.3, 0.7, second[i]);
    const grime = clamp(
      0.38 - 0.62 * up + 0.5 * (0.6 - film.l[i]) + 0.22 * rag[i] + 0.2 * mid[i],
    );
    const mould =
      step(0.7, 0.92, colony[i]) *
      (1 -
        step(
          0.5,
          1 + 2.6 * hash(spot.id[i], 1) ** 2,
          spot.near[i] / (0.4 + hash(spot.id[i], 2)),
        ));
    for (let c = 0; c < 3; c++) {
      let v =
        [0.29, 0.243, 0.172][c] *
        (0.62 + 0.38 * cotton.l[i]) *
        (1 + 0.13 * thread) *
        (0.86 + 0.2 * clamp(up + 0.4));
      v *= mix(1, [0.62, 0.5, 0.36][c], pool * 0.8);
      v *= mix(1, [0.5, 0.34, 0.2][c], seep * 0.75);
      v *= mix(1, [0.42, 0.29, 0.18][c], clamp(stop) * 0.72);
      v *= mix(1, [0.36, 0.31, 0.25][c], grime * 0.86);
      v = mix(v, [0.022, 0.024, 0.018][c], mould * 0.8);
      color[c][i] = v;
    }
    rough[i] = clamp(
      0.93 - 0.1 * seep - 0.06 * clamp(stop) + 0.04 * thread,
      0.7,
      1,
    );
  }
  return { color, height, rough, reach: 40, strength: 1.25, gain: 1 };
}
