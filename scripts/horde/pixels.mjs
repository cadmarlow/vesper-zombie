// Image tools of the horde builder: linear-light sampling, height from
// normals, blurs, island padding and encoders.
import sharp from "sharp";
import { readTga } from "./tga.mjs";
import { clamp01 } from "./noise.mjs";

export const LINEAR = Float32Array.from({ length: 256 }, (_, i) => {
  const c = i / 255;
  return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
});
export const toSrgb = (c) => {
  c = clamp01(c);
  return c <= 0.0031308 ? c * 12.92 : 1.055 * c ** (1 / 2.4) - 0.055;
};
export const luma = (r, g, b) => r * 0.2126 + g * 0.7152 + b * 0.0722;

/** Colour written in sRGB (0..255) for people, used in linear light. */
export const srgb = (r, g, b) => [LINEAR[r], LINEAR[g], LINEAR[b]];

const input = (data, width, height, channels = 4) =>
  sharp(Buffer.from(data.buffer, data.byteOffset, data.length), {
    raw: { width, height, channels },
  });

/** RGBA bytes of a source map at a given size (sources are 2048 square). */
export async function loadImage(file, size) {
  if (!file) return null;
  const { width, height, data } = file.endsWith(".tga")
    ? readTga(file)
    : await sharp(file)
        .ensureAlpha()
        .raw()
        .toBuffer({ resolveWithObject: true })
        .then(({ data, info }) => ({ ...info, data }));
  if (width === size && height === size)
    return {
      size,
      data: new Uint8Array(data.buffer, data.byteOffset, data.length),
    };
  const { buffer, byteOffset, length } = await input(data, width, height)
    .resize(size, size, { kernel: "lanczos3" })
    .raw()
    .toBuffer();
  return { size, data: new Uint8Array(buffer, byteOffset, length) };
}

/**
 * Mean of an image over a parallelogram of texels, wrapping around: writes
 * four values, colours in linear light when `linear`.
 */
export function sampleArea({ data, size }, u, v, ux, vx, uy, vy, linear, out) {
  const reach = Math.max(Math.hypot(ux, vx), Math.hypot(uy, vy)) * size;
  const n = Math.min(4, Math.max(1, Math.ceil(reach)));
  out[0] = out[1] = out[2] = out[3] = 0;
  const mask = size - 1;
  for (let j = 0; j < n; j++)
    for (let i = 0; i < n; i++) {
      const a = (i + 0.5) / n - 0.5,
        b = (j + 0.5) / n - 0.5;
      const x = (u + ux * a + uy * b) * size - 0.5,
        y = (v + vx * a + vy * b) * size - 0.5;
      const x0 = Math.floor(x),
        y0 = Math.floor(y),
        fx = x - x0,
        fy = y - y0;
      for (let c = 0; c < 4; c++) {
        const at = (px, py) => data[((py & mask) * size + (px & mask)) * 4 + c];
        const p = at(x0, y0),
          q = at(x0 + 1, y0),
          r = at(x0, y0 + 1),
          s = at(x0 + 1, y0 + 1);
        out[c] +=
          linear && c < 3
            ? (LINEAR[p] * (1 - fx) + LINEAR[q] * fx) * (1 - fy) +
              (LINEAR[r] * (1 - fx) + LINEAR[s] * fx) * fy
            : (p * (1 - fx) + q * fx) * (1 - fy) + (r * (1 - fx) + s * fx) * fy;
      }
    }
  const k = 1 / (n * n);
  for (let c = 0; c < 4; c++) out[c] *= k;
  return out;
}

