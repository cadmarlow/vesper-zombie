// Hospital plastic, near neutral: moulded grain, yellowed, scratched, greasy.
import { clamp, hash, mix, random, step } from "../sheet.mjs";
import { patchwork, scan } from "../scan.mjs";
import { scratches } from "../scratches.mjs";
import { spread, tides } from "../stains.mjs";

export const metres = 0.5;
export const size = 512;

export default async function plastic(s) {
  const r = random(61);
  const film = patchwork(s, await scan("plaster"), {
    scale: 0.6,
    patch: 120,
    even: 140,
    seed: 3,
  });
  const wave = s.fbm(150, { octaves: 5, seed: 5 }),
    even = s.blur(wave, 110),
    mid = s.fbm(40, { octaves: 6, seed: 6, gain: 0.55 }),
    rag = s.fbm(6, { octaves: 4, seed: 7, gain: 0.6 }),
    skin = s.fbm(2.6, { octaves: 2, seed: 8 });
  const thin = s.strokes(
      scratches(s, 11, 2600, {
        length: [4, 80],
        width: [0.06, 0.2],
        bent: 0.35,
      }),
      0.6,
    ),
    deep = s.strokes(
      scratches(s, 12, 110, { length: [8, 130], width: [0.15, 0.5] }),
      0.6,
    ),
    scuff = s.strokes(
      scratches(s, 13, 26, { length: [14, 90], width: [1.4, 4.5], bent: 0.6 }),
      1,
    );
  const bend = s.field((i) => wave[i] * 36 + mid[i] * 20 + rag[i] * 3);
  const spill = tides(s, spread(s, r, 9, [10, 60], { rings: 2 }), {
    bend,
    width: 1.2,
  });
  const specks = s.cells(5, { seed: 14, jitter: 1 });

  const height = s.field(),
    rough = s.field(),
    color = [s.field(), s.field(), s.field()];
  for (let i = 0; i < s.n; i++) {
    const hair = 1 - step(-0.08, 0.18, thin.d[i]),
      gouge = 1 - step(-0.1, 0.24, deep.d[i]);
    const smear =
      scuff.d[i] < 0
        ? step(
            -0.4,
            0.7,
            rag[i] + 0.8 * Math.sin(scuff.s[i] * 9 + scuff.k[i]),
          ) * Math.min(1, -scuff.d[i] / 0.8)
        : 0;
    const k = specks.id[i],
      burn =
        hash(k, 1) < 0.05
          ? 1 - step(0.2, 0.4 + 1.2 * hash(k, 2) ** 2, specks.near[i])
          : 0;
    const grime = step(0.3, 1.1, 1.42 - film.l[i] + 0.38 * mid[i]),
      yellow = step(-0.5, 0.9, wave[i] - even[i] + 0.4 * mid[i]);
    height[i] =
      wave[i] * 0.4 +
      skin[i] * 0.028 +
      mid[i] * 0.03 -
      hair * 0.035 -
      gouge * 0.11 +
      (hair + gouge) * rag[i] * 0.02 -
      burn * 0.12;
    for (let c = 0; c < 3; c++) {
      let v = [0.5, 0.485, 0.45][c] * (0.86 + 0.14 * film.l[i]);
      v *= mix(1, [1, 0.94, 0.78][c], yellow * 0.7);
      v *= mix(
        1,
        [0.6, 0.54, 0.45][c],
        clamp(grime * 0.62 + spill.soak[i] * 0.4 + spill.rim[i] * 0.45),
      );
      // Fresh scratches are chalky, old ones hold dirt.
      v *=
        1 +
        (hash(thin.k[i], 4) < 0.55 ? 0.16 : -0.3) * hair +
        (hash(deep.k[i], 4) < 0.4 ? 0.12 : -0.5) * gouge;
      v *= mix(1, 0.3, clamp(smear * 0.62 + burn * 0.9));
      color[c][i] = v;
    }
    rough[i] = clamp(
      0.4 +
        0.05 * rag[i] +
        0.17 * grime +
        0.12 * hair +
        0.16 * gouge +
        0.12 * smear -
        0.09 * step(1, 1.25, film.l[i]),
      0.28,
      0.8,
    );
  }
  return { color, height, rough, reach: 4, strength: 1, gain: 1.6 };
}
