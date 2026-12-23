// Church candle: runs over older runs, yellowed, dust and soot stuck to it.
import { clamp, hash, mix, random, step } from "../sheet.mjs";
import { patchwork, scan } from "../scan.mjs";

export const metres = 0.3;
export const size = 512;

export default async function wax(s) {
  const r = random(33),
    wide = metres * 1000;
  const film = patchwork(s, await scan("plaster"), {
    scale: 0.4,
    patch: 74,
    even: 120,
    seed: 3,
  });
  const wave = s.fbm(80, { octaves: 4, seed: 5, stretch: [0.8, 1.6] }),
    mid = s.fbm(22, { octaves: 5, seed: 6 }),
    rag = s.fbm(4, { octaves: 4, seed: 7, gain: 0.6 });
  const height = s.field((i) => wave[i] * 1.4 + mid[i] * 0.4),
    seam = s.field(1);
  // Generations of runs, broad old ones first. Each flows over the last, ends
  // in a bead and melts into its neighbours.
  const layers = [
    [9, 7, 13, 1.5],
    [11, 4.5, 9, 1.7],
    [13, 3, 7, 1.9],
    [13, 1.6, 5, 1.9],
    [12, 1.1, 3.4, 1.6],
  ];
  layers.forEach(([count, slim, stout, rise], layer) => {
    const runs = [];
    for (let k = 0; k < count; k++) {
      let x = ((k + r()) / count) * wide,
        y = r() * wide,
        lean = 0;
      const long = 24 + 200 * r() ** 1.4,
        radius = slim + (stout - slim) * r() ** 1.6,
        path = [];
      for (let q = 0; q <= 18; q++) {
        const t = q / 18;
        path.push([
          x,
          y,
          radius *
            (0.42 + 0.3 * step(0, 0.3, t) + 0.38 * step(0.8, 0.97, t)) *
            (0.86 + 0.28 * r()),
        ]);
        lean = lean * 0.7 + (r() - 0.5) * 1.5;
        x += lean;
        y += long / 18;
      }
      runs.push(path);
    }
    const run = s.strokes(runs, 5),
      under = s.blur(height, stout * 0.45);
    for (let i = 0; i < s.n; i++) {
      const d = run.d[i];
      if (d > 5) continue;
      const depth = clamp(-d / (stout * 0.62));
      const z =
        under[i] +
        (d < 0
          ? rise *
            (0.6 + 0.6 * hash(run.k[i], layer)) *
            Math.sqrt(1 - (1 - depth) ** 2)
          : -d * 1.2);
      // Smooth maximum: wax wets wax, there is no cut between two runs.
      const near = Math.max(0, 0.7 - Math.abs(z - height[i])) / 0.7;
      height[i] = Math.max(z, height[i]) + near * near * 0.16;
      const line = 1 - step(0, 0.5 + stout * 0.13, Math.abs(d + 0.1));
      seam[i] =
        d < 0
          ? mix(seam[i], 1, 0.8 * depth) * (1 - 0.6 * line)
          : seam[i] * (1 - 0.6 * line);
    }
  });
  const soft = s.blur(height, 0.35),
    low = s.blur(height, 5);
  const specks = s.cells(3, { seed: 12, jitter: 1 });
  const rough = s.field(),
    color = [s.field(), s.field(), s.field()];
  for (let i = 0; i < s.n; i++) {
    const hollow = clamp((low[i] - soft[i]) * 0.55 + (1 - seam[i]) * 0.55);
    const dust = step(
      0.2,
      1,
      0.55 + 0.45 * mid[i] + 0.9 * (1 - film.l[i]) + 0.3 * rag[i],
    );
    const k = specks.id[i];
    const soot =
      hash(k, 1) < 0.1
        ? 1 - step(0.15, 0.3 + 0.7 * hash(k, 2) ** 3, specks.near[i])
        : 0;
    height[i] = soft[i] + rag[i] * 0.035 + film.height[i] * 0.09 + soot * 0.1;
    for (let c = 0; c < 3; c++) {
      let v =
        [0.56, 0.46, 0.285][c] * (0.8 + 0.2 * film.l[i]) * (1 + 0.05 * wave[i]);
      // Light travels inside wax: hollows turn amber instead of grey.
      v *= mix(1, [0.72, 0.52, 0.28][c], hollow);
      v = mix(v, [0.21, 0.175, 0.125][c], dust * 0.42 * (0.4 + 0.6 * hollow));
      v *= mix(1, [0.12, 0.11, 0.1][c], soot * 0.9);
      color[c][i] = v;
    }
    rough[i] = clamp(
      0.36 + 0.07 * rag[i] + 0.3 * dust + 0.12 * (1 - film.l[i]),
      0.26,
      0.85,
    );
  }
  return { color, height, rough, reach: 6, strength: 0.8 };
}
