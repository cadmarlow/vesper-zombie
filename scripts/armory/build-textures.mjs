// Tileable detail maps shared by every weapon (public/textures/armory/):
//   grunge   R smudges and fingerprints, G scratches, B fine grain, A mottling
//   micro    normal map: machining grain and fine scratches (metal)
//   stipple  normal map: polymer grip stipple
//   checker  normal map: 20 lpi checkering (grip panels, front straps)
//   weave    RG normal, B height: ripstop twill of the sleeves and gloves
//   hide     RG normal, B height: leather grain, doubles as skin texture
//   gore     RGB thickness of dried blood, A specks of dust and mud
// Every map wraps on both axes. Desktop loads 512 px, phones 256 px.
//
//   node scripts/armory/build-textures.mjs [name ...]
import fs from "node:fs";
import path from "node:path";
import sharp from "sharp";

const ROOT = path.resolve(
  path.dirname(new URL(import.meta.url).pathname),
  "../..",
);
const OUT = path.join(ROOT, "public/textures/armory");
fs.mkdirSync(OUT, { recursive: true });
const N = 1024; // authored size, downsampled for delivery
const asked = process.argv.slice(2);
const wanted = (name) => !asked.length || asked.includes(name);

function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const smooth = (t) => t * t * t * (t * (t * 6 - 15) + 10);
function periodicNoise(seed, period) {
  const r = mulberry32(seed);
  const g = Float32Array.from({ length: period * period }, () => r() * 2 - 1);
  const at = (i, j) =>
    g[
      (((j % period) + period) % period) * period +
        (((i % period) + period) % period)
    ];
  return (u, v) => {
    // u, v in [0, 1): one period across the texture.
    const x = u * period,
      y = v * period,
      xi = Math.floor(x),
      yi = Math.floor(y),
      sx = smooth(x - xi),
      sy = smooth(y - yi);
    const a = at(xi, yi) + (at(xi + 1, yi) - at(xi, yi)) * sx;
    const b = at(xi, yi + 1) + (at(xi + 1, yi + 1) - at(xi, yi + 1)) * sx;
    return a + (b - a) * sy;
  };
}
function fbm(seed, base, octaves = 5, gain = 0.5) {
  const layers = Array.from({ length: octaves }, (_, i) =>
    periodicNoise(seed + i * 101, base << i),
  );
  return (u, v) => {
    let sum = 0,
      amp = 1,
      norm = 0;
    for (const n of layers) {
      sum += n(u, v) * amp;
      norm += amp;
      amp *= gain;
    }
    return sum / norm;
  };
}
const wrap = (i) => ((i % N) + N) % N;
const field = () => new Float32Array(N * N);

/** Anti-aliased wrapped line accumulated into a float field. */
function line(f, x0, y0, x1, y1, width, value) {
  const len = Math.hypot(x1 - x0, y1 - y0);
  const steps = Math.max(1, Math.ceil(len * 2));
  const r = Math.ceil(width + 1);
  for (let s = 0; s <= steps; s++) {
    const t = s / steps;
    const cx = x0 + (x1 - x0) * t,
      cy = y0 + (y1 - y0) * t;
    // Taper both ends.
    const taper = Math.sin(Math.PI * t) ** 0.35;
    for (let dy = -r; dy <= r; dy++)
      for (let dx = -r; dx <= r; dx++) {
        const px = Math.round(cx) + dx,
          py = Math.round(cy) + dy;
        const d = Math.hypot(px - cx, py - cy);
        const w = Math.max(0, 1 - d / (width * taper + 0.35));
        if (w <= 0) continue;
        const i = wrap(py) * N + wrap(px);
        f[i] = Math.max(f[i], value * w);
      }
  }
}

function toNormal(height, strength) {
  const out = Buffer.alloc(N * N * 3);
  for (let y = 0; y < N; y++)
    for (let x = 0; x < N; x++) {
      const h = (dx, dy) => height[wrap(y + dy) * N + wrap(x + dx)];
      const gx =
        (h(1, -1) +
          2 * h(1, 0) +
          h(1, 1) -
          h(-1, -1) -
          2 * h(-1, 0) -
          h(-1, 1)) *
        strength;
      const gy =
        (h(-1, 1) +
          2 * h(0, 1) +
          h(1, 1) -
          h(-1, -1) -
          2 * h(0, -1) -
          h(1, -1)) *
        strength;
      // OpenGL convention (green up), as three.js expects.
      let nx = -gx,
        ny = gy,
        nz = 1;
      const l = Math.hypot(nx, ny, nz);
      nx /= l;
      ny /= l;
      nz /= l;
      const i = (y * N + x) * 3;
      out[i] = Math.round((nx * 0.5 + 0.5) * 255);
      out[i + 1] = Math.round((ny * 0.5 + 0.5) * 255);
      out[i + 2] = Math.round((nz * 0.5 + 0.5) * 255);
    }
  return out;
}

