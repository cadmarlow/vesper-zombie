// Leatherette of a hospital couch: pressed grain, creased, split to its cloth.
// Near neutral, the game gives it its colour.
import { creases, weave } from "../cloth.mjs";
import { clamp, hash, mix, step } from "../sheet.mjs";
import { patchwork, scan } from "../scan.mjs";
import { scratches } from "../scratches.mjs";

export const metres = 0.5;
export const size = 512;

export default async function leather(s) {
  const film = patchwork(s, await scan("plaster"), {
    scale: 0.6,
    patch: 120,
    even: 140,
    seed: 3,
  });
  const wave = s.fbm(150, { octaves: 5, seed: 5 }),
    even = s.blur(wave, 110),
    mid = s.fbm(38, { octaves: 6, seed: 6, gain: 0.55 }),
    rag = s.fbm(6, { octaves: 4, seed: 7, gain: 0.6 });
  // Coarser than real hide: at one pixel per millimetre finer grain is noise.
  const grain = s.cells(4.6, {
      seed: 8,
      jitter: 1,
      stretch: [1.25, 0.85],
      warp: [rag.map((v) => v * 1 * s.mm), mid.map((v) => v * 1.6 * s.mm)],
    }),
    coarse = s.cells(11, {
      seed: 9,
      jitter: 1,
      stretch: [1.3, 0.8],
      warp: [rag.map((v) => v * 2 * s.mm), mid.map((v) => v * 3 * s.mm)],
    });
  const fold = creases(s, 21, [
    [9, 130, 7, 0.9],
    [70, 60, 2.6, 0.42],
    [420, 20, 0.9, 0.22],
  ]);
  // The film dries and splits; where it is brittle it curls off the cloth.
  const split = s.fracture(19, {
    seed: 12,
    wobble: 0.26,
    spread: 1.1,
    finer: s.field((i) => 1 - 0.3 * clamp(mid[i])),
  });
  const tired = s.rank(
    s.field((i) => 0.65 * (wave[i] - even[i]) + 0.85 * mid[i] + 0.12 * rag[i]),
  );
  const cloth = weave(s, 1.9, 14, 0.6);
  const mark = s.strokes(
    scratches(s, 15, 260, { length: [5, 90], width: [0.08, 0.35], bent: 0.4 }),
    0.6,
  );

  const height = s.field(),
    rough = s.field(),
    color = [s.field(), s.field(), s.field()];
  for (let i = 0; i < s.n; i++) {
    const brittle = step(0.66, 0.97, tired[i]);
    const wide =
      0.05 + 1.1 * brittle * brittle * (0.4 + 0.9 * hash(split.id[i], 3));
    const open =
        brittle > 0.02
          ? 1 -
            step(wide * 0.6, wide + 0.3, split.major[i] * 0.8 + 0.25 * rag[i])
          : 0,
      hairline =
        (1 - step(0.05, 0.32, split.edge[i])) * step(0.6, 0.85, tired[i]);
    const lost =
      step(0.95, 0.962, tired[i] + 0.06 * (hash(split.id[i], 5) - 0.5)) *
      step(0.1, 0.35, split.edge[i] + 0.4);
    const bare = Math.max(open, lost);
    const pebble =
      Math.sqrt(clamp(grain.edge[i] / 1.5)) * 0.65 +
      clamp(coarse.edge[i] / 1.4) * 0.35;
    const lip = brittle * Math.exp(-split.edge[i] / 0.8) * 0.35;
    const scratch = 1 - step(-0.1, 0.25, mark.d[i]);
    height[i] =
      mix(
        pebble * 0.46 + lip + rag[i] * 0.02 - hairline * 0.14 - scratch * 0.08,
        cloth.relief[i] * 0.16 - 0.62,
        bare,
      ) +
      fold[i] +
      wave[i] * 1.5;
    const grime = step(
      0.25,
      1.05,
      1.4 - film.l[i] + 0.35 * mid[i] - 0.25 * pebble,
    );
    const worn = step(
      0.12,
      0.9,
      fold[i] + 0.35 * (wave[i] - even[i]) + 0.2 * rag[i],
    );
    for (let c = 0; c < 3; c++) {
      let v =
        [0.4, 0.385, 0.36][c] *
        (0.7 + 0.3 * film.l[i]) *
        (0.58 + 0.42 * pebble);
      v *= 1 + 0.16 * worn + 0.12 * scratch;
      v *= mix(1, [0.5, 0.46, 0.4][c], grime * 0.7);
      // Sweat and dirt fill the cracks long before the film opens.
      v *= 1 - 0.6 * hairline;
      v *= mix(
        1,
        [0.62, 0.55, 0.46][c],
        brittle * Math.exp(-split.edge[i] / 1.8) * 0.7,
      );
      const under =
        [0.315, 0.28, 0.222][c] *
        (0.55 + 0.45 * film.l[i]) *
        (0.8 + 0.3 * cloth.relief[i]) *
        (1 + 0.5 * cloth.tone[i]);
      v = mix(v, under * (1 - 0.5 * open * (1 - lost)), bare);
      color[c][i] = v;
    }
    rough[i] = clamp(
      mix(
        0.38 + 0.2 * grime - 0.09 * worn + 0.05 * rag[i] + 0.12 * scratch,
        0.94,
        bare,
      ),
      0.3,
      0.96,
    );
  }
  return { color, height, rough, reach: 6, strength: 1.1, gain: 1.15 };
}
