// Steel eaten through: scale in layers, blisters, deep pits, a rare glint.
import { clamp, hash, mix, step } from "../sheet.mjs";
import { patchwork, scan } from "../scan.mjs";

export const metres = 0.6;
export const size = 512;

export default async function rust(s) {
  const photo = await scan("metal");
  const rot = patchwork(s, photo, {
    scale: 0.6,
    patch: 135,
    crop: [585, 610, 420, 300],
    even: 120,
    seed: 6,
  });
  const fine = patchwork(s, photo, {
    scale: 0.33,
    patch: 80,
    crop: [700, 620, 300, 280],
    even: 50,
    seed: 7,
  });
  const sand = patchwork(s, await scan("concrete"), {
    scale: 0.4,
    patch: 80,
    crop: [0, 0, 1024, 730],
    seed: 8,
  });
  const wave = s.fbm(150, { octaves: 5, seed: 9 }),
    even = s.blur(wave, 120),
    mid = s.fbm(40, { octaves: 6, seed: 10, gain: 0.56 }),
    rag = s.fbm(9, { octaves: 5, seed: 11, gain: 0.62 });
  // Scale splits into sheets that come off one after the other.
  const flake = s.fracture(26, { seed: 12, wobble: 0.22, spread: 1.2 });
  const level = s.rank(
    s.field(
      (i) =>
        0.55 * (wave[i] - 0.95 * even[i]) +
        0.9 * mid[i] +
        0.16 * rag[i] +
        0.35 * hash(flake.id[i], 1),
    ),
  );
  const sheets = s.field(
    (i) =>
      step(0.22, 0.245, level[i]) +
      step(0.5, 0.52, level[i]) +
      step(0.78, 0.795, level[i]),
  );
  const pits = s.cells(8, { seed: 13, jitter: 1 });
  const pit = s.field((i) => {
    const k = pits.id[i];
    return hash(k, 1) < 0.34
      ? 1 -
          step(
            0.25,
            0.8 + 3 * hash(k, 2) ** 2,
            pits.near[i] * (1 + 0.5 * rag[i]),
          )
      : 0;
  });
  const height = s.field(
    (i) =>
      wave[i] * 0.8 +
      sheets[i] * 0.62 +
      mid[i] * 0.42 +
      rag[i] * 0.24 +
      sand.height[i] * 0.35 +
      fine.height[i] * 0.3 -
      pit[i] * 0.9 -
      0.35 * (1 - step(0.1, 0.8, flake.edge[i])) * step(1.5, 2.5, sheets[i]),
  );
  const rough = s.field(),
    blue = s.field(),
    color = [s.field(), s.field(), s.field()];
  const tones = [
    [0.19, 0.084, 0.034],
    [0.14, 0.059, 0.027],
    [0.1, 0.045, 0.025],
    [0.075, 0.039, 0.026],
  ];
  for (let i = 0; i < s.n; i++) {
    const n = Math.min(3, sheets[i]),
      a = Math.floor(n),
      b = Math.min(3, a + 1),
      f = n - a;
    const dust = step(
      0.1,
      0.75,
      mid[i] * 0.55 - (wave[i] - even[i]) * 0.3 + rag[i] * 0.6,
    );
    const glint =
      step(0.93, 0.985, level[i] + 0.03 * rag[i]) * step(0.1, 0.5, rag[i]);
    for (let c = 0; c < 3; c++) {
      let v =
        mix(tones[a][c], tones[b][c], f) *
        (0.42 + 0.58 * mix(rot.l[i], [rot.r, rot.g, rot.b][c][i], 0.5)) *
        (0.55 + 0.45 * fine.l[i]);
      v = mix(v, [0.19, 0.101, 0.049][c] * (0.4 + 0.6 * sand.l[i]), dust * 0.4);
      v *= 1 - 0.6 * pit[i];
      v = mix(v, [0.3, 0.27, 0.235][c], glint * 0.7);
      color[c][i] = v;
    }
    rough[i] = clamp(
      0.88 + 0.06 * rag[i] - 0.13 * step(2, 3, sheets[i]) - 0.3 * glint,
      0.4,
      0.98,
    );
    blue[i] = clamp(0.75 * glint + 0.1 * step(2.2, 3, sheets[i]));
  }
  return { color, height, rough, blue, reach: 9, strength: 1.25, gain: 1.3 };
}