async function save(
  name,
  data,
  channels,
  { lossless = false, quality = 90 } = {},
) {
  for (const size of [512, 256]) {
    await sharp(data, { raw: { width: N, height: N, channels } })
      .resize(size, size, { kernel: "lanczos3" })
      .webp(
        lossless
          ? { lossless: true, exact: true }
          : { quality, alphaQuality: 100, exact: true, smartSubsample: true },
      )
      .toFile(path.join(OUT, `${name}-${size}.webp`));
  }
  console.log(name);
}

// ---------------------------------------------------------------- grunge
if (wanted("grunge")) {
  const rand = mulberry32(71);
  const smudge = fbm(3, 3, 5, 0.55),
    grain = fbm(9, 64, 3, 0.5),
    mottle = fbm(17, 6, 4, 0.5);
  const prints = field();
  // Fingerprint whorls: concentric elliptical ridges fading out.
  for (let k = 0; k < 7; k++) {
    const cx = rand() * N,
      cy = rand() * N,
      rx = 50 + rand() * 40,
      ry = rx * (1.25 + rand() * 0.3),
      rot = rand() * Math.PI,
      spacing = 3.4 + rand() * 0.8,
      amp = 0.35 + rand() * 0.4;
    const c = Math.cos(rot),
      s = Math.sin(rot);
    const warp = periodicNoise(300 + k, 8);
    for (let dy = -ry - 4; dy <= ry + 4; dy++)
      for (let dx = -ry - 4; dx <= ry + 4; dx++) {
        const u = (dx * c + dy * s) / rx,
          v = (-dx * s + dy * c) / ry;
        const r = Math.hypot(u, v);
        if (r > 1) continue;
        const px = wrap(Math.round(cx + dx)),
          py = wrap(Math.round(cy + dy));
        const ridges =
          0.5 +
          0.5 *
            Math.cos(
              ((r * rx) / spacing + warp(px / N, py / N) * 1.5) * Math.PI * 2,
            );
        const fade = (1 - smooth(Math.min(1, r))) * amp;
        const i = py * N + px;
        prints[i] = Math.max(prints[i], ridges * fade);
      }
  }
  const scratches = field();
  for (let k = 0; k < 420; k++) {
    const x = rand() * N,
      y = rand() * N,
      brushed = rand() < 0.55;
    const a = brushed ? (rand() - 0.5) * 0.25 : rand() * Math.PI;
    const len = brushed ? 30 + rand() * 180 : 8 + rand() * 60;
    line(
      scratches,
      x,
      y,
      x + Math.cos(a) * len,
      y + Math.sin(a) * len,
      0.35 + rand() * 0.6,
      0.25 + rand() * 0.75,
    );
  }
  const data = Buffer.alloc(N * N * 4);
  for (let y = 0; y < N; y++)
    for (let x = 0; x < N; x++) {
      const u = x / N,
        v = y / N,
        i = y * N + x;
      const s = Math.min(1, Math.max(0, 0.5 + smudge(u, v) * 1.6));
      data[i * 4] = Math.round(Math.min(1, s * 0.75 + prints[i] * 0.6) * 255);
      data[i * 4 + 1] = Math.round(scratches[i] * 255);
      data[i * 4 + 2] = Math.round(
        Math.min(1, Math.max(0, 0.5 + grain(u, v) * 1.4)) * 255,
      );
      data[i * 4 + 3] = Math.round(
        Math.min(1, Math.max(0, 0.5 + mottle(u, v) * 1.5)) * 255,
      );
    }
  await save("grunge", data, 4, { quality: 92 });
}

