// Grey rotten board, grain upright: split, furred by the rain, black and
// green in the damp. No joints: the props cut their own planks.
import { clamp, hash, mix, random, step } from "../sheet.mjs";
import { patchwork, scan } from "../scan.mjs";

export const metres = 1;
export const size = 512;

export default async function oldwood(s) {
  const { mm } = s,
    r = random(12),
    wide = metres * 1000;
  // Upright strips of the photographed plank, as tall as the sheet: grain that
  // stops at the end of a patch would draw a slanted scar.
  const bend = s.fbm(260, { octaves: 3, seed: 2, stretch: [0.6, 1.6] }),
    nick = s.fbm(30, { octaves: 4, seed: 3, stretch: [0.5, 3] });
  const count = 11,
    seeds = Array.from(
      { length: count },
      (_, k) => ((k + 0.5 + (r() - 0.5) * 0.7) * wide) / count,
    );
  const strips = { count, id: new Int32Array(s.n), edge: s.field() };
  s.field((i, x) => {
    const at = x / mm + bend[i] * 16 + nick[i] * 5;
    let best = Infinity,
      next = Infinity;
    seeds.forEach((seed, k) => {
      const d = Math.abs(
        ((((at - seed) % wide) + wide * 1.5) % wide) - wide / 2,
      );
      if (d < best) {
        next = best;
        best = d;
        strips.id[i] = k;
      } else if (d < next) next = d;
    });
    strips.edge[i] = (next - best) / 2;
    return 0;
  });
  // A clean part of the photo: a crack runs aslant through the rest of it. It
  // is mirrored up and down, and one there and back is exactly one sheet.
  const tall = 526;
  const grain = patchwork(s, await scan("wood"), {
    scale: wide / (2 * tall),
    patch: 330,
    turn: "half",
    even: 90,
    seed: 5,
    seam: 5,
    ids: strips,
    crop: [410, 0, 310, tall],
  });
  const furrow = s.smear(grain.height, 0, 5);
  const film = patchwork(s, await scan("plaster"), {
    scale: 1.2,
    patch: 230,
    even: 130,
    seed: 6,
  });
  const wave = s.fbm(280, { octaves: 5, seed: 7, stretch: [0.7, 1.8] }),
    even = s.blur(wave, 200),
    mid = s.fbm(70, { octaves: 6, seed: 8, gain: 0.55 }),
    rag = s.fbm(10, { octaves: 4, seed: 9, gain: 0.6 }),
    fibre = s.fbm(5, { octaves: 3, seed: 10, stretch: [0.5, 16] }),
    rings = s.warp(
      s.fbm(22, { octaves: 3, seed: 11, stretch: [0.7, 22] }),
      bend,
      bend,
      14,
    );
  // Drying splits follow the grain and die out in a point.
  const splits = [];
  for (let k = 0; k < 74; k++) {
    let x = r() * wide,
      y = r() * wide;
    const long = 40 + 420 * r() ** 2,
      size = 0.35 + 1.9 * r() ** 2.4,
      path = [],
      n = 14;
    for (let q = 0; q <= n; q++) {
      path.push([
        x,
        y,
        size *
          Math.sin((Math.PI * (q + 0.35)) / (n + 0.7)) ** 0.8 *
          (0.75 + 0.5 * r()),
      ]);
      x += (r() - 0.5) * 3.4;
      y += long / n;
    }
    splits.push(path);
  }
  const split = s.strokes(splits, 5);
  const rot = s.rank(
    s.field((i) => wave[i] - 0.85 * even[i] + 0.55 * mid[i] + 0.35 * nick[i]),
  );
  const worm = s.cells(26, { seed: 14, jitter: 1 });

  const height = s.field(),
    rough = s.field(),
    color = [s.field(), s.field(), s.field()];
  const silver = [0.205, 0.183, 0.152],
    brown = [0.135, 0.098, 0.066];
  for (let i = 0; i < s.n; i++) {
    const g = grain.l[i],
      soft = step(0.76, 0.97, rot[i]);
    const open = 1 - step(-0.35, 0.5, split.d[i] + 0.12 * rag[i]);
    const lip = Math.exp(-Math.max(0, split.d[i]) / 1.6);
    const hole =
      hash(worm.id[i], 1) < 0.2 * (0.4 + soft)
        ? 1 - step(0.4, 1.15, worm.near[i])
        : 0;
    // Rain eats the soft wood between the rings.
    height[i] =
      wave[i] * 1.2 +
      furrow[i] * 2.4 +
      rings[i] * 0.55 +
      fibre[i] * 0.28 * (1 + soft) +
      (g - 1) * 0.5 -
      soft * (1.6 + mid[i] * 1.6 + 1.2 * step(0, 0.5, nick[i])) -
      open * 2.6 -
      lip * 0.35 -
      hole * 1.8;
    const damp = step(0.5, 1, rot[i] + 0.12 * mid[i]);
    const algae =
      step(
        0.4,
        0.95,
        0.6 * wave[i] + 0.55 * mid[i] + 0.4 * (1.2 - film.l[i]) + 0.2 * rag[i],
      ) * 0.55;
    for (let c = 0; c < 3; c++) {
      const chroma = mix(g, [grain.r, grain.g, grain.b][c][i], 0.7);
      let v =
        mix(silver[c], brown[c], soft * 0.75) *
        (0.12 + 0.88 * chroma) *
        (0.68 + 0.32 * film.l[i]);
      v *= 1 + 0.16 * rings[i] + 0.1 * fibre[i];
      v *= mix(1, [0.42, 0.4, 0.37][c], damp * 0.62);
      v = mix(v, [0.062, 0.068, 0.036][c] * (0.4 + 0.6 * film.l[i]), algae);
      v *= (1 - 0.86 * open) * (1 - 0.25 * lip) * (1 - 0.8 * hole);
      color[c][i] = v;
    }
    rough[i] = clamp(
      0.86 + 0.06 * fibre[i] + 0.06 * soft - 0.1 * damp,
      0.5,
      0.98,
    );
  }
  return { color, height, rough, reach: 9, strength: 1.2, gain: 1.15 };
}
