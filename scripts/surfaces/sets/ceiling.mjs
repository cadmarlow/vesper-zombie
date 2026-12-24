// Mineral fibre ceiling, four 60x60 panels in a steel grid, soaked and sagging.
import { clamp, hash, mix, random, step } from "../sheet.mjs";
import { patchwork, scan } from "../scan.mjs";
import { tides } from "../stains.mjs";

export const metres = 1.2;

export default async function ceiling(s) {
  const r = random(41);
  const felt = patchwork(s, await scan("plaster"), {
    scale: 1.2,
    patch: 210,
    even: 120,
    seed: 3,
  });
  const pulp = patchwork(s, await scan("concrete"), {
    scale: 0.9,
    patch: 150,
    crop: [0, 0, 1024, 730],
    seed: 4,
  });
  const rot = patchwork(s, await scan("metal"), {
    scale: 0.7,
    patch: 110,
    crop: [700, 640, 300, 260],
    even: 90,
    seed: 5,
  });
  const panel = s.tiling(2, 2, { gap: 24, shift: 0, turn: 0, seed: 2 });
  const wave = s.fbm(260, { octaves: 5, seed: 6 }),
    mid = s.fbm(70, { octaves: 6, seed: 7, gain: 0.55 }),
    rag = s.fbm(14, { octaves: 5, seed: 8, gain: 0.6 });

  // Fissures and pin holes of the pressed fibre, mostly along one direction.
  const worms = [];
  for (let k = 0; k < 9000; k++) {
    let x = r() * 1200,
      y = r() * 1200,
      a = (r() - 0.5) * 1.1 + (r() < 0.5 ? Math.PI : 0);
    const long = 1.5 + 10 * r() ** 2.6,
      size = 0.3 + 0.75 * r() ** 2,
      path = [];
    for (let q = 0; q <= 5; q++) {
      path.push([x, y, size * (0.5 + 0.9 * r())]);
      a += (r() - 0.5) * 0.9;
      x += (Math.cos(a) * long) / 5;
      y += (Math.sin(a) * long) / 5;
    }
    worms.push(path);
  }
  const worm = s.strokes(worms, 0.8);
  const pins = s.cells(5.4, { seed: 12, jitter: 1 });

  // Each panel drinks on its own, so stains stop at the grid.
  const bend = s.field((i) => wave[i] * 34 + mid[i] * 22 + rag[i] * 4);
  const spots = [];
  for (let p = 0; p < 4; p++)
    for (let k = 0; k < [2, 1, 2, 2][p]; k++)
      spots.push([
        ((p % 2) + 0.5) * 600 + (r() - 0.5) * 520,
        (Math.floor(p / 2) + 0.5) * 600 + (r() - 0.5) * 520,
        80 + 150 * r(),
        2 + Math.floor(r() * 4),
        0.55 + 0.45 * r(),
        p,
      ]);
  const { soak: stain, rim } = tides(s, spots, {
    bend,
    width: 3,
    clip: (i, spot) => panel.id[i] === spot[5],
  });
  const spores = s.cells(6, { seed: 81, jitter: 1 });
  const bloom = s.rank(
    s.field((i) => mid[i] * 0.95 + stain[i] * 0.18 + 0.35 * rag[i]),
  );

  const height = s.field(),
    rough = s.field(),
    color = [s.field(), s.field(), s.field()];
  const white = [0.55, 0.535, 0.485],
    core = [0.38, 0.33, 0.25];
  for (let i = 0; i < s.n; i++) {
    const p = panel.id[i],
      e = panel.edge[i],
      l = felt.l[i],
      g = pulp.l[i];
    const board = step(-0.3, 0.3, e);
    const u = panel.u[i] / 288,
      v = panel.v[i] / 288;
    // Wet panels hang between the bars; one corner came off its rail.
    const heavy = [17, 7, 11, 21][p];
    const sag = heavy * (1 - u * u) * (1 - v * v) + heavy * 0.35 * wave[i];
    const drop =
      6 *
      Math.max(
        0,
        1 -
          Math.hypot(
            1 - u * (hash(p, 2) < 0.5 ? -1 : 1),
            1 - v * (hash(p, 3) < 0.5 ? -1 : 1),
          ) /
            0.7,
      ) **
        2;
    const hole = 1 - step(-0.35, 0.3, worm.d[i]);
    const pin =
      hash(pins.id[i], 1) < 0.5
        ? 1 - step(0.25, 0.75 + 0.4 * hash(pins.id[i], 2), pins.near[i])
        : 0;
    const crumbled = 1 - step(1, 9, e + 7 * mid[i] + 7 * rag[i]);
    const soft = clamp(stain[i] * 0.7);
    let z =
      -4 +
      sag +
      drop +
      felt.height[i] * 0.4 +
      rag[i] * 0.12 +
      mid[i] * (0.15 + 1.3 * soft) -
      2.1 * hole -
      1.3 * pin -
      crumbled * (2.5 + rag[i]);
    // Pressed steel bars: flat face with folded edges, painted, rusting.
    const lip = Math.exp(-(((e + 1.2) / 1.1) ** 2)) * 0.5;
    z = mix(2.2 + rag[i] * 0.03 + lip, z, board);
    height[i] = z;

    const mould = (() => {
      const k = spores.id[i],
        thick = step(0.78, 1, bloom[i]);
      const size = 0.6 + 3.2 * hash(k, 2) ** 2.4;
      return Math.max(
        hash(k, 1) < thick
          ? 1 - step(size * 0.5, size * 1.3, spores.near[i])
          : 0,
        thick * thick * 0.32,
      );
    })();
    const rusty = step(
      0.5,
      0.86,
      0.44 + 0.75 * mid[i] + 0.45 * rag[i] + 0.35 * wave[i],
    );
    const gap = Math.exp(-Math.abs(e) / 2.2);
    for (let c = 0; c < 3; c++) {
      const chroma = mix(l, [felt.r, felt.g, felt.b][c][i], 0.6);
      let a =
        white[c] *
        (0.94 + 0.08 * hash(p, 5)) *
        (0.55 + 0.45 * chroma) *
        (0.8 + 0.2 * g);
      a = mix(a, core[c] * (0.4 + 0.6 * g), crumbled * 0.8);
      a *= mix(1, [0.7, 0.56, 0.38][c], clamp(stain[i] * 0.32));
      a *= mix(1, [0.46, 0.3, 0.155][c], clamp(rim[i] * 0.7));
      a *=
        (1 - 0.6 * hole) *
        (1 - 0.55 * pin) *
        mix(1, [0.16, 0.16, 0.13][c], mould * 0.75);
      let b = [0.5, 0.49, 0.45][c] * (0.6 + 0.4 * chroma);
      b = mix(b, [0.115, 0.055, 0.027][c] * (0.4 + 0.6 * rot.l[i]), rusty);
      let v3 = mix(b, a, board);
      v3 *= 1 - 0.75 * gap * (0.6 + 0.4 * board);
      color[c][i] = v3;
    }
    rough[i] = mix(mix(0.5, 0.85, rusty), 0.95 - 0.12 * soft, board);
  }
  return { color, height, rough, reach: 24 };
}