/** Bilinear lookup in a square float plane, wrapping around. */
export function samplePlane(plane, size, u, v) {
  const mask = size - 1;
  const x = u * size - 0.5,
    y = v * size - 0.5;
  const x0 = Math.floor(x),
    y0 = Math.floor(y),
    fx = x - x0,
    fy = y - y0;
  const a = plane[(y0 & mask) * size + (x0 & mask)],
    b = plane[(y0 & mask) * size + ((x0 + 1) & mask)],
    c = plane[((y0 + 1) & mask) * size + (x0 & mask)],
    d = plane[((y0 + 1) & mask) * size + ((x0 + 1) & mask)];
  return (a * (1 - fx) + b * fx) * (1 - fy) + (c * (1 - fx) + d * fx) * fy;
}

/** In-place complex FFT of `n` values with a stride. */
function fft(re, im, start, stride, n, inverse) {
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) {
      const a = start + i * stride,
        b = start + j * stride;
      let t = re[a];
      re[a] = re[b];
      re[b] = t;
      t = im[a];
      im[a] = im[b];
      im[b] = t;
    }
  }
  for (let length = 2; length <= n; length <<= 1) {
    const angle = ((inverse ? 2 : -2) * Math.PI) / length;
    const wr = Math.cos(angle),
      wi = Math.sin(angle),
      half = length >> 1;
    for (let i = 0; i < n; i += length) {
      let cr = 1,
        ci = 0;
      for (let k = 0; k < half; k++) {
        const a = start + (i + k) * stride,
          b = a + half * stride;
        const xr = re[b] * cr - im[b] * ci,
          xi = re[b] * ci + im[b] * cr;
        re[b] = re[a] - xr;
        im[b] = im[a] - xi;
        re[a] += xr;
        im[a] += xi;
        const t = cr * wr - ci * wi;
        ci = cr * wi + ci * wr;
        cr = t;
      }
    }
  }
}

function fft2(re, im, n, inverse) {
  // Columns are copied out: a stride of a full row defeats the cache.
  for (let y = 0; y < n; y++) fft(re, im, y * n, 1, n, inverse);
  const cr = new Float64Array(n),
    ci = new Float64Array(n);
  for (let x = 0; x < n; x++) {
    for (let y = 0; y < n; y++) {
      cr[y] = re[y * n + x];
      ci[y] = im[y * n + x];
    }
    fft(cr, ci, 0, 1, n, inverse);
    for (let y = 0; y < n; y++) {
      re[y * n + x] = cr[y];
      im[y * n + x] = ci[y];
    }
  }
}

/**
 * Integrate a +Y-up normal map into a height field, in texels (Frankot and
 * Chellappa): knowing which side of a wrinkle is deep lets dirt settle there.
 */
export function heightFromNormals({ data, size }) {
  const n = size * size;
  const re = new Float32Array(n),
    im = new Float32Array(n);
  // Pack both real gradients in one complex transform.
  for (let i = 0; i < n; i++) {
    const x = data[i * 4] / 127.5 - 1,
      y = data[i * 4 + 1] / 127.5 - 1,
      z = Math.max(0.25, data[i * 4 + 2] / 127.5 - 1);
    re[i] = -x / z;
    im[i] = y / z;
  }
  fft2(re, im, size, false);
  const outR = new Float32Array(n),
    outI = new Float32Array(n);
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      const i = y * size + x,
        j = ((size - y) % size) * size + ((size - x) % size);
      const gxr = (re[i] + re[j]) / 2,
        gxi = (im[i] - im[j]) / 2;
      const gyr = (im[i] + im[j]) / 2,
        gyi = (re[j] - re[i]) / 2;
      const wx = (2 * Math.PI * (x < size / 2 ? x : x - size)) / size,
        wy = (2 * Math.PI * (y < size / 2 ? y : y - size)) / size;
      // Below a few cycles the map only holds painter's bias: drop it.
      const d = wx * wx + wy * wy + 2e-4;
      outR[i] = (wx * gxi + wy * gyi) / d;
      outI[i] = -(wx * gxr + wy * gyr) / d;
    }
  fft2(outR, outI, size, true);
  for (let i = 0; i < n; i++) outR[i] /= n;
  return outR;
}

