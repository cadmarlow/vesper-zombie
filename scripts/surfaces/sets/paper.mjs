// Old paper: yellowed, foxed, folded, crumpled once and flattened again.
import { creases } from "../cloth.mjs";
import { clamp, hash, mix, random, step } from "../sheet.mjs";
import { patchwork, scan } from "../scan.mjs";
import { spread, tides } from "../stains.mjs";

export const metres = 0.4;
export const size = 512;

export default async function paper(s) {
  const r = random(71);
  const film = patchwork(s, await scan("plaster"), {
    scale: 0.48,
    patch: 100,
    even: 150,
    seed: 3,
  });
  const wave = s.fbm(120, { octaves: 5, seed: 5 }),
    mid = s.fbm(32, { octaves: 6, seed: 6, gain: 0.55 }),
    rag = s.fbm(5, { octaves: 4, seed: 7, gain: 0.6 }),
    fibre = s.warp(
      s.fbm(1.5, { octaves: 2, seed: 8, stretch: [5, 1] }),
      mid,
      rag,
      5,
    );
  // Crumpling folds the sheet along straight lines, up or down but never
  // torn: a plate rises or sinks from its own border.
  const facet = s.fracture(30, { seed: 9, wobble: 0.04, spread: 1.5 }),
    small = s.fracture(12, { seed: 10, wobble: 0.05, spread: 1.4 });
  const roof = (map, k, soft) =>
    s.blur(
      s.field((i) => (hash(map.id[i], k) - 0.45) * Math.min(map.edge[i], 9)),
      soft,
    );
  const big = roof(facet, 1, 0.5),
    little = roof(small, 5, 0.35);
  const fold = creases(s, 21, [
    [9, 190, 2.4, 0.8],
    [60, 60, 1.3, 0.35],
  ]);
  const bend = s.field((i) => wave[i] * 34 + mid[i] * 18 + rag[i] * 2.6);
  const water = tides(s, spread(s, r, 9, [16, 70], { rings: 3, power: 1.3 }), {
    bend,
    width: 1.1,
  });
  const fox = s.cells(8, { seed: 14, jitter: 1 }),
    damp = s.rank(s.field((i) => mid[i] + 0.4 * wave[i]));

  const height = s.field(),
    rough = s.field(),
    color = [s.field(), s.field(), s.field()];
  for (let i = 0; i < s.n; i++) {
    const k = fox.id[i],
      grow =
        hash(k, 1) < 0.55 * step(0.45, 1, damp[i])
          ? 0.4 + 2 * hash(k, 2) ** 2.6
          : 0;
    const spot = grow
      ? 0.75 * (1 - step(grow * 0.3, grow, fox.near[i] * (1 + 0.4 * rag[i]))) +
        0.3 * (1 - step(grow, grow * 3.2, fox.near[i]))
      : 0;
    const worn =
      Math.exp(-Math.min(facet.edge[i] / 0.55, 9)) *
      step(-0.4, 0.5, rag[i] + 0.6 * mid[i]);
    height[i] =
      big[i] * 0.14 +
      little[i] * 0.1 +
      fold[i] * 0.6 +
      wave[i] * 0.8 +
      fibre[i] * 0.012 +
      mid[i] * 0.05;
    const grime = step(0.3, 1.1, 1.42 - film.l[i] + 0.38 * mid[i]);
    for (let c = 0; c < 3; c++) {
      let v =
        [0.545, 0.47, 0.325][c] *
        (0.8 + 0.2 * film.l[i]) *
        (1 + 0.045 * fibre[i]);
      v *= mix(1, [0.72, 0.61, 0.45][c], grime * 0.65);
      v *= mix(1, [0.8, 0.68, 0.5][c], clamp(water.soak[i] * 0.34));
      v *= mix(1, [0.5, 0.35, 0.2][c], clamp(water.rim[i] * 0.42));
      v *= mix(1, [0.55, 0.34, 0.16][c], clamp(spot));
      v *= 1 - 0.13 * worn;
      color[c][i] = v;
    }
    rough[i] = clamp(0.86 + 0.05 * rag[i] - 0.07 * water.soak[i], 0.6, 0.95);
  }
  return { color, height, rough, reach: 6, strength: 0.8, gain: 1.1 };
}
