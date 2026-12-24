// Perished rubber: grey bloom, dry cracks, scuffs, grit pressed in.
import { creases } from "../cloth.mjs";
import { clamp, hash, mix, step } from "../sheet.mjs";
import { patchwork, scan } from "../scan.mjs";
import { scratches } from "../scratches.mjs";

export const metres = 0.5;
export const size = 512;

export default async function rubber(s) {
  const film = patchwork(s, await scan("plaster"), {
    scale: 0.6,
    patch: 120,
    even: 140,
    seed: 3,
  });
  const dust = patchwork(s, await scan("concrete"), {
    scale: 0.45,
    patch: 84,
    crop: [0, 0, 1024, 730],
    even: 80,
    seed: 4,
  });
  const wave = s.fbm(150, { octaves: 5, seed: 5 }),
    even = s.blur(wave, 110),
    mid = s.fbm(40, { octaves: 6, seed: 6, gain: 0.55 }),
    rag = s.fbm(6, { octaves: 4, seed: 7, gain: 0.6 }),
    skin = s.fbm(1.9, { octaves: 2, seed: 8 });
  const dry = s.fracture(8, { seed: 9, wobble: 0.24, spread: 1.2 });
  const fold = creases(s, 10, [
    [10, 120, 7, 0.8],
    [50, 50, 3, 0.35],
  ]);
  const perished = s.rank(
    s.field((i) => 0.6 * (wave[i] - even[i]) + 0.8 * mid[i] + 0.15 * rag[i]),
  );
  const mark = s.strokes(
      scratches(s, 11, 900, {
        length: [4, 70],
        width: [0.08, 0.34],
        bent: 0.4,
      }),
      0.6,
    ),
    scuff = s.strokes(
      scratches(s, 13, 34, { length: [14, 100], width: [1.4, 6], bent: 0.6 }),
      1,
    );
  const grit = s.cells(4.2, { seed: 14, jitter: 1 });

  const height = s.field(),
    rough = s.field(),
    color = [s.field(), s.field(), s.field()];
  for (let i = 0; i < s.n; i++) {
    const weak = step(0.55, 0.92, perished[i]);
    const crack =
      weak *
      (1 -
        step(
          0.06 + 0.25 * weak,
          0.32 + 0.4 * weak,
          dry.edge[i] * 0.55 + dry.major[i] * 0.45 + 0.08 * rag[i],
        ));
    const scratch = 1 - step(-0.1, 0.22, mark.d[i]);
    const smear =
      scuff.d[i] < 0
        ? step(
            -0.3,
            0.8,
            rag[i] + 0.8 * Math.sin(scuff.s[i] * 9 + scuff.k[i]),
          ) * Math.min(1, -scuff.d[i] / 0.9)
        : 0;
    const k = grit.id[i],
      stone =
        hash(k, 1) < 0.09
          ? 1 - step(0.25, 0.4 + 0.6 * hash(k, 2) ** 2, grit.near[i])
          : 0;
    const bloom = step(
      0.2,
      1.2,
      0.55 +
        0.45 * mid[i] +
        1.3 * (dust.l[i] - 1) +
        0.3 * (wave[i] - even[i]) +
        0.25 * weak,
    );
    height[i] =
      wave[i] * 0.5 +
      fold[i] +
      skin[i] * 0.05 +
      mid[i] * 0.06 -
      crack * 0.34 -
      scratch * 0.06 +
      stone * 0.2 +
      weak * 0.08 * Math.min(1, dry.edge[i] / 1.2);
    for (let c = 0; c < 3; c++) {
      let v =
        [0.043, 0.042, 0.04][c] *
        (0.75 + 0.25 * film.l[i]) *
        (1 + 0.12 * skin[i]);
      v = mix(
        v,
        [0.135, 0.127, 0.112][c] * (0.4 + 0.6 * dust.l[i]),
        bloom * 0.52,
      );
      v = mix(v, [0.105, 0.1, 0.092][c], clamp(scratch * 0.5 + smear * 0.42));
      v *= 1 - 0.6 * crack;
      v = mix(v, [0.2, 0.17, 0.13][c] * (0.6 + 0.8 * hash(k, 5)), stone * 0.8);
      color[c][i] = v;
    }
    rough[i] = clamp(
      0.62 +
        0.05 * rag[i] +
        0.24 * bloom +
        0.14 * crack +
        0.06 * scratch -
        0.1 * step(1, 1.25, film.l[i]),
      0.45,
      0.97,
    );
  }
  return { color, height, rough, reach: 4, strength: 1.1, gain: 1.35 };
}
