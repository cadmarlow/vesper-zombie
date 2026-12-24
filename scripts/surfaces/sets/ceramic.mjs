// Sanitary glaze: crazed, chipped, streaked with rust and limescale by taps
// that dripped for years.
import { clamp, hash, mix, random, step } from "../sheet.mjs";
import { patchwork, scan } from "../scan.mjs";
import { scratches } from "../scratches.mjs";
import { spread, tides } from "../stains.mjs";
import { stamp } from "../stamps.mjs";

export const metres = 0.8;
export const size = 512;

export default async function ceramic(s) {
  const r = random(41);
  const film = patchwork(s, await scan("plaster"), {
    scale: 0.95,
    patch: 190,
    even: 140,
    seed: 3,
  });
  const chalk = patchwork(s, await scan("concrete"), {
    scale: 0.7,
    patch: 130,
    crop: [0, 0, 1024, 730],
    even: 70,
    seed: 4,
  });
  const wave = s.fbm(230, { octaves: 5, seed: 5 }),
    even = s.blur(wave, 170),
    mid = s.fbm(58, { octaves: 6, seed: 6, gain: 0.55 }),
    rag = s.fbm(9, { octaves: 4, seed: 7, gain: 0.6 });
  const craze = s.fracture(30, { seed: 8, wobble: 0.16, spread: 1 });
  const age = s.rank(
    s.field((i) => 0.6 * (wave[i] - even[i]) + 0.8 * mid[i] + 0.15 * rag[i]),
  );
  // Two waters: one brings iron, the other lime. Each runs from a few places.
  const spring = (count, small, large) => {
    const source = s.field();
    for (const [x, y, size, , strength] of spread(s, r, count, [small, large], {
      power: 1.8,
    }))
      stamp(s, x, y, 0, size * 1.6, (i, u, v) => {
        const d = Math.hypot(u, v * 1.6) + rag[i] * size * 0.35;
        source[i] = Math.max(
          source[i],
          strength * (1 - step(size * 0.5, size, d)),
        );
      });
    return source;
  };
  const iron = s.blur(
      s.drain(spring(12, 2, 15), 150, { seed: 21, wander: 0.35, size: 70 }),
      1.4,
    ),
    lime = s.blur(
      s.drain(spring(9, 6, 26), 85, { seed: 22, wander: 0.3, size: 60 }),
      2,
    );
  const bend = s.field((i) => wave[i] * 40 + mid[i] * 22 + rag[i] * 3);
  const pool = tides(s, spread(s, r, 12, [16, 90], { rings: 3 }), {
    bend,
    width: 1.6,
  });
  const chips = s.cells(64, { seed: 24, jitter: 1 });
  const mark = s.strokes(
    scratches(s, 25, 700, { length: [6, 90], width: [0.1, 0.35], bent: 0.4 }),
    0.8,
  );

  const height = s.field(),
    rough = s.field(),
    color = [s.field(), s.field(), s.field()];
  for (let i = 0; i < s.n; i++) {
    const k = chips.id[i];
    const chip =
      hash(k, 1) < 0.17
        ? step(
            -0.4,
            0.5,
            1.6 +
              5.5 * hash(k, 2) ** 2 -
              chips.near[i] * (1 + 0.45 * rag[i] + 0.3 * mid[i]),
          )
        : 0;
    const crack =
        (1 - step(0.1, 0.75, craze.edge[i])) * step(0.25, 0.6, age[i]),
      main = 1 - step(0.15, 0.9, craze.major[i]);
    const scale = clamp(
      step(
        0.18,
        0.8,
        lime[i] + 0.35 * rag[i] * step(0.05, 0.3, lime[i]) + 0.2 * mid[i],
      ) +
        pool.rim[i] * 0.55 +
        step(0.93, 0.99, 1 - age[i]) * 0.6,
    );
    const rust = clamp(
      iron[i] * (0.8 + 0.3 * rag[i] + 0.25 * mid[i]) + pool.soak[i] * 0.3,
    );
    const grime = step(0.35, 1.15, 1.4 - film.l[i] + 0.4 * mid[i]);
    const scratch = 1 - step(-0.12, 0.35, mark.d[i]);
    height[i] =
      wave[i] * 0.5 +
      mid[i] * 0.05 -
      crack * 0.02 -
      main * 0.05 +
      scale * (0.14 + 0.14 * rag[i] + chalk.height[i] * 0.4) -
      chip * (1.1 + 0.35 * rag[i]);
    for (let c = 0; c < 3; c++) {
      let v = [0.635, 0.615, 0.55][c] * (0.88 + 0.12 * film.l[i]);
      v *= mix(1, [0.72, 0.67, 0.56][c], grime * 0.85);
      v *= mix(
        1,
        [0.45, 0.33, 0.21][c],
        clamp(crack * (0.25 + 0.5 * grime) + main * 0.7),
      );
      v = mix(v, [0.52, 0.49, 0.42][c] * (0.6 + 0.4 * chalk.l[i]), scale * 0.7);
      v *= mix(1, [0.55, 0.29, 0.1][c], clamp(rust));
      v *= 1 - 0.14 * scratch;
      v = mix(v, [0.33, 0.28, 0.21][c] * (0.4 + 0.6 * chalk.l[i]), chip);
      color[c][i] = v;
    }
    rough[i] = clamp(
      mix(
        0.13 + 0.2 * grime + 0.18 * rust + 0.14 * scratch + 0.1 * crack,
        0.62,
        scale * 0.85,
      ) +
        0.6 * chip,
      0.1,
      0.9,
    );
  }
  return { color, height, rough, reach: 5, strength: 1.1, gain: 1.2 };
}
