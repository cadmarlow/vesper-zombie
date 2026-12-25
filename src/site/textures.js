import * as T from "three";
import { loadTexture } from "../surfaces.js";
import { rng } from "../logic.js";

// Architecture is seen at arm's length along whole walls: twice the pixels.
const LARGE = new Set(
  "peel tiles lino ceiling formwork render mud masonry cobble limestone ossuary skulls shroud floor stone ashlar plaster concrete metal wood cloth steel".split(
    " ",
  ),
);
const sets = new Map();

/** Loads texture sets: name → [colour, normal, occlusion/roughness/metal]. */
export async function prepareSets(names, mobile) {
  await Promise.all(
    [...new Set(names)].map(async (name) => {
      const large = LARGE.has(name),
        size = mobile ? (large ? 512 : 256) : large ? 1024 : 512;
      const key = `${name}-${size}`;
      if (sets.get(name)?.key === key) return;
      const maps = await Promise.all(
        ["color", "normal", "arm"].map((channel) =>
          loadTexture(
            `/textures/${name}-${channel}-${size}.webp`,
            channel === "color",
          ),
        ),
      );
      // A missing scan leaves a flat surface, never an aborted session.
      sets.set(
        name,
        maps.every(Boolean) ? { key, maps } : { key: "", maps: flat() },
      );
    }),
  );
}
export const textureSet = (name) => sets.get(name)?.maps ?? flat();

let blank = null;
function flat() {
  const pixel = (r, g, b, space) => {
    const t = new T.DataTexture(new Uint8Array([r, g, b, 255]), 1, 1);
    t.colorSpace = space;
    t.wrapS = t.wrapT = T.RepeatWrapping;
    t.userData.sharedSurface = true;
    t.needsUpdate = true;
    return t;
  };
  return (blank ||= [
    pixel(150, 145, 135, T.SRGBColorSpace),
    pixel(128, 128, 255, T.NoColorSpace),
    pixel(255, 200, 255, T.NoColorSpace),
  ]);
}

let grunge = null;
/**
 * Four tileable layers of cloudy noise. All ageing is read from it: broad
 * patches in R and G, mould islands in B, grit in A.
 */
export function noiseTexture() {
  if (grunge) return grunge;
  const n = 256,
    random = rng(4177),
    data = new Uint8Array(n * n * 4);
  const layer = (octaves) => {
    const grids = octaves.map(([cells, weight]) => ({
      cells,
      weight,
      values: Float32Array.from({ length: cells * cells }, () => random()),
    }));
    const out = new Float32Array(n * n);
    for (let y = 0; y < n; y++)
      for (let x = 0; x < n; x++) {
        let sum = 0;
        for (const { cells, weight, values } of grids) {
          const u = (x / n) * cells,
            v = (y / n) * cells,
            i = Math.floor(u),
            j = Math.floor(v);
          let a = u - i,
            b = v - j;
          a = a * a * (3 - 2 * a);
          b = b * b * (3 - 2 * b);
          const at = (p, q) => values[(q % cells) * cells + (p % cells)];
          sum +=
            weight *
            ((at(i, j) * (1 - a) + at(i + 1, j) * a) * (1 - b) +
              (at(i, j + 1) * (1 - a) + at(i + 1, j + 1) * a) * b);
        }
        out[y * n + x] = sum;
      }
    // Stretch to the full range, so thresholds mean the same in every layer.
    let low = Infinity,
      high = -Infinity;
    for (const v of out) {
      low = Math.min(low, v);
      high = Math.max(high, v);
    }
    return out.map((v) => (v - low) / (high - low));
  };
  const layers = [
    layer([
      [4, 0.5],
      [9, 0.27],
      [21, 0.15],
      [47, 0.08],
    ]),
    layer([
      [5, 0.45],
      [13, 0.3],
      [31, 0.17],
      [67, 0.08],
    ]),
    layer([
      [7, 0.4],
      [19, 0.32],
      [53, 0.28],
    ]),
    layer([
      [37, 0.4],
      [83, 0.35],
      [128, 0.25],
    ]),
  ];
  for (let i = 0; i < n * n; i++)
    for (let c = 0; c < 4; c++)
      data[i * 4 + c] = Math.round(layers[c][i] * 255);
  grunge = new T.DataTexture(data, n, n);
  grunge.wrapS = grunge.wrapT = T.RepeatWrapping;
  grunge.magFilter = T.LinearFilter;
  grunge.minFilter = T.LinearMipmapLinearFilter;
  grunge.generateMipmaps = true;
  grunge.userData.sharedSurface = true;
  grunge.needsUpdate = true;
  return grunge;
}
