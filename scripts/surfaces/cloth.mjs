// Threads and creases shared by the woven sets.
import { clamp, hash, random } from "./sheet.mjs";

// Fine cloth: single threads are thinner than a texel, what remains visible is
// their slubs, long thin lines in both directions of the loom.
export function slubs(s, seed, thin = 1.6) {
  const lines = (size, long, k) =>
    s.fbm(size, { octaves: 1, seed: seed + k, stretch: long });
  const a = lines(thin, [1, 26], 0),
    b = lines(thin, [26, 1], 1),
    c = lines(thin * 2.4, [1, 34], 2),
    d = lines(thin * 2.4, [34, 1], 3);
  return s.field((i) => 0.55 * (a[i] + b[i]) + 0.4 * (c[i] + d[i]));
}

// Coarse cloth: every yarn is modelled. `relief` is -0.4 in the holes and 1 on
// the crests, `tone` the lightness of the yarn on top, `warp` tells which one.
export function weave(s, pitch, seed, slub = 0.5, sway = 0.55) {
  const { w, h, mm } = s;
  const nx = Math.round(w / mm / pitch / 2) * 2,
    ny = Math.round(h / mm / pitch / 2) * 2;
  const r = random(seed);
  const thick = (n) =>
    Float32Array.from({ length: n }, () => 1 + (r() - 0.5) * slub);
  const warpY = thick(nx),
    weftX = thick(ny);
  const [thickA, thickB] = [
    [1, 30],
    [30, 1],
  ].map((stretch, k) =>
    s.fbm(pitch * 1.6, { octaves: 2, seed: seed + 1 + k, stretch }),
  );
  const [swayA, swayB] = [3, 4].map((k) =>
    s.fbm(pitch * 10, { octaves: 3, seed: seed + k }),
  );
  const relief = s.field(),
    tone = s.field(),
    warp = s.field();
  s.field((i, x, y) => {
    const u = (x / w) * nx + swayA[i] * sway + nx,
      v = (y / h) * ny + swayB[i] * sway + ny;
    const a = Math.floor(u),
      b = Math.floor(v),
      fu = u - a - 0.5,
      fv = v - b - 0.5;
    const over = (a + b) & 1 ? 1 : -1;
    const wa = warpY[a % nx] * (1 + 0.28 * thickA[i]),
      wb = weftX[b % ny] * (1 + 0.28 * thickB[i]);
    const ra = Math.sqrt(clamp(1 - (fu / (0.52 * wa)) ** 2)),
      rb = Math.sqrt(clamp(1 - (fv / (0.52 * wb)) ** 2));
    const za = ra ? ra * 0.62 + over * 0.38 * Math.cos(fv * Math.PI) : -0.4,
      zb = rb ? rb * 0.62 - over * 0.38 * Math.cos(fu * Math.PI) : -0.4;
    relief[i] = Math.max(za, zb);
    warp[i] = za > zb ? 1 : 0;
    tone[i] =
      za > zb
        ? wa * (0.86 + 0.28 * hash(a % nx, seed)) - 1
        : wb * (0.86 + 0.28 * hash(b % ny, seed + 9)) - 1;
    return 0;
  });
  return { relief, tone, warp };
}

// Creases a body and years of folding left: crisp crest, soft flanks, dying
// out at both ends. sets: [count, length, width, height] in millimetres.
export function creases(s, seed, sets) {
  const r = random(seed),
    out = s.field(),
    { w, h, mm } = s,
    parts = 12;
  for (const [count, length, width, height] of sets)
    for (let k = 0; k < count; k++) {
      let x = r() * (w / mm),
        y = r() * (h / mm),
        a = r() * 6.28;
      const long = length * (0.4 + 1.1 * r()),
        turn = (r() - 0.5) * 0.3,
        power = height * (r() < 0.35 ? -1 : 1) * (0.35 + 0.65 * r());
      const px = [x],
        py = [y];
      for (let q = 0; q < parts; q++) {
        a += turn + (r() - 0.5) * 0.45;
        px.push((x += (Math.cos(a) * long) / parts));
        py.push((y += (Math.sin(a) * long) / parts));
      }
      // Creases add up: where two of them cross, the cloth stays whole.
      const reach = width * 3.4,
        [x0, x1, y0, y1] = [
          Math.min(...px) - reach,
          Math.max(...px) + reach,
          Math.min(...py) - reach,
          Math.max(...py) + reach,
        ].map((v) => Math.round(v * mm));
      for (let j = y0; j <= y1; j++)
        for (let i = x0; i <= x1; i++) {
          let best = reach * reach,
            at = 0;
          for (let q = 0; q < parts; q++) {
            const lx = px[q + 1] - px[q],
              ly = py[q + 1] - py[q],
              ex = i / mm - px[q],
              ey = j / mm - py[q];
            const u = clamp((ex * lx + ey * ly) / (lx * lx + ly * ly)),
              d = (ex - lx * u) ** 2 + (ey - ly * u) ** 2;
            if (d < best) {
              best = d;
              at = (q + u) / parts;
            }
          }
          if (best >= reach * reach || at <= 0 || at >= 1) continue;
          const d = Math.sqrt(best);
          out[(((j % h) + h) % h) * w + (((i % w) + w) % w)] +=
            power *
            Math.exp(-Math.sqrt((d / width) ** 2 + 0.03)) *
            (1 - d / reach) *
            Math.sin(Math.PI * at) ** 0.7;
        }
    }
  return out;
}
