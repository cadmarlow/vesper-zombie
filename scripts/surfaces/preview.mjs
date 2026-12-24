// Looks at finished maps the way the game does: a small software renderer with
// one hard lamp. Used while tuning recipes, never shipped.
//   node scripts/surfaces/preview.mjs out.jpg <set> <view> [metres] [tint r,g,b] [folder]
// Views: grid (3x3 from above, grazing), close (a third of a tile), wall and
// floor (what the chest camera sees).
import path from "node:path";
import sharp from "sharp";
import { TEXTURES } from "./scan.mjs";

const linear = (v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);

async function maps(name, folder) {
  for (const size of [1024, 512, 256])
    try {
      const [color, normal, arm] = await Promise.all(
        ["color", "normal", "arm"].map((c) =>
          sharp(path.join(folder, `${name}-${c}-${size}.webp`))
            .removeAlpha()
            .raw()
            .toBuffer(),
        ),
      );
      const n = size;
      const f = new Float32Array(n * n * 9);
      for (let i = 0; i < n * n; i++) {
        for (let c = 0; c < 3; c++)
          f[i * 9 + c] = linear(color[i * 3 + c] / 255);
        for (let c = 0; c < 3; c++)
          f[i * 9 + 3 + c] = normal[i * 3 + c] / 127.5 - 1;
        for (let c = 0; c < 3; c++) f[i * 9 + 6 + c] = arm[i * 3 + c] / 255;
      }
      const mips = [{ n, f }];
      while (mips.at(-1).n > 4) {
        const { n: a, f: g } = mips.at(-1),
          b = a / 2,
          q = new Float32Array(b * b * 9);
        for (let y = 0; y < b; y++)
          for (let x = 0; x < b; x++)
            for (let c = 0; c < 9; c++)
              q[(y * b + x) * 9 + c] =
                (g[(2 * y * a + 2 * x) * 9 + c] +
                  g[(2 * y * a + 2 * x + 1) * 9 + c] +
                  g[((2 * y + 1) * a + 2 * x) * 9 + c] +
                  g[((2 * y + 1) * a + 2 * x + 1) * 9 + c]) /
                4;
        mips.push({ n: b, f: q });
      }
      return mips;
    } catch {
      /* try the next size */
    }
  throw new Error(`No maps for ${name} in ${folder}`);
}

const tone = (x) => {
  const v = (x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14);
  return Math.round(255 * Math.min(1, Math.max(0, v)) ** (1 / 2.2));
};
const norm = (v) => {
  const l = Math.hypot(...v);
  return v.map((c) => c / l);
};
const cross = (a, b) => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];

// The surface is the plane z = 0, x right, y up, seen from z > 0.
function view(kind, m) {
  if (kind === "grid")
    return {
      W: 1500,
      H: 1500,
      ortho: m * 3,
      lamp: [-m * 1.5, m * 1.9, m * 0.75],
      aim: [0, 0, 0],
      cone: 60,
      power: m * m * 26,
    };
  if (kind === "close")
    return {
      W: 1200,
      H: 1200,
      ortho: m * 0.36,
      lamp: [-m * 0.35, m * 0.38, m * 0.2],
      aim: [0, 0, 0],
      cone: 70,
      power: m * m * 1.7,
    };
  if (kind === "face")
    return {
      W: 1400,
      H: 900,
      eye: [0, 0, 1.5],
      look: [0.15, -0.05, 0],
      fov: 62,
      lamp: [0.1, -0.1, 1.5],
      aim: [0.1, -0.1, 0],
      cone: 30,
      power: 9,
    };
  if (kind === "wall")
    return {
      W: 1400,
      H: 900,
      eye: [0, 0, 1],
      look: [1.5, -0.12, 0],
      fov: 68,
      lamp: [0.02, -0.12, 1.08],
      aim: [1.75, -0.15, 0],
      cone: 32,
      power: 11,
    };
  return {
    W: 1400,
    H: 900,
    eye: [0, 0, 1.5],
    look: [0, 1.9, 0],
    fov: 68,
    lamp: [0.12, 0, 1.42],
    aim: [0, 2.3, 0],
    cone: 32,
    power: 24,
    floor: true,
  };
}

