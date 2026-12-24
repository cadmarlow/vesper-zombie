// Infected tissue: torn muscle in bundles, yellow fat, white fascia, clots
// and dead black edges. Wet.
import { crack, clamp, hash, mix, random, step } from "../sheet.mjs";
import { patchwork, scan } from "../scan.mjs";

export const metres = 0.4;
export const size = 512;

export default async function flesh(s) {
  const r = random(51),
    wide = metres * 1000;
  const film = patchwork(s, await scan("plaster"), {
    scale: 0.42,
    patch: 92,
    even: 120,
    seed: 3,
  });
  const pulp = patchwork(s, await scan("concrete"), {
    scale: 0.3,
    patch: 56,
    crop: [0, 0, 1024, 730],
    even: 60,
    seed: 4,
  });
  const wave = s.fbm(130, { octaves: 4, seed: 5 }),
    even = s.blur(wave, 95),
    mid = s.fbm(32, { octaves: 6, seed: 6, gain: 0.55 }),
    rag = s.fbm(6, { octaves: 4, seed: 7, gain: 0.6 });
  const along = (size, long, octaves, seed) =>
    s.warp(
      s.fbm(size, { octaves, seed, stretch: [long, 1], gain: 0.6 }),
      mid,
      wave,
      34,
    );
  // Bundles of fibre, themselves made of finer ones, bent by the wound.
  const bundle = along(11, 8, 1, 11),
    fibre = along(3.2, 13, 2, 12),
    strand = along(1.3, 18, 1, 13);
  const kind = s.rank(
      s.field((i) => 0.75 * (wave[i] - even[i]) + 0.8 * mid[i] + 0.3 * rag[i]),
    ),
    dead = s.rank(
      s.warp(
        s.field((i) => mid[i] - 0.5 * wave[i] + 0.3 * rag[i]),
        wave,
        mid,
        40,
      ),
    );
  // Fat grows in soft lobules of every size, under a bloody film.
  const swell = [rag.map((v) => v * 2 * s.mm), mid.map((v) => v * 4 * s.mm)],
    lobe = s.cells(9, { seed: 14, jitter: 1, warp: swell }),
    grape = s.cells(4.1, { seed: 15, jitter: 1, warp: swell });
  const vessels = [];
  for (let k = 0; k < 24; k++)
    vessels.push(
      ...crack(
        r,
        [r() * wide, r() * wide],
        r() * 6.28,
        40 + 90 * r(),
        0.35 + 0.8 * r() ** 2,
        { turn: 0.7, fork: 0.12, pace: 3.5 },
      ),
    );
  const vessel = s.strokes(vessels, 1.4);
  const threads = [];
  for (let k = 0; k < 90; k++) {
    let x = r() * wide,
      y = r() * wide,
      a = r() * 6.28;
    const path = [],
      long = 10 + 55 * r() ** 2;
    for (let q = 0; q <= 8; q++) {
      path.push([
        x,
        y,
        (0.12 + 0.5 * r() ** 2) * Math.sin((Math.PI * (q + 0.5)) / 9),
      ]);
      a += (r() - 0.5) * 0.55;
      x += (Math.cos(a) * long) / 8;
      y += (Math.sin(a) * long) / 8;
    }
    threads.push(path);
  }
  const fascia = s.strokes(threads, 0.8);

  // Ulcers: a swollen pale lip around a wet black hole.
  const sore = s.cells(46, { seed: 16, jitter: 1 });
  const pit = s.field((i) => {
    const k = sore.id[i];
    return hash(k, 1) < 0.34
      ? (sore.near[i] * (1 + 0.3 * rag[i]) + mid[i] * 5 + bundle[i] * 1.6) /
          (2.5 + 8 * hash(k, 2) ** 1.6)
      : 9;
  });

  const height = s.field(),
    rough = s.field(),
    color = [s.field(), s.field(), s.field()];
  for (let i = 0; i < s.n; i++) {
    const fat = step(0.82, 0.97, kind[i] + 0.05 * rag[i]),
      bruise = step(0.5, 0.86, dead[i]),
      rot = step(0.8, 0.98, dead[i]);
    const hole = 1 - step(0.75, 1, pit[i]),
      lip =
        Math.exp(-(((pit[i] - 1.3) / 0.4) ** 2)) *
        step(-0.7, 0.6, rag[i] + mid[i]);
    const round = Math.sqrt(clamp(lobe.edge[i] / 3.6)),
      seed = Math.sqrt(clamp(grape.edge[i] / 1.9));
    const furrow = step(0.05, 0.8, -bundle[i]);
    const white = (1 - step(-0.12, 0.25, fascia.d[i])) * (1 - hole);
    const vein = 1 - step(-0.3, 0.5, vessel.d[i]);
    // Blood stands wherever the tissue is low.
    const clot = clamp(
      step(
        0.35,
        1.05,
        0.5 +
          0.7 * mid[i] -
          0.45 * wave[i] +
          0.3 * rag[i] +
          0.5 * furrow -
          0.5 * fat,
      ) +
        0.55 * fat * (1 - round) +
        hole,
    );
    const relief = mix(
      bundle[i] * 0.95 + fibre[i] * 0.34 + strand[i] * 0.1,
      0.35 + round * 0.85 + seed * 0.18,
      fat,
    );
    height[i] =
      wave[i] * 2 +
      mid[i] * 0.7 +
      relief * (1 - 0.55 * clot) +
      white * 0.22 +
      vein * 0.3 +
      rag[i] * 0.1 -
      hole * (2.4 + 0.4 * rag[i]) +
      lip * 0.7;
    for (let c = 0; c < 3; c++) {
      let v =
        mix(
          [0.086, 0.0185, 0.014][c],
          [0.15, 0.054, 0.042][c],
          step(-0.5, 1.1, fibre[i] + 0.4 * strand[i] + 0.3 * wave[i]),
        ) *
        (0.45 + 0.55 * film.l[i]);
      v = mix(
        v,
        [0.074, 0.037, 0.04][c] * (0.4 + 0.6 * film.l[i]),
        bruise * 0.5,
      );
      v *= 1 - 0.4 * furrow;
      const grease =
        [0.285, 0.208, 0.126][c] *
        (0.5 + 0.5 * film.l[i]) *
        (0.62 + 0.26 * round + 0.12 * seed);
      v = mix(
        v,
        grease *
          mix(
            1,
            [0.72, 0.3, 0.25][c],
            step(-0.8, 0.7, 0.8 * rag[i] + 0.9 * mid[i] - 0.5 * round + 0.3),
          ),
        fat * 0.86,
      );
      v = mix(v, [0.27, 0.165, 0.125][c], clamp(white * 0.5 + lip * 0.42));
      v = mix(v, [0.05, 0.01, 0.014][c], vein * 0.7);
      v = mix(
        v,
        mix(
          [0.092, 0.074, 0.045][c],
          [0.034, 0.027, 0.022][c],
          step(0.92, 0.99, dead[i]),
        ) *
          (0.4 + 0.6 * pulp.l[i]),
        rot * 0.72,
      );
      v = mix(
        v,
        [0.036, 0.0058, 0.0046][c] * (0.6 + 0.4 * pulp.l[i]),
        clot * 0.78,
      );
      color[c][i] = v;
    }
    // Slime makes most of it shine, dead tissue has dried out.
    rough[i] = clamp(
      0.3 +
        0.07 * rag[i] -
        0.12 * clot +
        0.05 * fat +
        0.36 * rot * (1 - clot) +
        0.14 * (1 - film.l[i]) -
        0.05 * mid[i],
      0.15,
      0.8,
    );
  }
  return { color, height, rough, reach: 7, strength: 1.15, gain: 1 };
}
