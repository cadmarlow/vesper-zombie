// Dark forged iron: hammer marks, black scale, rust in the hollows, rubbed
// crests.
import { clamp, hash, mix, step } from "../sheet.mjs";
import { patchwork, scan } from "../scan.mjs";

export const metres = 0.5;
export const size = 512;

export default async function iron(s) {
  const rot = patchwork(s, await scan("metal"), {
    scale: 0.32,
    patch: 80,
    crop: [700, 620, 300, 280],
    even: 70,
    seed: 6,
  });
  const skin = patchwork(s, await scan("plaster"), {
    scale: 0.42,
    patch: 90,
    even: 90,
    seed: 7,
  });
  const wave = s.fbm(120, { octaves: 5, seed: 8 }),
    mid = s.fbm(32, { octaves: 6, seed: 9, gain: 0.55 }),
    rag = s.fbm(7, { octaves: 4, seed: 10, gain: 0.62 });
  // Each hammer blow leaves a shallow dish.
  const blow = s.cells(17, { seed: 11, jitter: 1 }),
    pits = s.cells(5.5, { seed: 12, jitter: 1 });
  const dish = s.blur(
    s.field(
      (i) => (blow.near[i] / 9) ** 2 * (0.35 + 0.65 * hash(blow.id[i], 1)),
    ),
    2.2,
  );
  const scale = s.rank(s.field((i) => mid[i] + 0.5 * wave[i] + 0.35 * rag[i]));
  const height = s.field(
    (i) =>
      wave[i] * 0.5 +
      dish[i] * 0.42 +
      mid[i] * 0.16 +
      rag[i] * 0.07 +
      skin.height[i] * 0.3 +
      rot.height[i] * 0.16 +
      0.14 * step(0.3, 0.33, scale[i]) -
      (hash(pits.id[i], 1) < 0.24
        ? 0.5 *
          (1 - step(0.2, 0.6 + 1.3 * hash(pits.id[i], 2) ** 2, pits.near[i]))
        : 0),
  );
  const relief = s.blur(height, 5);
  const rough = s.field(),
    blue = s.field(),
    color = [s.field(), s.field(), s.field()];
  for (let i = 0; i < s.n; i++) {
    const high = step(0.02, 0.28, height[i] - relief[i] + 0.06 * mid[i]),
      low = step(0.0, 0.24, relief[i] - height[i] + 0.05 * rag[i]);
    const rust = clamp(
      0.75 * step(0.55, 0.93, 1 - scale[i] + 0.18 * rag[i]) +
        0.5 * low * step(-0.3, 0.5, wave[i]),
    );
    const rub = high * (1 - rust) * step(-0.5, 0.6, mid[i] - wave[i] * 0.5);
    for (let c = 0; c < 3; c++) {
      let v =
        [0.074, 0.069, 0.064][c] *
        (0.35 + 0.65 * skin.l[i]) *
        (1 + 0.15 * rag[i]);
      v = mix(v, [0.3, 0.283, 0.26][c], rub * 0.62);
      v = mix(
        v,
        [0.082, 0.042, 0.0245][c] *
          (0.25 + 0.75 * mix(rot.l[i], [rot.r, rot.g, rot.b][c][i], 0.5)),
        rust * 0.82,
      );
      color[c][i] = v;
    }
    rough[i] =
      mix(0.62 + 0.1 * rag[i] - 0.18 * rub, 0.88, rust) + 0.1 * (skin.l[i] - 1);
    blue[i] = clamp(mix(0.62 + 0.33 * rub, 0.06, rust));
  }
  return { color, height, rough, blue, reach: 9, strength: 1.2, gain: 1.35 };
}
