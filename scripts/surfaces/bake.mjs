// From a recipe's layers (linear albedo, height in mm, roughness, mask) to the
// three WebP maps the game loads.
import fs from "node:fs";
import path from "node:path";
import sharp from "sharp";
import { clamp } from "./sheet.mjs";

export const toSRGB = (v) =>
  v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055;

// Surface normals, OpenGL convention: red to the right, green up.
export function normals(s, height, gain = 1) {
  const { w, h } = s,
    k = (s.mm * gain) / 8;
  const nx = new Float32Array(s.n),
    ny = new Float32Array(s.n),
    nz = new Float32Array(s.n);
  // Past the border: the other side of a tile, or more of the same on a decal.
  const before = (v, size) => (v ? v - 1 : s.open ? 0 : size - 1),
    after = (v, size) => (v + 1 < size ? v + 1 : s.open ? v : 0);
  for (let y = 0, i = 0; y < h; y++) {
    const u = before(y, h) * w,
      m = y * w,
      d = after(y, h) * w;
    for (let x = 0; x < w; x++, i++) {
      const l = before(x, w),
        r = after(x, w);
      const a = height[u + l],
        b = height[u + x],
        c = height[u + r],
        e = height[m + l],
        f = height[m + r],
        g = height[d + l],
        p = height[d + x],
        q = height[d + r];
      const dx = (c + 2 * f + q - a - 2 * e - g) * k,
        dy = (g + 2 * p + q - a - 2 * b - c) * k;
      const z = 1 / Math.sqrt(dx * dx + dy * dy + 1);
      nx[i] = -dx * z;
      ny[i] = dy * z;
      nz[i] = z;
    }
  }
  return [nx, ny, nz];
}

// Share of the sky each point sees: the horizon is searched in ten directions
// up to `reach` millimetres.
export function occlusion(s, height, reach = 40, strength = 1) {
  const { w, h, mm } = s;
  const out = new Float32Array(s.n).fill(1);
  const steps = [];
  for (let d = 1.4; d < reach * mm; d *= 1.55) steps.push(d);
  const directions = 10;
  for (let a = 0; a < directions; a++) {
    const angle = ((a + 0.35) / directions) * Math.PI * 2;
    const taps = steps.map((d) => {
      const x = Math.round(Math.cos(angle) * d),
        y = Math.round(Math.sin(angle) * d);
      return [x, y, mm / Math.hypot(x, y)];
    });
    const high = new Float32Array(w);
    for (let y = 0; y < h; y++) {
      high.fill(0);
      const row = y * w;
      for (const [dx, dy, k] of taps) {
        if (s.open && (y + dy < 0 || y + dy >= h)) continue;
        const o = ((((y + dy) % h) + h) % h) * w;
        const shift = ((dx % w) + w) % w;
        const from = s.open ? Math.max(0, -dx) : 0,
          to = s.open ? Math.min(w, w - dx) : w;
        for (let x = from; x < to; x++) {
          let q = x + shift;
          if (q >= w) q -= w;
          const t = (height[o + q] - height[row + x]) * k;
          if (t > high[x]) high[x] = t;
        }
      }
      for (let x = 0; x < w; x++) {
        const t = high[x];
        out[row + x] -= ((t * t) / (1 + t * t) / directions) * strength;
      }
    }
  }
  for (let i = 0; i < out.length; i++) out[i] = clamp(out[i], 0.02, 1);
  return out;
}

export function shrink(f, w, h, factor) {
  if (factor === 1) return f;
  const W = w / factor,
    H = h / factor,
    out = new Float32Array(W * H),
    k = 1 / (factor * factor);
  for (let y = 0; y < h; y++) {
    const o = ((y / factor) | 0) * W;
    for (let x = 0, i = y * w; x < w; x++, i++)
      out[o + ((x / factor) | 0)] += f[i] * k;
  }
  return out;
}

