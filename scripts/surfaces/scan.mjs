// Photographic raw material. The CC0 scans of public/textures give what noise
// cannot: real grain, real stains. They are cut into patches, turned, evened
// out and reassembled, so that nothing of the original layout can be seen.
import path from "node:path";
import sharp from "sharp";
import { random, step } from "./sheet.mjs";

export const TEXTURES = path.resolve(
  path.dirname(new URL(import.meta.url).pathname),
  "../../public/textures",
);
const TO_LINEAR = Float32Array.from({ length: 256 }, (_, i) => {
  const c = i / 255;
  return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
});

async function pixels(file) {
  const { data, info } = await sharp(file)
    .removeAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  return { data, n: info.width };
}

// In-place radix-2 transform of interleaved complex numbers.
function fft(re, im, offset, stride, n, inverse) {
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) {
      const a = offset + i * stride,
        b = offset + j * stride;
      [re[a], re[b]] = [re[b], re[a]];
      [im[a], im[b]] = [im[b], im[a]];
    }
  }
  for (let len = 2; len <= n; len <<= 1) {
    const angle = ((inverse ? 2 : -2) * Math.PI) / len,
      half = len >> 1;
    for (let k = 0; k < half; k++) {
      const c = Math.cos(angle * k),
        s = Math.sin(angle * k);
      for (let i = k; i < n; i += len) {
        const a = offset + i * stride,
          b = a + half * stride;
        const x = re[b] * c - im[b] * s,
          y = re[b] * s + im[b] * c;
        re[b] = re[a] - x;
        im[b] = im[a] - y;
        re[a] += x;
        im[a] += y;
      }
    }
  }
}
function fft2(re, im, n, inverse) {
  for (let y = 0; y < n; y++) fft(re, im, y * n, 1, n, inverse);
  // Columns are gathered first: a strided walk over the raster is very slow.
  const a = new Float64Array(n),
    b = new Float64Array(n);
  for (let x = 0; x < n; x++) {
    for (let y = 0; y < n; y++) {
      a[y] = re[y * n + x];
      b[y] = im[y * n + x];
    }
    fft(a, b, 0, 1, n, inverse);
    for (let y = 0; y < n; y++) {
      re[y * n + x] = a[y];
      im[y * n + x] = b[y];
    }
  }
}

// Height whose slopes fit a normal map best (Frankot-Chellappa). Waves longer
// than `longest` pixels are dropped: compression noise makes them drift.
function integrate(data, n, longest) {
  const p = new Float64Array(n * n),
    q = new Float64Array(n * n);
  for (let i = 0; i < n * n; i++) {
    const x = data[i * 3] / 127.5 - 1,
      y = data[i * 3 + 1] / 127.5 - 1,
      z = Math.max(0.2, data[i * 3 + 2] / 127.5 - 1);
    p[i] = -x / z;
    q[i] = y / z;
  }
  // Both slope fields are real: one complex transform carries the two.
  fft2(p, q, n, false);
  const re = new Float64Array(n * n),
    im = new Float64Array(n * n);
  for (let v = 0; v < n; v++)
    for (let u = 0; u < n; u++) {
      const i = v * n + u,
        j = ((n - v) % n) * n + ((n - u) % n);
      const fu = ((u > n / 2 ? u - n : u) * 2 * Math.PI) / n,
        fv = ((v > n / 2 ? v - n : v) * 2 * Math.PI) / n;
      const k = fu * fu + fv * fv;
      if (!k) continue;
      const pr = (p[i] + p[j]) / 2,
        pi = (q[i] - q[j]) / 2,
        qr = (q[i] + q[j]) / 2,
        qi = (p[j] - p[i]) / 2;
      const keep = 1 / (1 + ((2 * Math.PI) / longest) ** 4 / (k * k));
      re[i] = ((fu * pi + fv * qi) / k) * keep;
      im[i] = ((-fu * pr - fv * qr) / k) * keep;
    }
  fft2(re, im, n, true);
  return Float32Array.from(re, (x) => x / (n * n));
}

const cache = new Map();
// Linear albedo, height in pixels, roughness and occlusion of a scan.
export async function scan(name) {
  if (!cache.has(name))
    cache.set(
      name,
      (async () => {
        const [color, normal, arm] = await Promise.all(
          ["color", "normal", "arm"].map((c) =>
            pixels(path.join(TEXTURES, `${name}-${c}-1024.webp`)),
          ),
        );
        const n = color.n,
          channel = (o) =>
            Float32Array.from(
              { length: n * n },
              (_, i) => TO_LINEAR[color.data[i * 3 + o]],
            );
        return {
          name,
          n,
          rgb: [channel(0), channel(1), channel(2)],
          height: integrate(normal.data, n, 160),
          rough: Float32Array.from(
            { length: n * n },
            (_, i) => arm.data[i * 3 + 1] / 255,
          ),
        };
      })(),
    );
  return cache.get(name);
}

function read(f, n, x, y) {
  const fx = Math.floor(x),
    fy = Math.floor(y),
    a = x - fx,
    b = y - fy;
  const x0 = ((fx % n) + n) % n,
    y0 = ((fy % n) + n) % n,
    x1 = (x0 + 1) % n,
    y1 = (y0 + 1) % n;
  const p = f[y0 * n + x0] + (f[y0 * n + x1] - f[y0 * n + x0]) * a,
    q = f[y1 * n + x0] + (f[y1 * n + x1] - f[y1 * n + x0]) * a;
  return p + (q - p) * b;
}

