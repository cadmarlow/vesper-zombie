// Bark of a dead oak: long ridges that part and meet, cracked across, lichen
// on the crests, dark damp in the fissures.
import { clamp, hash, mix, step } from "../sheet.mjs";
import { patchwork, scan } from "../scan.mjs";

export const metres = 0.8;
export const size = 512;

export default async function bark(s) {
  const grit = patchwork(s, await scan("concrete"), {
    scale: 0.6,
    patch: 110,
    crop: [0, 0, 1024, 730],
    even: 60,
    seed: 3,
  });
  const plank = patchwork(s, await scan("wood"), {
    scale: 0.62,
    patch: 150,
    turn: "half",
    even: 60,
    seed: 5,
    crop: [470, 0, 540, 1024],
  });
  const film = patchwork(s, await scan("plaster"), {
    scale: 0.9,
    patch: 160,
    even: 130,
    seed: 4,
  });
  const wave = s.fbm(210, { octaves: 5, seed: 5, stretch: [0.8, 1.6] }),
    even = s.blur(wave, 160),
    mid = s.fbm(46, { octaves: 6, seed: 6, gain: 0.52 }),
    rag = s.fbm(9, { octaves: 4, seed: 7, gain: 0.58 });
  // Fissures run where slow upright noises change sign.
  const vein = (size, long, seed, bend) =>
    s.warp(
      s.fbm(size, { octaves: 2, seed, stretch: [1, long], gain: 0.28 }),
      mid,
      rag,
      bend,
    );
  const a = vein(74, 4.2, 8, 13),
    b = vein(48, 3.2, 9, 9);
  // Ridges break across every few centimetres and shed thin scales.
  const across = s.cells(30, {
      seed: 11,
      jitter: 1,
      stretch: [2.2, 1.5],
      warp: [
        mid.map((v) => v * 13 * s.mm),
        rag.map((v, i) => (v * 3 + mid[i] * 11) * s.mm),
      ],
    }),
    flake = s.fracture(13, { seed: 12, wobble: 0.28, spread: 1.1 });
  const fibre = s.fbm(5, { octaves: 3, seed: 13, stretch: [1, 11], gain: 0.6 });

  const gap = s.field((i) =>
    Math.max(
      0,
      Math.min(Math.abs(a[i]), Math.abs(b[i]) * 1.35 + 0.05) + 0.018 * rag[i],
    ),
  );
  const ridge = s.field((i) => 1 - Math.exp(-gap[i] / 0.15));
  const cross = s.field(
    (i) =>
      (1 - step(0.4, 3.4, across.edge[i] + 0.7 * rag[i])) *
      step(0.1, 0.5, hash(across.id[i], 5) + 0.3 * mid[i]),
  );
  const height = s.field((i) => {
    const top = step(0.3, 0.8, ridge[i]);
    return (
      ridge[i] * 14 +
      wave[i] * 2 +
      top *
        (2.4 * (hash(across.id[i], 1) - 0.5) -
          3.4 * cross[i] +
          1.1 * (hash(flake.id[i], 2) - 0.5)) -
      0.5 * top * (1 - step(0.1, 1, flake.edge[i])) +
      mid[i] * 0.7 +
      rag[i] * 0.3 +
      fibre[i] * 0.5 +
      plank.height[i] * 1.1 +
      grit.height[i] * 0.2
    );
  });
  const low = s.blur(height, 9);
  const lichen = s.rank(
    s.field(
      (i) => mid[i] + 0.7 * (wave[i] - even[i]) + 0.3 * rag[i] + 0.9 * ridge[i],
    ),
  );
  const rough = s.field(),
    color = [s.field(), s.field(), s.field()];
  for (let i = 0; i < s.n; i++) {
    const crest = step(-0.8, 3.4, height[i] - low[i]),
      deep = clamp(1 - step(0.1, 0.6, ridge[i]) + 0.6 * cross[i]);
    const pale = step(0.87, 0.95, lichen[i] + 0.03 * rag[i]);
    const moss =
      step(
        0.55,
        1.15,
        0.45 -
          0.7 * (wave[i] - even[i]) +
          0.45 * mid[i] -
          0.2 * ridge[i] +
          0.25 * rag[i],
      ) * 0.7;
    for (let c = 0; c < 3; c++) {
      let v = mix([0.07, 0.054, 0.034][c], [0.168, 0.152, 0.116][c], crest);
      v *=
        (0.3 + 0.7 * plank.l[i]) *
        (0.6 + 0.4 * film.l[i]) *
        (0.85 + 0.15 * grit.l[i]) *
        (0.84 + 0.32 * hash(flake.id[i], 4));
      v *= 1 + 0.13 * fibre[i];
      v = mix(
        v,
        [0.046, 0.056, 0.022][c] * (0.4 + 0.6 * grit.l[i]),
        moss * (1 - pale),
      );
      v = mix(
        v,
        [0.25, 0.262, 0.195][c] * (0.4 + 0.6 * film.l[i]),
        pale * 0.55,
      );
      v = mix(v, [0.034, 0.027, 0.018][c], deep * 0.75);
      color[c][i] = v;
    }
    rough[i] = 0.93 + 0.03 * rag[i];
  }
  return { color, height, rough, reach: 26, strength: 1.3 };
}
