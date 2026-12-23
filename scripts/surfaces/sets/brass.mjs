// Neglected brass: brown tarnish, yellow where hands rub, verdigris in the
// hollows.
import { clamp, hash, mix, step } from "../sheet.mjs";
import { patchwork, scan } from "../scan.mjs";
import { scratches } from "../scratches.mjs";

export const metres = 0.4;
export const size = 512;

export default async function brass(s) {
  const film = patchwork(s, await scan("plaster"), {
    scale: 0.42,
    patch: 92,
    even: 140,
    seed: 3,
  });
  const crust = patchwork(s, await scan("concrete"), {
    scale: 0.34,
    patch: 64,
    crop: [0, 0, 1024, 730],
    even: 60,
    seed: 4,
  });
  const wave = s.fbm(120, { octaves: 5, seed: 5 }),
    even = s.blur(wave, 90),
    mid = s.fbm(30, { octaves: 6, seed: 6, gain: 0.56 }),
    rag = s.fbm(5.5, { octaves: 4, seed: 7, gain: 0.6 });
  const thin = s.strokes(
      scratches(s, 11, 1500, { length: [4, 70], width: [0.05, 0.16] }),
      0.5,
    ),
    deep = s.strokes(
      scratches(s, 12, 60, { length: [8, 110], width: [0.12, 0.34] }),
      0.5,
    );
  const pits = s.cells(4, { seed: 13, jitter: 1 });
  const old = s.rank(
    s.field(
      (i) =>
        0.4 * (wave[i] - even[i]) +
        0.55 * mid[i] +
        0.5 * rag[i] +
        1.1 * (1 - film.l[i]),
    ),
  );
  // Verdigris feeds on drips and corners: upright, patchy.
  const drip = s.blur(
    s.drain(
      s.field((i) => step(0.985, 1, old[i])),
      22,
      { seed: 14, wander: 0.5, size: 40 },
    ),
    0.7,
  );

  const height = s.field(),
    rough = s.field(),
    blue = s.field(),
    color = [s.field(), s.field(), s.field()];
  for (let i = 0; i < s.n; i++) {
    const hair = 1 - step(-0.06, 0.16, thin.d[i]),
      gouge = 1 - step(-0.08, 0.2, deep.d[i]);
    const k = pits.id[i],
      pit =
        hash(k, 1) < 0.2
          ? 1 - step(0.15, 0.3 + 0.7 * hash(k, 2) ** 2, pits.near[i])
          : 0;
    const green = clamp(
      0.8 * step(0.972, 1, old[i] + 0.02 * rag[i]) +
        0.5 * step(0.25, 0.75, drip[i] + 0.3 * rag[i]) +
        0.45 * pit,
    );
    const rubbed =
      step(0.34, 0.06, old[i]) * (0.6 + 0.4 * step(-0.4, 0.4, rag[i]));
    const dark = step(0.35, 0.95, old[i]);
    height[i] =
      wave[i] * 0.45 +
      mid[i] * 0.07 +
      rag[i] * 0.02 -
      hair * 0.03 -
      gouge * 0.08 -
      pit * 0.12 +
      green * (0.1 + crust.height[i] * 0.5 + 0.09 * rag[i]);
    for (let c = 0; c < 3; c++) {
      let v =
        mix([0.36, 0.232, 0.09][c], [0.2, 0.125, 0.057][c], dark) *
        (0.55 + 0.45 * film.l[i]) *
        (1 + 0.05 * rag[i]);
      v = mix(v, [0.57, 0.405, 0.15][c], rubbed * 0.75);
      v = mix(v, [0.6, 0.43, 0.17][c], hair * 0.3 * (1 - dark * 0.6));
      v *= 1 - 0.3 * gouge;
      v = mix(
        v,
        [0.118, 0.152, 0.114][c] *
          (0.25 + 0.75 * crust.l[i]) *
          (1 + 0.25 * rag[i]),
        green * 0.82,
      );
      color[c][i] = v;
    }
    rough[i] = mix(
      0.42 + 0.14 * dark - 0.14 * rubbed + 0.05 * rag[i] + 0.06 * hair,
      0.9,
      green,
    );
    blue[i] = clamp(1 - 0.3 * dark - 0.95 * green);
  }
  return { color, height, rough, blue, reach: 5, strength: 1.1, gain: 1.4 };
}