// Even out a scan: detail finer than `sigma` pixels, as a ratio to the local
// mean (1 = neutral). Colour keeps its local hue shifts.
function flatten(source, sigma, Sheet) {
  const key = `flat-${sigma}`;
  if (!source[key]) {
    const s = new Sheet(source.n, source.n / 1000);
    source[key] = source.rgb.map((f) => {
      const low = s.blur(f, sigma);
      return Float32Array.from(f, (v, i) => v / Math.max(1e-3, low[i]));
    });
  }
  return source[key];
}

// Cover a sheet with patches of a scan.
//   scale   sheet millimetres per scan pixel
//   patch   patch size in millimetres
//   crop    [x, y, w, h] in scan pixels: the part of the photo to use
//   turn    "any", "half" (grain direction kept) or "none"
//   even    evening radius in scan pixels
//   raw     another field on the photo's grid (a mask, a roughness) to carry
// Returns ratios r, g, b, l (luminance) around 1 and the relief in mm.
export function patchwork(
  s,
  source,
  {
    scale = 1,
    patch = 160,
    crop = null,
    turn = "any",
    even = 60,
    seed = 1,
    seam = 7,
    ids = null,
    raw = null,
  } = {},
) {
  const n = source.n,
    [cx, cy, cw, ch] = crop ?? [0, 0, n, n];
  const flat = flatten(source, even, s.constructor);
  const wx = s.fbm(patch * 0.5, { octaves: 5, seed: seed + 31 }),
    wy = s.fbm(patch * 0.5, { octaves: 5, seed: seed + 32 });
  const pull = patch * 0.2 * s.mm;
  const layout =
    ids ??
    s.cells(patch, {
      seed,
      jitter: 0.8,
      warp: [wx.map((v) => v * pull), wy.map((v) => v * pull)],
    });
  // Each patch reads the photo through its own random placement.
  const r = random(seed + 9),
    place = [];
  const count =
    layout.count ?? 1 + layout.id.reduce((a, b) => Math.max(a, b), 0);
  const reach = (patch * 0.8) / scale;
  for (let k = 0; k < count; k++) {
    const t =
      turn === "any"
        ? r() * Math.PI * 2
        : turn === "half"
          ? r() < 0.5
            ? 0
            : Math.PI
          : 0;
    const flip = r() < 0.5 ? -1 : 1;
    // Room to move without leaving the crop: past its border the photo is
    // mirrored, which only grain without figures can hide.
    const slackX = Math.max(cw * 0.15, cw - reach * 2),
      slackY = Math.max(ch * 0.15, ch - reach * 2);
    place.push([
      cx + cw / 2 + (crop ? (r() - 0.5) * slackX : r() * n),
      cy + ch / 2 + (crop ? (r() - 0.5) * slackY : r() * n),
      Math.cos(t),
      Math.sin(t),
      flip,
    ]);
  }
  // Position of every pixel relative to its patch, and the patch next door.
  const { w, h, mm } = s;
  const px = new Float32Array(count),
    py = new Float32Array(count),
    seen = new Uint8Array(count);
  const other = new Int32Array(s.n);
  s.distance(s.borders(layout.id), other);
  const out = [0, 1, 2, 3, 4, 5].map(() => new Float32Array(s.n));
  const near = layout.edge;
  const inside = (v, o, size) => {
    // Mirror at the border of the crop, so a patch never leaves it.
    let t = (((v - o) % (2 * size)) + 2 * size) % (2 * size);
    if (t > size) t = 2 * size - t;
    return o + Math.min(t, size - 1.01);
  };
  const add = (k, x, y, weight, i) => {
    if (!seen[k]) {
      seen[k] = 1;
      px[k] = x;
      py[k] = y;
    }
    let dx = x - px[k],
      dy = y - py[k];
    if (dx > w / 2) dx -= w;
    else if (dx < -w / 2) dx += w;
    if (dy > h / 2) dy -= h;
    else if (dy < -h / 2) dy += h;
    dx /= mm * scale;
    dy /= mm * scale;
    const [ox, oy, c, sn, flip] = place[k];
    let u = ox + flip * (dx * c - dy * sn),
      v = oy + dx * sn + dy * c;
    if (crop) {
      u = inside(u, cx, cw);
      v = inside(v, cy, ch);
    }
    for (let q = 0; q < 3; q++) out[q][i] += weight * read(flat[q], n, u, v);
    out[4][i] += weight * read(source.height, n, u, v);
    if (raw) out[5][i] += weight * read(raw, n, u, v);
  };
  for (let y = 0, i = 0; y < h; y++)
    for (let x = 0; x < w; x++, i++) {
      const k = layout.id[i];
      const e = near ? near[i] / seam : 1;
      if (e >= 1) {
        add(k, x, y, 1, i);
        continue;
      }
      // Neighbour across the closest border.
      const b = other[i],
        bx = b % w,
        by = (b / w) | 0;
      let m = layout.id[b];
      if (m === k) m = layout.id[by * w + ((bx + 1) % w)];
      if (m === k) m = layout.id[((by + 1) % h) * w + bx];
      const t = 0.5 + 0.5 * step(0, 1, e);
      add(k, x, y, t, i);
      add(m, x, y, 1 - t, i);
    }
  for (let i = 0; i < s.n; i++) {
    out[3][i] = out[0][i] * 0.2126 + out[1][i] * 0.7152 + out[2][i] * 0.0722;
    out[4][i] *= scale;
  }
  return {
    r: out[0],
    g: out[1],
    b: out[2],
    l: out[3],
    height: out[4],
    raw: out[5],
  };
}
