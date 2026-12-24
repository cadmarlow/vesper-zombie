// Mattress ticking: blue-grey stripes on cream, sat on for forty years.
import { creases, slubs } from "../cloth.mjs";
import { clamp, mix, random, step } from "../sheet.mjs";
import { patchwork, scan } from "../scan.mjs";
import { spread, tides } from "../stains.mjs";

export const metres = 0.6;
export const size = 512;

const PERIOD = 50;
// Centre and half width (mm) of the stripes inside one period.
const STRIPES = [
  [25, 5.6],
  [15, 0.9],
  [35, 0.9],
  [11, 0.9],
  [39, 0.9],
];

export default async function ticking(s) {
  const r = random(16);
  const thread = slubs(s, 13, 1.3);
  const film = patchwork(s, await scan("plaster"), {
    scale: 0.75,
    patch: 150,
    even: 150,
    seed: 14,
  });
  const wave = s.fbm(190, { octaves: 5, seed: 16 }),
    mid = s.fbm(50, { octaves: 6, seed: 17, gain: 0.55 }),
    rag = s.fbm(8, { octaves: 4, seed: 18, gain: 0.6 });
  const fold = creases(s, 21, [
    [14, 180, 11, 1.8],
    [60, 80, 5, 0.9],
    [200, 34, 2.2, 0.4],
  ]);
  const bend = s.field((i) => wave[i] * 44 + mid[i] * 24 + rag[i] * 3);
  const wet = tides(s, spread(s, r, 16, [18, 120], { rings: 4, power: 1.4 }), {
    bend,
    width: 1.7,
  });
  const old = tides(s, spread(s, r, 9, [6, 44], { rings: 2 }), {
    bend,
    width: 1.4,
  });
  // Pills of worn cotton.
  const pills = s.cells(6, { seed: 22, jitter: 1 });

  const height = s.field(),
    rough = s.field(),
    color = [s.field(), s.field(), s.field()];
  s.field((i, x) => {
    const p =
      (((x / s.mm + wave[i] * 2.2 + mid[i] * 0.7) % PERIOD) + PERIOD) % PERIOD;
    let blue = 0;
    for (const [at, half] of STRIPES)
      blue = Math.max(
        blue,
        1 - step(half - 0.35, half + 0.35, Math.abs(p - at) + 0.22 * rag[i]),
      );
    const worn = step(
      0.3,
      1.1,
      0.6 + 0.6 * mid[i] - 0.5 * (film.l[i] - 1) + 0.25 * thread[i],
    );
    const pill = pills.id[i] % 7 === 0 ? 1 - step(0.35, 1.1, pills.near[i]) : 0;
    height[i] =
      thread[i] * 0.13 + fold[i] + wave[i] * 1.5 + pill * 0.4 + blue * 0.06;
    const grime = step(0.2, 1.1, 1.45 - film.l[i] + 0.35 * mid[i]);
    const soak = clamp(wet.soak[i] * 0.7),
      line = clamp(wet.rim[i] * 0.75),
      brown = clamp(old.soak[i] * 0.8 + old.rim[i] * 0.4);
    for (let c = 0; c < 3; c++) {
      let v = mix(
        [0.5, 0.455, 0.355][c],
        [0.098, 0.128, 0.165][c],
        blue * (0.94 - 0.36 * worn),
      );
      v *= (1 + 0.1 * thread[i]) * (0.74 + 0.26 * film.l[i]);
      v *= mix(1, [0.66, 0.57, 0.43][c], grime * 0.7);
      v *= mix(1, [0.72, 0.56, 0.36][c], soak);
      v *= mix(1, [0.5, 0.35, 0.2][c], line);
      v *= mix(1, [0.34, 0.19, 0.1][c], brown);
      color[c][i] = v * (1 + clamp(fold[i] * 0.06, -0.1, 0.06));
    }
    rough[i] = 0.92 - 0.05 * soak - 0.12 * brown;
    return 0;
  });
  return { color, height, rough, reach: 9, strength: 0.9, gain: 1.1 };
}