// ------------------------------------------------------------ micro (metal)
if (wanted("micro")) {
  const rand = mulberry32(5);
  const fine = fbm(41, 128, 3, 0.5),
    tool = periodicNoise(43, 512);
  const h = field();
  for (let y = 0; y < N; y++)
    for (let x = 0; x < N; x++) {
      const u = x / N,
        v = y / N;
      // Faint machining lines along u plus a bead-blasted grain.
      h[y * N + x] = fine(u, v) * 0.55 + tool(u * 0.02, v) * 0.25;
    }
  const cuts = field();
  for (let k = 0; k < 260; k++) {
    const x = rand() * N,
      y = rand() * N,
      a = rand() * Math.PI,
      len = 10 + rand() * 90;
    line(
      cuts,
      x,
      y,
      x + Math.cos(a) * len,
      y + Math.sin(a) * len,
      0.4 + rand() * 0.5,
      0.5 + rand() * 0.5,
    );
  }
  for (let i = 0; i < N * N; i++) h[i] -= cuts[i] * 1.4;
  await save("micro", toNormal(h, 0.9), 3, { quality: 94 });
}

// -------------------------------------------------------- stipple (polymer)
if (wanted("stipple")) {
  const rand = mulberry32(12);
  const h = field();
  const cell = 7; // px between bumps on average
  for (let k = 0; k < ((N * N) / (cell * cell)) * 1.6; k++) {
    const cx = rand() * N,
      cy = rand() * N,
      r = 2.2 + rand() * 2.6,
      amp = 0.6 + rand() * 0.4;
    for (let dy = -Math.ceil(r); dy <= Math.ceil(r); dy++)
      for (let dx = -Math.ceil(r); dx <= Math.ceil(r); dx++) {
        const d = Math.hypot(dx + (cx % 1), dy + (cy % 1)) / r;
        if (d >= 1) continue;
        const i = wrap(Math.floor(cy) + dy) * N + wrap(Math.floor(cx) + dx);
        h[i] = Math.max(h[i], amp * (1 - d * d));
      }
  }
  const fine = fbm(21, 128, 2, 0.5);
  for (let y = 0; y < N; y++)
    for (let x = 0; x < N; x++) h[y * N + x] += fine(x / N, y / N) * 0.15;
  await save("stipple", toNormal(h, 1.1), 3, { quality: 94 });
}

// ------------------------------------------------------ checker (G10/steel)
if (wanted("checker")) {
  const h = field();
  const lines = 24; // diamonds across the tile
  const fine = fbm(33, 64, 2, 0.5);
  for (let y = 0; y < N; y++)
    for (let x = 0; x < N; x++) {
      const u = (x / N) * lines,
        v = (y / N) * lines;
      const a = Math.abs(((u + v) % 1) - 0.5) * 2,
        b = Math.abs(((u - v + lines) % 1) - 0.5) * 2;
      // Pyramids: the lower of the two ridges, flattened at the top.
      h[y * N + x] =
        Math.min(1, Math.min(1 - a, 1 - b) * 1.25) + fine(x / N, y / N) * 0.05;
    }
  await save("checker", toNormal(h, 2.2), 3, { quality: 94 });
}

/** Normal in RG and height in B: the shader rebuilds z and shades hollows. */
function relief(height, strength) {
  const out = toNormal(height, strength);
  for (let i = 0; i < N * N; i++)
    out[i * 3 + 2] = Math.round(Math.min(1, Math.max(0, height[i])) * 255);
  return out;
}

// ------------------------------------------------------- weave (field cloth)
if (wanted("weave")) {
  // 24 threads across the tile, a doubled thread every eighth: ripstop.
  const threads = 24;
  const slub = fbm(61, 12, 3, 0.5),
    fuzz = fbm(63, 128, 3, 0.55),
    drift = fbm(65, 5, 3, 0.5);
  const h = field();
  const round = (t) => Math.sqrt(Math.max(0, 1 - (2 * t - 1) ** 2));
  for (let y = 0; y < N; y++)
    for (let x = 0; x < N; x++) {
      const u = x / N,
        v = y / N;
      const a = u * threads + drift(u, v) * 0.22,
        b = v * threads + drift(v, u) * 0.22;
      const i = ((Math.floor(a) % threads) + threads) % threads,
        j = ((Math.floor(b) % threads) + threads) % threads;
      const fa = a - Math.floor(a),
        fb = b - Math.floor(b);
      const thickA = i % 8 < 2 ? 1.28 : 1,
        thickB = j % 8 < 2 ? 1.28 : 1;
      // Two over, one under, stepping by one: the diagonal of a twill.
      const over = (i + j) % 3 !== 0;
      const warp = round(fa) * thickA * (over ? 0.72 + 0.28 * round(fb) : 0.42),
        weft = round(fb) * thickB * (over ? 0.42 : 0.72 + 0.28 * round(fa));
      // Plies of the yarn.
      const ply =
        0.06 * Math.sin((over ? fb * 9 + fa * 5 : fa * 9 + fb * 5) * Math.PI);
      h[y * N + x] =
        Math.max(warp, weft) * (0.72 + slub(u, v) * 0.16) +
        ply +
        fuzz(u, v) * 0.1;
    }
  await save("weave", relief(h, 1.5), 3, { quality: 92 });
}

