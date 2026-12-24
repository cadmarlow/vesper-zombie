// Old satin stainless: brushed along x, scratched, wiped with a dirty rag,
// left wet.
import { clamp, hash, mix, random, step } from "../sheet.mjs";
import { patchwork, scan } from "../scan.mjs";
import { scratches } from "../scratches.mjs";
import { spread, tides } from "../stains.mjs";
import { stamp } from "../stamps.mjs";

export const metres = 1;
export const size = 512;

export default async function inox(s) {
  const r = random(9),
    wide = metres * 1000;
  const film = patchwork(s, await scan("plaster"), {
    scale: 1.1,
    patch: 230,
    even: 150,
    seed: 3,
  });
  const wave = s.fbm(260, { octaves: 5, seed: 5 }),
    mid = s.fbm(70, { octaves: 6, seed: 6, gain: 0.55 }),
    rag = s.fbm(12, { octaves: 4, seed: 7, gain: 0.6 });
  const lines = [
    [2, 90, 1],
    [3.6, 70, 1],
    [9, 40, 2],
    [30, 16, 2],
  ].map(([thin, long, octaves], k) =>
    s.fbm(thin, { octaves, seed: 80 + k, stretch: [long, 1] }),
  );
  const brush = s.field(
    (i) =>
      0.45 * lines[0][i] +
      0.45 * lines[1][i] +
      0.35 * lines[2][i] +
      0.25 * lines[3][i],
  );

  const thin = s.strokes(
      scratches(s, 11, 5200, {
        length: [6, 190],
        width: [0.1, 0.32],
        along: 0.45,
        bent: 0.25,
      }),
      0.9,
    ),
    deep = s.strokes(
      scratches(s, 12, 130, {
        length: [20, 330],
        width: [0.25, 0.7],
        along: 0.45,
      }),
      0.9,
    );
  // The rag leaves grease in fine parallel lines that follow its gesture.
  const wiped = s.field();
  for (let pass = 0; pass < 3; pass++) {
    const wipe = s.strokes(
      scratches(s, 40 + pass, 11, {
        length: [160, 520],
        width: [16, 42],
        along: 0.45,
        bent: 0.9,
      }),
      1,
    );
    for (let i = 0; i < s.n; i++) {
      if (wipe.d[i] > 0) continue;
      const p = (wipe.s[i] + 1) * 13 + wipe.k[i] * 61,
        a = Math.floor(p);
      const line =
        mix(hash(a, 7 + pass), hash(a + 1, 7 + pass), step(0, 1, p - a)) - 0.5;
      const fade =
        Math.min(1, -wipe.d[i] / 5) * Math.sin(Math.PI * wipe.t[i]) ** 0.5;
      wiped[i] += line * fade * (0.6 + 0.4 * rag[i]);
    }
  }
  const bend = s.field((i) => wave[i] * 34 + mid[i] * 20 + rag[i] * 3);
  const puddle = tides(s, spread(s, r, 12, [22, 105], { rings: 2 }), {
    bend,
    width: 1.5,
  });
  // Splashes dry into small rings.
  const drop = s.cells(21, { seed: 13, jitter: 1 });
  const ring = s.field((i) => {
    const k = drop.id[i];
    if (hash(k, 1) > 0.3 + 0.3 * wave[i]) return 0;
    const o =
      drop.near[i] * (1 + 0.16 * rag[i]) - (1.6 + 6.5 * hash(k, 2) ** 2);
    return (
      (0.35 + 0.65 * hash(k, 3)) *
      (Math.exp(-((o / 0.8) ** 2)) + (o < 0 ? 0.22 : 0))
    );
  });
  // Water that ran down and dried: two dirty edges, cleaner between them.
  const falls = Array.from({ length: 34 }, () => {
    let x = r() * wide,
      y = r() * wide;
    const long = 60 + 330 * r() ** 2,
      radius = 0.9 + 2.4 * r() ** 2,
      path = [];
    for (let q = 0; q <= 16; q++) {
      path.push([x, y, radius * (0.8 + 0.4 * r()) * (q > 14 ? 1.35 : 1)]);
      x += (r() - 0.5) * 3;
      y += long / 16;
    }
    return path;
  });
  const fall = s.strokes(falls, 3);
  const freckle = s.cells(7.5, { seed: 16, jitter: 1 });
  const crowd = s.rank(s.field((i) => 0.8 * mid[i] + 0.35 * wave[i]));
  const dent = s.field();
  for (let k = 0; k < 9; k++) {
    const reach = 26 + 44 * r(),
      depth = 0.5 + 1.1 * r(),
      slim = 0.5 + 0.5 * r();
    stamp(s, r() * wide, r() * wide, r() * 6.28, reach, (i, u, v) => {
      const d = Math.hypot(u, v / slim) / reach;
      if (d < 1) dent[i] -= depth * (0.5 + 0.5 * Math.cos(Math.PI * d)) ** 1.5;
    });
  }

  const height = s.field(),
    rough = s.field(),
    blue = s.field(),
    color = [s.field(), s.field(), s.field()];
  for (let i = 0; i < s.n; i++) {
    const hair = 1 - step(-0.12, 0.3, thin.d[i]),
      gouge = 1 - step(-0.15, 0.35, deep.d[i]);
    const k = freckle.id[i],
      rusty = hash(k, 1) < 0.55 * step(0.86, 1, crowd[i]),
      grow = 0.6 + 1.9 * hash(k, 2) ** 2.4;
    const spot = rusty
        ? 1 - step(grow * 0.4, grow, freckle.near[i] * (1 + 0.5 * rag[i]))
        : 0,
      halo = rusty ? 1 - step(grow * 0.7, grow + 3.5, freckle.near[i]) : 0;
    const run =
      Math.exp(-((fall.d[i] / 0.9) ** 2)) * (0.4 + 0.6 * fall.t[i]) +
      (fall.d[i] < 0 ? 0.15 : 0);
    const haze = clamp(puddle.soak[i] * 0.55),
      // Wiped here and there: an outline that closes looks drawn.
      left = step(-0.5, 0.75, mid[i] + 0.6 * rag[i]),
      line = clamp((puddle.rim[i] * 0.42 + ring[i] * 0.4 + run * 0.5) * left);
    const dirt = clamp(
      line * (0.55 + 0.45 * step(-0.6, 0.4, rag[i] + mid[i])) +
        halo * 0.5 +
        0.25 * step(0.75, 1.3, 1.5 - film.l[i] + 0.25 * mid[i]),
    );
    height[i] =
      wave[i] * 0.7 +
      dent[i] +
      brush[i] * 0.07 -
      hair * 0.05 -
      gouge * 0.12 +
      spot * 0.12 +
      line * 0.02;
    for (let c = 0; c < 3; c++) {
      let v =
        [0.55, 0.535, 0.505][c] *
        (1 + 0.07 * brush[i] + 0.05 * wiped[i]) *
        (0.9 + 0.1 * film.l[i]);
      v *= 1 + 0.12 * hair - 0.25 * gouge;
      // The film hides the metal: brown, dark, never a coat of paint.
      v = mix(v, [0.15, 0.108, 0.068][c], dirt * 0.68);
      v = mix(v, [0.115, 0.046, 0.018][c] * (0.7 + 0.5 * hash(k, 3)), spot);
      color[c][i] = v;
    }
    const satin =
      0.35 +
      0.1 * brush[i] +
      0.17 * wiped[i] +
      0.07 * mid[i] -
      0.12 * step(0.98, 1.2, film.l[i]);
    rough[i] = mix(
      clamp(
        satin + 0.09 * haze + 0.2 * dirt + 0.07 * hair + 0.1 * gouge,
        0.27,
        0.62,
      ),
      0.86,
      spot,
    );
    blue[i] = clamp(1 - 0.62 * dirt - 0.95 * spot);
  }
  return { color, height, rough, blue, reach: 4, strength: 0.8, gain: 1.7 };
}
