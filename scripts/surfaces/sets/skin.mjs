// Skin of someone dead for days: wax and ash, purple where the blood has
// settled, green where it turns, with the veins showing through like marble.
import { crack, clamp, hash, mix, random, step } from "../sheet.mjs";
import { patchwork, scan } from "../scan.mjs";

export const metres = 0.4;
export const size = 512;

export default async function skin(s) {
  const r = random(77),
    wide = metres * 1000;
  const film = patchwork(s, await scan("plaster"), {
    scale: 0.36,
    patch: 84,
    even: 110,
    seed: 3,
  });
  const wave = s.fbm(150, { octaves: 4, seed: 5 }),
    mid = s.fbm(46, { octaves: 5, seed: 6, gain: 0.55 }),
    blot = s.fbm(17, { octaves: 5, seed: 7, gain: 0.62 }),
    grain = s.fbm(3.4, { octaves: 3, seed: 8, gain: 0.65 });
  // Where blood has sunk, and where the belly turns: two slow maps.
  const settled = s.rank(
      s.warp(
        s.field((i) => wave[i] + 0.4 * mid[i] + 0.1 * blot[i]),
        mid,
        blot,
        16,
      ),
    ),
    turned = s.rank(
      s.warp(
        s.field((i) => 0.6 * mid[i] - 0.8 * wave[i] + 0.12 * blot[i]),
        blot,
        mid,
        18,
      ),
    );
  // Veins branch from a few trunks and thin out.
  const trunks = [];
  for (let k = 0; k < 9; k++)
    trunks.push(
      ...crack(
        r,
        [r() * wide, r() * wide],
        r() * 6.28,
        130 + 170 * r(),
        1.7 + 1.5 * r(),
        { turn: 0.42, fork: 0.17, pace: 7 },
      ),
    );
  const vein = s.strokes(trunks, 3.2);
  const hairs = [];
  for (let k = 0; k < 30; k++)
    hairs.push(
      ...crack(
        r,
        [r() * wide, r() * wide],
        r() * 6.28,
        18 + 46 * r(),
        0.28 + 0.4 * r(),
        { turn: 0.85, fork: 0.24, pace: 3 },
      ),
    );
  const burst = s.strokes(hairs, 1.1);
  // The fine net of folds of any skin, and the spots of an old one.
  const net = s.cells(3, {
      seed: 21,
      jitter: 1,
      warp: [mid.map((v) => v * 3 * s.mm), blot.map((v) => v * 2 * s.mm)],
    }),
    spot = s.cells(15, { seed: 22, jitter: 1 }),
    graze = s.cells(120, { seed: 23, jitter: 1 });

  const height = s.field(),
    rough = s.field(),
    color = [s.field(), s.field(), s.field()];
  for (let i = 0; i < s.n; i++) {
    const livid = step(0.38, 1, settled[i]) ** 1.3,
      green = step(0.5, 1, turned[i]) ** 1.4 * (1 - livid * 0.7);
    // Skin pressed against the slab stays white inside the purple.
    const press = step(0.62, 0.9, 0.5 + 0.6 * blot[i] + 0.3 * grain[i]) * livid;
    const line = (1 - step(-1.3, 1.5, vein.d[i])) * (0.35 + 0.65 * green),
      thread = 1 - step(-0.3, 0.7, burst.d[i]);
    const id = spot.id[i];
    const mole =
      hash(id, 1) < 0.3
        ? 1 - step(0.55, 1, spot.near[i] / (0.7 + 2.3 * hash(id, 2) ** 3))
        : 0;
    const wound =
      hash(graze.id[i], 4) < 0.55
        ? 1 -
          step(
            0.5,
            1.1,
            (graze.near[i] * (1 + 0.35 * blot[i]) + 5 * mid[i]) /
              (6 + 13 * hash(graze.id[i], 5)),
          )
        : 0;
    const raw = wound * step(0.05, 0.6, 0.35 + 0.6 * grain[i] + 0.4 * blot[i]);
    const fold = 1 - step(0, 0.75, net.edge[i]);
    height[i] =
      wave[i] * 1.1 +
      mid[i] * 0.55 +
      blot[i] * 0.16 +
      grain[i] * 0.07 -
      fold * 0.1 +
      line * 0.28 +
      mole * 0.35 -
      raw * 0.32;
    for (let c = 0; c < 3; c++) {
      let v =
        mix(
          [0.285, 0.224, 0.168][c],
          [0.4, 0.342, 0.274][c],
          step(-0.9, 1, 0.7 * blot[i] + 0.6 * mid[i] + 0.35 * grain[i]),
        ) *
        (0.66 + 0.34 * film.l[i]);
      v = mix(v, [0.158, 0.083, 0.088][c], livid * (0.86 - 0.42 * press));
      v = mix(v, [0.142, 0.136, 0.086][c], green * 0.72);
      v = mix(v, [0.088, 0.077, 0.079][c], line * 0.7);
      v = mix(v, [0.21, 0.05, 0.052][c], thread * 0.5);
      v = mix(v, [0.085, 0.045, 0.028][c], mole * 0.8);
      v = mix(v, [0.09, 0.022, 0.016][c], raw * 0.86);
      v *= 1 - 0.13 * fold;
      color[c][i] = v;
    }
    rough[i] = clamp(
      0.54 +
        0.08 * grain[i] -
        0.05 * mid[i] -
        0.1 * livid -
        0.16 * raw +
        0.08 * (1 - film.l[i]),
      0.28,
      0.85,
    );
  }
  return { color, height, rough, reach: 6, strength: 1, gain: 1 };
}