async function render(
  out,
  name,
  kind,
  { metres, tint = null, folder = TEXTURES, spp = 2 } = {},
) {
  metres ??= (await import(`./sets/${name}.mjs`)).metres;
  const mips = await maps(name, folder);
  const v = view(kind, metres),
    { W, H } = v;
  const [ex, ey, ez] = v.eye ?? [0, 0, 10];
  const fwd = v.eye ? norm(v.look.map((c, i) => c - v.eye[i])) : [0, 0, -1];
  const right = v.eye
    ? norm(cross(fwd, v.floor ? [0, 0, 1] : [0, 1, 0]))
    : [1, 0, 0];
  const top = cross(right, fwd);
  const half = v.fov ? Math.tan((v.fov * Math.PI) / 360) : 0;
  const beam = norm(v.aim.map((c, i) => c - v.lamp[i]));
  const edge = Math.cos((v.cone * Math.PI) / 180);
  const image = Buffer.alloc(W * H * 3);
  const metal = ["inox", "iron", "rust", "brass"].includes(name);
  const m = new Float32Array(9),
    sum = new Float64Array(3);
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      sum.fill(0);
      for (let a = 0; a < spp * spp; a++) {
        const sx = (2 * (x + ((a % spp) + 0.5) / spp)) / W - 1,
          sy = 1 - (2 * (y + (((a / spp) | 0) + 0.5) / spp)) / H;
        let qx, qy, foot;
        let rx = 0,
          ry = 0,
          rz = -1;
        if (v.ortho) {
          qx = (sx * v.ortho) / 2;
          qy = ((sy * v.ortho) / 2) * (H / W);
          foot = v.ortho / W / spp;
        } else {
          const u = sx * half,
            w = sy * half * (H / W);
          rx = fwd[0] + right[0] * u + top[0] * w;
          ry = fwd[1] + right[1] * u + top[1] * w;
          rz = fwd[2] + right[2] * u + top[2] * w;
          const l = 1 / Math.sqrt(rx * rx + ry * ry + rz * rz);
          rx *= l;
          ry *= l;
          rz *= l;
          if (rz > -1e-3) continue;
          const t = -ez / rz;
          if (t > 30) continue;
          qx = ex + rx * t;
          qy = ey + ry * t;
          foot = (t * half * 2) / W / spp;
        }
        // Bilinear read of the nine channels in the mip that fits the pixel.
        const level = Math.round(
          Math.log2(Math.max(1, (foot / metres) * mips[0].n)),
        );
        const { n, f } = mips[Math.min(mips.length - 1, level)];
        const tu = qx / metres + 0.5,
          tv = 0.5 - qy / metres;
        const px = (tu - Math.floor(tu)) * n - 0.5,
          py = (tv - Math.floor(tv)) * n - 0.5;
        const fx = Math.floor(px),
          fy = Math.floor(py),
          ax = px - fx,
          ay = py - fy;
        const x0 = (fx + n) % n,
          x1 = (fx + 1) % n,
          y0 = ((fy + n) % n) * n,
          y1 = ((fy + 1) % n) * n;
        const o00 = (y0 + x0) * 9,
          o10 = (y0 + x1) * 9,
          o01 = (y1 + x0) * 9,
          o11 = (y1 + x1) * 9;
        const k00 = (1 - ax) * (1 - ay),
          k10 = ax * (1 - ay),
          k01 = (1 - ax) * ay,
          k11 = ax * ay;
        for (let c = 0; c < 9; c++)
          m[c] =
            f[o00 + c] * k00 +
            f[o10 + c] * k10 +
            f[o01 + c] * k01 +
            f[o11 + c] * k11;
        if (tint) {
          const k = metal ? 1 : m[8];
          for (let c = 0; c < 3; c++) m[c] *= 1 + (tint[c] - 1) * k;
        }
        const metalness = metal ? m[8] : 0;
        const nz = Math.max(0.05, m[5]),
          nl0 = 1 / Math.sqrt(m[3] * m[3] + m[4] * m[4] + nz * nz);
        const Nx = m[3] * nl0,
          Ny = m[4] * nl0,
          Nz = nz * nl0;
        let lx = v.lamp[0] - qx,
          ly = v.lamp[1] - qy,
          lz = v.lamp[2];
        const d2 = lx * lx + ly * ly + lz * lz,
          li = 1 / Math.sqrt(d2);
        lx *= li;
        ly *= li;
        lz *= li;
        const c = -(lx * beam[0] + ly * beam[1] + lz * beam[2]);
        const E =
          (v.power *
            Math.min(1, Math.max(0, (c - edge) / (1 - edge)) * 2.2) ** 1.5) /
          d2;
        const nl = Math.max(0, Nx * lx + Ny * ly + Nz * lz),
          nv = Math.max(0.02, -(Nx * rx + Ny * ry + Nz * rz));
        let hx = lx - rx,
          hy = ly - ry,
          hz = lz - rz;
        const hl = 1 / Math.sqrt(hx * hx + hy * hy + hz * hz);
        hx *= hl;
        hy *= hl;
        hz *= hl;
        const nh = Math.max(0, Nx * hx + Ny * hy + Nz * hz),
          vh = Math.max(0, -(rx * hx + ry * hy + rz * hz));
        const alpha = Math.max(0.045, m[7]) ** 2,
          a2 = alpha * alpha;
        const D = a2 / (Math.PI * (nh * nh * (a2 - 1) + 1) ** 2);
        const vis =
          0.5 /
          (nl * Math.sqrt(nv * nv * (1 - a2) + a2) +
            nv * Math.sqrt(nl * nl * (1 - a2) + a2) +
            1e-5);
        const fresnel = (1 - vh) ** 5;
        for (let q = 0; q < 3; q++) {
          const f0 = 0.04 + (m[q] - 0.04) * metalness;
          sum[q] +=
            (((1 - metalness) * m[q]) / Math.PI +
              D * vis * (f0 + (1 - f0) * fresnel)) *
              nl *
              E *
              (0.35 + 0.65 * m[6]) +
            m[q] * m[6] * 0.012;
        }
      }
      const o = (y * W + x) * 3,
        k = 1 / (spp * spp);
      image[o] = tone(sum[0] * k);
      image[o + 1] = tone(sum[1] * k * 0.985);
      image[o + 2] = tone(sum[2] * k * 0.93);
    }
  await sharp(image, { raw: { width: W, height: H, channels: 3 } })
    .jpeg({ quality: 92 })
    .toFile(out);
}

if (process.argv[1] === new URL(import.meta.url).pathname) {
  const [out, name, kind = "grid", metres, tint, folder] =
    process.argv.slice(2);
  await render(out, name, kind, {
    metres: +metres || undefined,
    tint: tint && tint !== "-" ? tint.split(",").map(Number) : null,
    folder: folder || undefined,
  });
}