const webp = (data, w, h, channels, quality, file) =>
  sharp(data, { raw: { width: w, height: h, channels } })
    .webp({ quality, alphaQuality: 90, effort: 5, smartSubsample: true })
    .toFile(file);

// Nothing dry or wet reflects less than this: under it the lamp finds a hole.
// Measured on the brightest channel, so that a dark red keeps its depth. A set
// with real holes in it asks for a lower `floor`.
const FLOOR = 0.034;
const lift = (top, floor) =>
  (top ** 4 + floor ** 4) ** 0.25 / Math.max(top, 1e-3);

export async function save(s, name, layers, { out, sizes, gain = 1 }) {
  const { color, height, rough, blue, reach, strength, floor = FLOOR } = layers;
  // Heights that do not stand on the sheet bring their own normals.
  const [nx, ny, nz] = layers.normal ?? normals(s, height, layers.gain ?? gain);
  const ao = layers.ao ?? occlusion(s, height, reach, strength);
  fs.mkdirSync(path.dirname(path.join(out, name)), { recursive: true });
  const report = [];
  for (const size of sizes) {
    const factor = s.w / size;
    const W = size,
      H = s.h / factor;
    const [r, g, b, x, y, z, a, q, m] = [
      ...color,
      nx,
      ny,
      nz,
      ao,
      rough,
      blue ?? s.field(0),
    ].map((f) => shrink(f, s.w, s.h, factor));
    const rgb = Buffer.alloc(W * H * 3),
      normal = Buffer.alloc(W * H * 3),
      arm = Buffer.alloc(W * H * 3);
    for (let i = 0; i < W * H; i++) {
      const o = i * 3,
        up = lift(Math.max(r[i], g[i], b[i]), floor);
      rgb[o] = clamp(toSRGB(Math.max(0, r[i] * up))) * 255 + 0.5;
      rgb[o + 1] = clamp(toSRGB(Math.max(0, g[i] * up))) * 255 + 0.5;
      rgb[o + 2] = clamp(toSRGB(Math.max(0, b[i] * up))) * 255 + 0.5;
      const l = Math.sqrt(x[i] * x[i] + y[i] * y[i] + z[i] * z[i]) || 1;
      normal[o] = (x[i] / l) * 127.5 + 128;
      normal[o + 1] = (y[i] / l) * 127.5 + 128;
      normal[o + 2] = (z[i] / l) * 127.5 + 128;
      // Relief lost by shrinking still scatters light: keep it as roughness.
      const alpha = clamp(q[i], 0.03, 1) ** 2,
        spread = Math.min(0.16, 1.4 * (1 - l));
      arm[o] = clamp(a[i]) * 255 + 0.5;
      arm[o + 1] =
        clamp(Math.sqrt(Math.sqrt(alpha * alpha + spread))) * 255 + 0.5;
      arm[o + 2] = clamp(m[i]) * 255 + 0.5;
    }
    const files = [
      ["color", rgb, 82],
      ["normal", normal, 88],
      ["arm", arm, 84],
    ];
    for (const [channel, data, quality] of files) {
      const file = path.join(out, `${name}-${channel}-${size}.webp`);
      const info = await webp(data, W, H, 3, quality, file);
      report.push(`${channel}-${size} ${Math.round(info.size / 1024)}K`);
    }
  }
  return report.join("  ");
}

/** Heights for a mesh: 512 px, black at the deepest, white `deep` mm above. */
export async function saveRelief(s, height, { file, deep }) {
  const size = 512,
    small = shrink(height, s.w, s.h, s.w / size),
    low = small.reduce((a, b) => Math.min(a, b), Infinity);
  const data = Buffer.from(
    small.map((v) => clamp((v - low) / deep) * 255 + 0.5),
  );
  await sharp(data, {
    raw: { width: size, height: s.h / (s.w / size), channels: 1 },
  })
    .png()
    .toFile(file);
}
