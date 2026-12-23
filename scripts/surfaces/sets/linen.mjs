// White cotton sheet: washed thin, creased, never clean again.
import { creases, slubs } from "../cloth.mjs";
import { clamp, mix, random, step } from "../sheet.mjs";
import { patchwork, scan } from "../scan.mjs";
import { spread, tides } from "../stains.mjs";

export const metres = 0.8;
export const size = 512;

export default async function linen(s) {
  const r = random(6);
  const thread = slubs(s, 3, 1.7);
  const film = patchwork(s, await scan("plaster"), {
    scale: 0.95,
    patch: 190,
    even: 150,
    seed: 4,
  });
  const wave = s.fbm(230, { octaves: 5, seed: 6 }),
    mid = s.fbm(60, { octaves: 6, seed: 7, gain: 0.55 }),
    rag = s.fbm(9, { octaves: 4, seed: 8, gain: 0.6 });
  const fold = creases(s, 11, [
    [30, 260, 13, 3.4],
    [80, 120, 6, 1.5],
    [240, 46, 2.6, 0.6],
  ]);
  // Sweat and urine: soaked, dried, soaked again.
  const bend = s.field((i) => wave[i] * 46 + mid[i] * 22 + rag[i] * 3.5);
  const wet = tides(s, spread(s, r, 25, [16, 130], { rings: 3, power: 1.6 }), {
    bend,
    width: 1.7,
  });
  const old = tides(s, spread(s, r, 9, [8, 40], { rings: 2 }), {
    bend,
    width: 1.4,
  });

  const height = s.field(),
    rough = s.field(),
    color = [s.field(), s.field(), s.field()];
  const cotton = [0.58, 0.55, 0.47];
  for (let i = 0; i < s.n; i++) {
    const grime = step(0.2, 1.1, 1.5 - film.l[i] + 0.4 * mid[i]);
    height[i] = thread[i] * 0.16 + fold[i] + wave[i] * 1.6 + mid[i] * 0.16;
    const soak = clamp(wet.soak[i] * 0.72),
      line = clamp(wet.rim[i] * 0.62 * step(-1.1, 0.1, mid[i] + 0.5 * rag[i])),
      brown = clamp(old.soak[i] * 0.75 + old.rim[i] * 0.45);
    for (let c = 0; c < 3; c++) {
      let v = cotton[c] * (1 + 0.075 * thread[i]) * (0.76 + 0.24 * film.l[i]);
      v *= mix(1, [0.7, 0.62, 0.48][c], grime * 0.7);
      v *= mix(1, [0.82, 0.69, 0.45][c], soak);
      v *= mix(1, [0.6, 0.45, 0.27][c], line);
      v *= mix(1, [0.36, 0.2, 0.1][c], brown);
      // Crests are rubbed clean, folds keep the dust.
      v *= 1 + clamp(fold[i] * 0.05, -0.1, 0.06);
      color[c][i] = v;
    }
    rough[i] = 0.93 - 0.06 * soak - 0.1 * brown;
  }
  return { color, height, rough, reach: 9, strength: 0.9, gain: 1.1 };
}
