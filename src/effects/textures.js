import * as T from "three";
import { rng } from "../logic.js";

// The few pictures the particles need, painted once and kept for the page.

/** Smooth value noise on a torus of `cells`, 0 to 1. */
function field(size, cells, random) {
  const grid = Float32Array.from({ length: cells * cells }, random),
    out = new Float32Array(size * size);
  const ease = (t) => t * t * (3 - 2 * t);
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      const u = (x / size) * cells,
        v = (y / size) * cells,
        i = Math.floor(u),
        j = Math.floor(v),
        a = ease(u - i),
        b = ease(v - j);
      const at = (p, q) => grid[(q % cells) * cells + (p % cells)];
      out[y * size + x] =
        (at(i, j) * (1 - a) + at(i + 1, j) * a) * (1 - b) +
        (at(i, j + 1) * (1 - a) + at(i + 1, j + 1) * a) * b;
    }
  return out;
}
function picture(size, paint) {
  const data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      const i = y * size + x,
        [shade, alpha] = paint(
          i,
          (x + 0.5) / size - 0.5,
          (y + 0.5) / size - 0.5,
        );
      data.fill(255 * Math.min(1, Math.max(0, shade)), i * 4, i * 4 + 3);
      data[i * 4 + 3] = 255 * Math.min(1, Math.max(0, alpha));
    }
  const map = new T.DataTexture(data, size, size);
  map.magFilter = T.LinearFilter;
  map.minFilter = T.LinearMipmapLinearFilter;
  map.generateMipmaps = true;
  map.userData.sharedSurface = true;
  map.needsUpdate = true;
  return map;
}
const kept = new Map();
const once = (name, make) => () => {
  if (!kept.has(name)) kept.set(name, make());
  return kept.get(name);
};
const soft = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/** Dust and smoke: billows with an eroded border. */
export const puffTexture = once("puff", () => {
  const n = 128,
    random = rng(6113),
    layers = [4, 9, 19, 38].map((cells) => field(n, cells, random));
  return picture(n, (i, x, y) => {
    const billow = layers.reduce(
      (sum, layer, k) => sum + Math.abs(layer[i] * 2 - 1) * 0.56 ** k,
      0,
    );
    const r = Math.hypot(x, y) * 2;
    const body = 1 - soft(0.18, 0.98, r + (billow - 0.75) * 0.55);
    return [0.72 + 0.34 * (billow - 0.6) - y * 0.22, body ** 1.35];
  });
});

/** Fine droplets hanging in the air: grains, not smoke. */
export const sprayTexture = once("spray", () => {
  const n = 128,
    random = rng(2719),
    sum = new Float32Array(n * n);
  for (let k = 0; k < 620; k++) {
    const a = random() * Math.PI * 2,
      r = (random() + random() * random()) * 0.25 * n,
      size = 0.5 + random() ** 4 * 3.1,
      x = n / 2 + Math.cos(a) * r,
      y = n / 2 + Math.sin(a) * r,
      long = 1 + random() * 1.7;
    const reach = Math.ceil(size * long + 1);
    for (let j = -reach; j <= reach; j++)
      for (let i = -reach; i <= reach; i++) {
        const px = Math.round(x) + i,
          py = Math.round(y) + j;
        if (px < 1 || py < 1 || px > n - 2 || py > n - 2) continue;
        // Drawn out along the way it flew.
        const u = (i * Math.cos(a) + j * Math.sin(a)) / long,
          v = -i * Math.sin(a) + j * Math.cos(a);
        sum[py * n + px] +=
          0.85 * (1 - soft(size - 0.7, size + 0.7, Math.hypot(u, v)));
      }
  }
  const veil = field(n, 11, random);
  return picture(n, (i, x, y) => {
    const r = Math.hypot(x, y) * 2;
    return [
      1,
      Math.min(1, sum[i]) * (1 - soft(0.82, 0.98, r)) +
        0.42 * veil[i] * (1 - soft(0.05, 0.8, r)),
    ];
  });
});

/** Across: soft. Along: constant. A beam or the wake of a round. */
export const beamTexture = once("beam", () =>
  picture(32, (i, x) => [1, (1 - soft(0, 0.5, Math.abs(x))) ** 2]),
);

/** A column of light in the haze: from the ground up, thinner and fainter. */
export const shaftTexture = once("shaft", () => {
  const n = 128,
    haze = field(n, 7, rng(4127)),
    streaks = field(n, 23, rng(911));
  return picture(n, (i, x, y) => {
    const up = y + 0.5,
      off = Math.abs(x) / (0.5 - 0.17 * up),
      // Rays run upward: one line of the noise, all along the column.
      ray = streaks[i % n];
    const body = Math.max(0, 1 - off) ** 1.7,
      fade = soft(0, 0.05, up) * Math.max(0, 1 - up) ** 1.55;
    return [1, body * fade * (0.62 + 0.22 * ray + 0.3 * haze[i])];
  });
});
