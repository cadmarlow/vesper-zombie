// Jute sacking: coarse uneven yarn, holes, loose hairs, damp and mould.
import { creases, weave } from "../cloth.mjs";
import { clamp, mix, random, step } from "../sheet.mjs";
import { patchwork, scan } from "../scan.mjs";
import { spread, tides } from "../stains.mjs";

export const metres = 0.5;
export const size = 512;

export default async function burlap(s) {
  const r = random(26),
    wide = metres * 1000;
  const yarn = weave(s, 3.4, 23, 0.7, 0.75);
  const film = patchwork(s, await scan("plaster"), {
    scale: 0.65,
    patch: 130,
    even: 150,
    seed: 24,
  });
  const soil = patchwork(s, await scan("concrete"), {
    scale: 0.5,
    patch: 90,
    crop: [0, 0, 1024, 730],
    even: 90,
    seed: 25,
  });
  const wave = s.fbm(150, { octaves: 5, seed: 26 }),
    mid = s.fbm(42, { octaves: 6, seed: 27, gain: 0.55 }),
    rag = s.fbm(7, { octaves: 4, seed: 28, gain: 0.6 }),
    fibre = s.fbm(1.7, { octaves: 2, seed: 29 });
  const fold = creases(s, 31, [
    [14, 170, 12, 3],
    [40, 70, 5, 1.2],
  ]);
  const hairs = [];
  for (let k = 0; k < 900; k++) {
    let x = r() * wide,
      y = r() * wide,
      a = r() * 6.28;
    const long = 3 + 13 * r() ** 2,
      turn = (r() - 0.5) * 1.1,
      path = [];
    for (let q = 0; q <= 5; q++) {
      path.push([x, y, 0.16 + 0.12 * r()]);
      a += turn;
      x += (Math.cos(a) * long) / 5;
      y += (Math.sin(a) * long) / 5;
    }
    hairs.push(path);
  }
  const hair = s.strokes(hairs, 0.6);
  const bend = s.field((i) => wave[i] * 44 + mid[i] * 24 + rag[i] * 4);
  const wet = tides(s, spread(s, r, 9, [20, 92], { rings: 3, power: 1.5 }), {
    bend,
    width: 2,
  });

  const height = s.field(),
    rough = s.field(),
    color = [s.field(), s.field(), s.field()];
  for (let i = 0; i < s.n; i++) {
    const z = yarn.relief[i],
      hole = 1 - step(-0.35, 0.2, z);
    const loose = 1 - step(-0.05, 0.22, hair.d[i]);
    height[i] =
      z * 0.95 + fibre[i] * 0.14 + fold[i] + wave[i] * 1.5 + loose * 0.5;
    const grime = step(0.25, 1.1, 1.45 - film.l[i] + 0.45 * mid[i]),
      soak = clamp(wet.soak[i] * 0.6),
      line = clamp(wet.rim[i] * 0.6);
    const mould = step(
      0.75,
      1.5,
      0.75 * mid[i] + 0.7 * wave[i] + 0.35 * rag[i] + 0.5,
    );
    for (let c = 0; c < 3; c++) {
      let v =
        [0.315, 0.222, 0.125][c] *
        (1 + 0.85 * yarn.tone[i]) *
        (0.6 + 0.4 * film.l[i]) *
        (0.75 + 0.25 * soil.l[i]);
      v *= 1 + 0.18 * fibre[i];
      v *= 0.62 + 0.38 * step(-0.1, 0.8, z);
      v = mix(v, [0.38, 0.29, 0.18][c], loose * 0.55);
      v *= mix(1, [0.5, 0.44, 0.38][c], grime * 0.75);
      v *= mix(1, [0.56, 0.49, 0.42][c], soak);
      v *= mix(1, [0.6, 0.5, 0.4][c], line);
      v *= mix(1, [0.3, 0.31, 0.27][c], mould * 0.8);
      v = mix(v, [0.034, 0.028, 0.022][c], hole);
      color[c][i] = v;
    }
    rough[i] = 0.95 - 0.08 * soak;
  }
  return { color, height, rough, reach: 5, strength: 1.2, gain: 1.05 };
}