// ------------------------------------------------------------ hide (leather)
if (wanted("hide")) {
  const cells = 44;
  const rand = mulberry32(77);
  const seeds = Float32Array.from({ length: cells * cells * 2 }, () => rand());
  const lift = Float32Array.from({ length: cells * cells }, () => rand());
  const warp = fbm(81, 9, 4, 0.55),
    broad = fbm(83, 6, 4, 0.55),
    fine = fbm(85, 128, 3, 0.5);
  const h = field();
  const at = (i) => ((i % cells) + cells) % cells;
  for (let y = 0; y < N; y++)
    for (let x = 0; x < N; x++) {
      const u = x / N,
        v = y / N;
      const p = (u + warp(u, v) * 0.012) * cells,
        q = (v + warp(v, u) * 0.012) * cells;
      const ci = Math.floor(p),
        cj = Math.floor(q);
      let first = 9,
        second = 9,
        id = 0;
      for (let dj = -1; dj <= 1; dj++)
        for (let di = -1; di <= 1; di++) {
          const k = at(cj + dj) * cells + at(ci + di);
          const d = Math.hypot(
            ci + di + 0.1 + seeds[k * 2] * 0.8 - p,
            cj + dj + 0.1 + seeds[k * 2 + 1] * 0.8 - q,
          );
          if (d < first) {
            second = first;
            first = d;
            id = k;
          } else if (d < second) second = d;
        }
      const pebble = smooth(Math.min(1, (second - first) * 2.4));
      const depth = 0.55 + broad(u, v) * 0.9;
      h[y * N + x] =
        0.34 +
        pebble * (0.42 + lift[id] * 0.2) * Math.min(1, Math.max(0.12, depth)) +
        fine(u, v) * 0.09;
    }
  await save("hide", relief(h, 1.6), 3, { quality: 92 });
}