/** Three box passes: close to a Gaussian of the given radius, wrapping. */
export function blur(plane, width, height, radius, passes = 3) {
  let src = Float32Array.from(plane),
    dst = new Float32Array(plane.length);
  const r = Math.max(1, Math.round(radius)),
    k = 1 / (2 * r + 1);
  for (let pass = 0; pass < passes; pass++) {
    for (let y = 0; y < height; y++) {
      const row = y * width;
      let sum = 0;
      for (let x = -r; x <= r; x++) sum += src[row + ((x + width) % width)];
      for (let x = 0; x < width; x++) {
        dst[row + x] = sum * k;
        sum +=
          src[row + ((x + r + 1) % width)] -
          src[row + ((x - r + width) % width)];
      }
    }
    [src, dst] = [dst, src];
    const sums = new Float32Array(width);
    for (let y = -r; y <= r; y++) {
      const row = ((y + height) % height) * width;
      for (let x = 0; x < width; x++) sums[x] += src[row + x];
    }
    for (let y = 0; y < height; y++) {
      const row = y * width,
        next = ((y + r + 1) % height) * width,
        last = ((y - r + height) % height) * width;
      for (let x = 0; x < width; x++) {
        dst[row + x] = sums[x] * k;
        sums[x] += src[next + x] - src[last + x];
      }
    }
    [src, dst] = [dst, src];
  }
  return src;
}

/**
 * Fill the space between the islands with colours pulled from their borders,
 * so that neither mip levels nor JPEG blocks bleed a background into them.
 */
export function padIslands(planes, covered, width, height) {
  const levels = [];
  let w = width,
    h = height,
    data = planes,
    weight = Float32Array.from(covered, (c) => (c ? 1 : 0));
  while (w > 1 && h > 1) {
    levels.push({ w, h, data, weight });
    const W = w >> 1,
      H = h >> 1;
    const nextWeight = new Float32Array(W * H);
    const next = data.map(() => new Float32Array(W * H));
    for (let y = 0; y < H; y++)
      for (let x = 0; x < W; x++) {
        const o = y * W + x;
        let total = 0;
        for (let k = 0; k < 4; k++) {
          const i = (y * 2 + (k >> 1)) * w + x * 2 + (k & 1);
          total += weight[i];
          for (let c = 0; c < data.length; c++)
            next[c][o] += data[c][i] * weight[i];
        }
        if (total > 0) {
          for (let c = 0; c < data.length; c++) next[c][o] /= total;
          nextWeight[o] = Math.min(1, total);
        }
      }
    [w, h, data, weight] = [W, H, next, nextWeight];
  }
  for (let l = levels.length - 2; l >= 0; l--) {
    const fine = levels[l],
      coarse = levels[l + 1];
    for (let y = 0; y < fine.h; y++)
      for (let x = 0; x < fine.w; x++) {
        const i = y * fine.w + x;
        if (fine.weight[i] >= 1) continue;
        const j =
          Math.min(coarse.h - 1, y >> 1) * coarse.w +
          Math.min(coarse.w - 1, x >> 1);
        for (let c = 0; c < fine.data.length; c++)
          fine.data[c][i] =
            fine.data[c][i] * fine.weight[i] +
            coarse.data[c][j] * (1 - fine.weight[i]);
      }
  }
}

export async function resize(data, w, h, W, H) {
  if (w === W && h === H) return data;
  const { buffer, byteOffset, length } = await input(data, w, h)
    .resize(W, H, { kernel: "lanczos3" })
    .raw()
    .toBuffer();
  return new Uint8Array(buffer, byteOffset, length);
}

export const encode = {
  jpeg: (data, w, h, quality, chromaSubsampling = "4:2:0") =>
    input(data, w, h)
      .removeAlpha()
      .jpeg({ quality, mozjpeg: true, chromaSubsampling })
      .toBuffer(),
  webp: (data, w, h, quality, alphaQuality = 90) =>
    input(data, w, h)
      .webp({ quality, alphaQuality, effort: 5, exact: true })
      .toBuffer(),
};