// ------------------------------------------------------- gore (dried blood)
if (wanted("gore")) {
  // Grey: thickness of dried blood, splashed and wiped. The shader turns thin
  // films red and thick ones black. Alpha: dust and mud specks.
  const rand = mulberry32(91);
  const edge = fbm(93, 14, 4, 0.55),
    side = fbm(94, 14, 4, 0.55),
    dry = fbm(95, 48, 4, 0.6),
    broad = fbm(97, 4, 4, 0.55);
  const sample = (f, x, y) => {
    const x0 = Math.floor(x),
      y0 = Math.floor(y),
      fx = x - x0,
      fy = y - y0;
    const a = f[wrap(y0) * N + wrap(x0)],
      b = f[wrap(y0) * N + wrap(x0 + 1)],
      c = f[wrap(y0 + 1) * N + wrap(x0)],
      d = f[wrap(y0 + 1) * N + wrap(x0 + 1)];
    return (a + (b - a) * fx) * (1 - fy) + (c + (d - c) * fx) * fy;
  };
  // Drops add up in one field, so that neighbours run into each other.
  const pool = field();
  const drop = (cx, cy, r, angle = 0, stretch = 1) => {
    const c = Math.cos(angle),
      s = Math.sin(angle),
      reach = Math.ceil(r * stretch + 1);
    for (let dy = -reach; dy <= reach; dy++)
      for (let dx = -reach; dx <= reach; dx++) {
        const x = Math.round(cx) + dx,
          y = Math.round(cy) + dy;
        const u = ((x - cx) * c + (y - cy) * s) / stretch,
          v = -(x - cx) * s + (y - cy) * c;
        const d = (u * u + v * v) / (r * r);
        if (d < 1) pool[wrap(y) * N + wrap(x)] += (1 - d) ** 2;
      }
  };
  for (let k = 0; k < 13; k++) {
    const x = rand() * N,
      y = rand() * N,
      size = 9 + rand() ** 2 * 34,
      way = rand() * Math.PI * 2;
    for (let j = 0; j < 12; j++) {
      const a = rand() * Math.PI * 2,
        d = rand() * size;
      drop(
        x + Math.cos(a) * d,
        y + Math.sin(a) * d,
        size * (0.3 + rand() * 0.5),
      );
    }
    // Satellites, thrown to one side and stretched along their flight.
    for (let j = 0; j < 90; j++) {
      const a = way + (rand() + rand() + rand() - 1.5) * 1.7,
        far = rand() ** 1.8,
        d = size * (1 + far * 7);
      drop(
        x + Math.cos(a) * d,
        y + Math.sin(a) * d,
        1.3 + (rand() ** 3 * size * (1 - far)) / 4,
        a,
        1 + rand() * far * 1.6,
      );
    }
  }
  for (let k = 0; k < 900; k++)
    drop(rand() * N, rand() * N, 1.2 + rand() ** 6 * 7);
  // Wipes follow the arc of an arm; bristle lines break up where it ran dry.
  const wiped = field();
  for (let k = 0; k < 15; k++) {
    const bend = 160 + rand() * 520,
      from = rand() * Math.PI * 2,
      long = 110 + rand() * 260,
      wide = 16 + rand() * 46,
      amount = 0.35 + rand() * 0.65,
      lines = periodicNoise(700 + k, 64),
      slow = periodicNoise(760 + k, 9);
    const ox = rand() * N - Math.cos(from) * bend,
      oy = rand() * N - Math.sin(from) * bend;
    const steps = Math.ceil(long * 1.6);
    for (let i = 0; i <= steps; i++) {
      const t = i / steps,
        a = from + (t * long) / bend;
      // The hand presses, slides, lifts.
      const press = Math.min(1, t * 7) * (1 - t) ** 0.8 * amount;
      for (let w = -wide; w <= wide; w += 0.7) {
        const v = w / wide,
          x = ox + Math.cos(a) * (bend + w),
          y = oy + Math.sin(a) * (bend + w),
          j = wrap(Math.round(y)) * N + wrap(Math.round(x));
        const shoulder =
          1 - Math.abs(v) ** 3 - 0.35 * Math.max(0, slow(t, 0.5 + v * 0.4));
        const bristle = 0.62 + 0.55 * lines(0.1 * t, 0.5 + v * 0.45);
        const value =
          press * shoulder * bristle -
          Math.max(0, dry(wrap(x) / N, wrap(y) / N) + 0.12) * (0.35 + t * 0.9);
        wiped[j] = Math.max(wiped[j], Math.min(1, value * 1.25));
      }
    }
  }
  const dust = field();
  for (let k = 0; k < 5200; k++) {
    const x = rand() * N,
      y = rand() * N,
      r = 0.6 + rand() ** 5 * 5,
      thick = 0.3 + rand() * 0.7,
      reach = Math.ceil(r + 1);
    for (let dy = -reach; dy <= reach; dy++)
      for (let dx = -reach; dx <= reach; dx++) {
        const px = wrap(Math.round(x) + dx),
          py = wrap(Math.round(y) + dy),
          i = py * N + px;
        const w =
          1 - Math.hypot(dx, dy) / (r + 0.5) - dry(px / N, py / N) * 0.6;
        if (w > 0) dust[i] = Math.max(dust[i], Math.min(1, w * 2) * thick);
      }
  }
  const data = Buffer.alloc(N * N * 4);
  const ramp = (a, b, x) => {
    const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
    return t * t * (3 - 2 * t);
  };
  for (let y = 0; y < N; y++)
    for (let x = 0; x < N; x++) {
      const u = x / N,
        v = y / N,
        i = y * N + x;
      const f = sample(pool, x + edge(u, v) * 13, y + side(u, v) * 13);
      // It dries from the rim inward: the outline is the darkest part.
      const splash =
        ramp(0.16, 0.3, f) *
        (0.5 + 0.3 * (1 - ramp(0.3, 0.5, f)) + 0.45 * ramp(0.9, 2.4, f));
      const gore = Math.min(1, Math.max(splash, wiped[i] * 0.72));
      const haze = Math.min(
        1,
        Math.max(0, 0.42 + broad(u, v) * 1.1 + dry(u, v) * 0.35),
      );
      data.fill(Math.round(gore * 255), i * 4, i * 4 + 3);
      data[i * 4 + 3] = Math.round(
        Math.min(1, haze * 0.62 + dust[i] * 0.5) * 255,
      );
    }
  await save("gore", data, 4, { quality: 88 });
}
