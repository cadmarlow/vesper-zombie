// Human bones as distance fields: what the surfaces of the ossuary are drawn
// from. The skull is the one of scripts/decor/abbey/bones.py, with its teeth
// and its seams. Lengths in centimetres; a skull faces -y, z up.
import { random } from "./sheet.mjs";

const { abs, cos, exp, hypot, max, min, sin, sqrt } = Math;
const unit = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);

/** Union with a fillet of about k. */
export function smin(a, b, k) {
  const h = unit(0.5 + (0.5 * (b - a)) / k);
  return b * (1 - h) + a * h - k * h * (1 - h);
}
export const smax = (a, b, k) => -smin(-a, -b, k);
/** Ellipsoid centred in (cx, cy, cz). */
export function blob(x, y, z, cx, cy, cz, rx, ry, rz) {
  const a = (x - cx) / rx,
    b = (y - cy) / ry,
    c = (z - cz) / rz,
    k0 = sqrt(a * a + b * b + c * c),
    p = a / rx,
    q = b / ry,
    r = c / rz;
  return (k0 * (k0 - 1)) / max(sqrt(p * p + q * q + r * r), 1e-6);
}
export const ball = (x, y, z, cx, cy, cz, r) =>
  hypot(x - cx, y - cy, z - cz) - r;
/** Capsule from a to b, of radius ra then rb. */
export function limb(x, y, z, ax, ay, az, bx, by, bz, ra, rb = ra) {
  const dx = bx - ax,
    dy = by - ay,
    dz = bz - az,
    px = x - ax,
    py = y - ay,
    pz = z - az,
    t = unit(
      (px * dx + py * dy + pz * dz) / max(dx * dx + dy * dy + dz * dz, 1e-12),
    ),
    u = px - t * dx,
    v = py - t * dy,
    w = pz - t * dz;
  return sqrt(u * u + v * v + w * w) - (ra + (rb - ra) * t);
}

// ------------------------------------------------------------------- noise
const PERM = new Uint8Array(1024),
  GRAD = new Float32Array(768);
{
  const r = random(11),
    order = Array.from({ length: 256 }, (_, i) => i);
  for (let i = 255; i > 0; i--) {
    const k = Math.floor(r() * (i + 1));
    [order[i], order[k]] = [order[k], order[i]];
  }
  for (let i = 0; i < 1024; i++) PERM[i] = order[i & 255];
  for (let i = 0; i < 256; i++) {
    const h = r() * 2 - 1,
      a = r() * Math.PI * 2,
      q = sqrt(1 - h * h);
    GRAD[i * 3] = q * cos(a);
    GRAD[i * 3 + 1] = q * sin(a);
    GRAD[i * 3 + 2] = h;
  }
}
/** Gradient noise in about -1..1. */
export function noise(x, y, z, seed = 0) {
  x += seed * 17.31 + 100;
  y += seed * 9.17 + 100;
  z += seed * 5.71 + 100;
  const i = Math.floor(x),
    j = Math.floor(y),
    k = Math.floor(z);
  const fx = x - i,
    fy = y - j,
    fz = z - k;
  const u = fx * fx * fx * (fx * (fx * 6 - 15) + 10),
    v = fy * fy * fy * (fy * (fy * 6 - 15) + 10),
    w = fz * fz * fz * (fz * (fz * 6 - 15) + 10);
  let out = 0;
  for (let c = 0; c < 8; c++) {
    const a = c & 1,
      b = (c >> 1) & 1,
      e = c >> 2,
      g =
        PERM[PERM[PERM[(i + a) & 255] + ((j + b) & 255)] + ((k + e) & 255)] * 3;
    out +=
      (GRAD[g] * (fx - a) + GRAD[g + 1] * (fy - b) + GRAD[g + 2] * (fz - e)) *
      (a ? u : 1 - u) *
      (b ? v : 1 - v) *
      (e ? w : 1 - w);
  }
  return out * 1.7;
}
export function fbm(x, y, z, octaves, seed, gain = 0.5) {
  let sum = 0,
    a = 1,
    all = 0;
  for (let k = 0; k < octaves; k++, a *= gain) {
    const f = 2.03 ** k;
    sum += a * noise(x * f, y * f, z * f, seed + k * 3.7);
    all += a;
  }
  return sum / all;
}

// ------------------------------------------------------------------- skull
const arch = (t) => {
  const a = (t * Math.PI) / 180;
  return [2.75 * sin(a), -4.5 - 3.7 * cos(a)];
};
const TEETH = [
  -77, -64, -52, -41, -31, -21, -11.5, -3.5, 3.5, 11.5, 21, 31, 41, 52, 64, 77,
];
// The orbits: rounded squares that droop outward and narrow toward the brain.
const ORBIT = (() => {
  const a = [3.35, -8, -1],
    b = [1.7, -2.9, -0.5],
    d = b.map((v, i) => v - a[i]),
    long = hypot(...d),
    n = d.map((v) => v / long);
  const l = hypot(n[1], n[0]),
    s = [n[1] / l, -n[0] / l, 0],
    u = [
      s[1] * n[2] - s[2] * n[1],
      s[2] * n[0] - s[0] * n[2],
      s[0] * n[1] - s[1] * n[0],
    ];
  const c = cos((9 * Math.PI) / 180),
    k = sin((9 * Math.PI) / 180);
  return {
    a,
    n,
    long,
    s: s.map((v, i) => v * c - u[i] * k),
    u: u.map((v, i) => v * c + s[i] * k),
  };
})();
const interp = (x, xs, ys) => {
  if (x <= xs[0]) return ys[0];
  for (let i = 1; i < xs.length; i++)
    if (x < xs[i])
      return (
        ys[i - 1] +
        ((ys[i] - ys[i - 1]) * (x - xs[i - 1])) / (xs[i] - xs[i - 1])
      );
  return ys[ys.length - 1];
};

/**
 * One skull. `teeth`: the share of them still there. `hole`: centre and radius
 * of a wound. Returns its field; `field.tooth` tells, after a call, how far
 * the point was from a tooth, `field.seam` from a seam of the vault, and
 * `field.inside` how deep it was in the brain case.
 */
export function skull({ teeth = 0.7, seed = 1, hole = null }) {
  const r = random(seed * 977);
  const jaw = TEETH.map((t) => {
    const [x, y] = arch(t);
    return {
      x,
      y,
      here: r() < teeth,
      wide: abs(t) > 45 ? 0.45 : abs(t) > 6 ? 0.34 : 0.42,
      deep: abs(t) < 28 ? 0.27 : 0.45,
      long: 0.62 + 0.36 * r(),
      c: cos((t * Math.PI) / 180 + (r() - 0.5) * 0.16),
      s: sin((t * Math.PI) / 180 + (r() - 0.5) * 0.16),
      worn: r(),
    };
  });
  const field = (x0, y0, z0) => {
    const px = x0 + 0.22 * noise(x0 * 0.13, y0 * 0.13, z0 * 0.13, seed),
      y = y0 + 0.22 * noise(x0 * 0.13, y0 * 0.13, z0 * 0.13, seed + 4),
      z = z0 + 0.22 * noise(x0 * 0.13, y0 * 0.13, z0 * 0.13, seed + 8),
      x = abs(px);
    // Vault: narrow at the brow, widest behind the ears, with an occiput.
    let d = smin(
      blob(px, y, z, 0, -1.8, 2.8, 5.6, 5.8, 5.4),
      blob(px, y, z, 0, 2.6, 2.8, 6.9, 6.4, 6),
      2.4,
    );
    d = smin(d, blob(px, y, z, 0, 6, 0.6, 3.8, 3, 3), 2);
    d = smax(d, -(z + 3.1 + 0.12 * (y - 1)), 1.2);
    d = smax(d, -blob(x, y, z, 8, -4, -0.2, 2.6, 3, 4), 1);
    const vault = d;
    const { a, n, s, u, long } = ORBIT,
      rx = x - a[0],
      ry = y - a[1],
      rz = z - a[2],
      along = max(-0.3, min(1.3, (rx * n[0] + ry * n[1] + rz * n[2]) / long));
    const e =
      ((abs(rx * s[0] + ry * s[1] + rz * s[2]) / 2.05) ** 2.7 +
        (abs(rx * u[0] + ry * u[1] + rz * u[2]) / 1.78) ** 2.7) **
      (1 / 2.7);
    const orbit =
      (e - interp(along, [-0.3, 0, 0.35, 1, 1.3], [1.16, 1, 0.9, 0.3, 0])) *
      1.75;
    d = smin(d, max(orbit - 0.3, max(0.15 - along, along - 1.05) * 5.4), 0.95);
    // The brow, heavier toward the nose.
    d = smin(
      d,
      limb(x, y, z, 0.9, -7.55, 1.15, 3.7, -6.75, 1.75, 0.6, 0.4),
      1.1,
    );
    // Face: maxilla, brow, frontal process, cheekbone and its free arch.
    d = smin(d, blob(px, y, z, 0, -5.1, -3.5, 3.75, 2.8, 3), 1);
    const ring = (sqrt((x / 2.75) ** 2 + ((y + 4.5) / 3.7) ** 2) - 1) * 3;
    d = smin(
      d,
      smax(abs(ring + 0.1) - 0.62, max(abs(z + 5.5) - 1.15, y + 2.4), 0.7),
      0.9,
    );
    d = smin(d, limb(x, y, z, 0.8, -7.45, 0.8, 4.6, -6, 0.75, 0.72, 0.62), 0.8);
    d = smin(d, limb(x, y, z, 4.95, -5.8, 0.5, 5, -5.6, -2.3, 0.62, 0.8), 0.45);
    d = smin(d, limb(x, y, z, 3.3, -6.1, -3.6, 5.2, -5.1, -2.7, 1.1, 1), 0.8);
    d = smin(
      d,
      limb(x, y, z, 5.3, -5, -2.6, 6.75, -1.9, -1.9, 0.72, 0.42),
      0.3,
    );
    d = smin(
      d,
      limb(x, y, z, 6.75, -1.9, -1.9, 6.3, 0.9, -1.2, 0.42, 0.62),
      0.3,
    );
    d = smin(d, blob(x, y, z, 5, 1.9, -2.7, 1.05, 1.5, 1.7), 1.3);
    // Nose: short bones over a pear-shaped opening.
    d = smin(d, limb(px, y, z, 0, -7.4, 0.7, 0, -8.25, -1, 0.62, 0.45), 0.7);
    d = smin(d, limb(x, y, z, 0.7, -7.5, 0, 1.8, -7.3, -3.6, 0.52, 0.72), 0.7);
    const wide = interp(
      z,
      [-4.55, -4.2, -3.6, -2.6, -1.7, -1.2],
      [0, 1.08, 1.3, 0.98, 0.5, 0],
    );
    d = smax(d, -max(max(x - wide, y + 4.9), abs(z + 2.9) - 1.75), 0.18);
    d = min(
      d,
      max(
        max(abs(px - 0.12 - 0.05 * z) - 0.1, abs(y + 6) - 1.3),
        abs(z + 3) - 1.6,
      ),
    );
    d = smin(d, limb(px, y, z, 0, -7.4, -4.6, 0, -8.3, -4.5, 0.3, 0.12), 0.2);
    d = smax(d, -orbit, 0.22);
    // Where the nerves of the cheeks came out.
    d = smax(d, -limb(x, y, z, 2.75, -7.9, -3.05, 2.6, -6.4, -2.7, 0.17), 0.1);
    // Palate, great hole of the base, ears.
    d = smax(d, -blob(px, y, z, 0, -4.5, -6.9, 1.95, 2.9, 1.9), 0.3);
    d = smax(d, -limb(px, y, z, 0, 2.6, -7, 0, 2.2, -1.5, 1.5), 0.3);
    d = smax(d, -ball(x, y, z, 6.9, 0.5, -1.25, 0.45), 0.15);
    let wound = 9;
    if (hole) {
      const [hx, hy, hz, hr] = hole;
      wound =
        ball(px, y, z, hx, hy, hz, hr) +
        0.4 * fbm(px * 0.9, y * 0.9, z * 0.9, 3, seed);
      d = max(max(d, -(vault + 0.55)), -wound);
    }
    let tooth = 9;
    if (z < -4 && z > -9)
      for (const t of jaw) {
        const ex = px - t.x,
          ey = y - t.y;
        if (ex * ex + ey * ey > 2.2) continue;
        // The root lifts the bone in front of it.
        const out = hypot(t.x, t.y + 4.5) || 1,
          ox = t.x / out,
          oy = (t.y + 4.5) / out;
        d = smin(
          d,
          limb(
            px,
            y,
            z,
            t.x + ox * 0.36,
            t.y + oy * 0.36,
            -6,
            t.x + ox * 0.3,
            t.y + oy * 0.3,
            -4.4,
            t.wide * 0.62,
            t.wide * 0.3,
          ),
          0.24,
        );
        const u1 = ex * t.c + ey * t.s,
          v1 = ey * t.c - ex * t.s;
        if (t.here) {
          const q = blob(
            u1,
            v1,
            z,
            0,
            0,
            -6.75,
            t.wide * 1.08,
            t.deep * 1.1,
            t.long,
          );
          // A crown is flat underneath, and never as round as an egg.
          tooth = min(tooth, smax(q, -(z + 6.6 + t.long * 0.86), 0.12));
        } else
          d = max(
            d,
            -limb(px, y, z, t.x, t.y, -7.3, t.x, t.y, -5.9, t.wide * 0.8),
          );
      }
    field.wound = wound;
    field.tooth = tooth - d;
    d = min(d, tooth);
    d +=
      0.07 * fbm(px * 0.7, y * 0.7, z * 0.7, 4, seed) +
      0.3 * unit(fbm(px * 0.33, y * 0.33, z * 0.33, 2, seed + 7) - 0.3);
    // Seams between the plates of the vault: they wander like a river.
    const w1 = noise(px * 1.7, y * 1.7, z * 1.7, seed + 2),
      w2 = noise(px * 4.4, y * 4.4, z * 4.4, seed + 3),
      wig = 0.55 * w1 + 0.3 * w2,
      crown = abs(y + 1.9 - 0.14 * (z - 9) + wig),
      middle = y > -1.9 ? abs(px + wig) : 9;
    field.seam = z > 2.2 ? min(crown, middle) : 9;
    // Inside the brain case there is only the dark.
    field.inside = -vault - 0.45;
    return d + 0.05 * exp(-((field.seam / 0.1) ** 2));
  };
  field.tooth = field.seam = field.wound = 9;
  field.inside = -9;
  return field;
}
/** The four skulls of the walls. */
export const SKULLS = [
  { teeth: 0.82, seed: 1 },
  { teeth: 0.4, seed: 2, hole: [5.6, -1.6, 5.4, 2.1] },
  { teeth: 0.55, seed: 3 },
  { teeth: 0.16, seed: 5, hole: [-3.2, -6.4, 5.2, 1.25] },
];

// -------------------------------------------------------------- long bones
// Ends of long bones as a wall shows them: z toward whoever looks at it, the
// shaft running away into the stack. `discs` (x, y, radius) is the room each
// takes, `k` its own luck. Centimetres too.
export const ENDS = {
  // Knee end of a thigh bone: two bulbs side by side, a deep notch between
  // them behind, the groove of the kneecap in front.
  knee: {
    discs: [
      [-2.2, -0.3, 1.75],
      [2.2, -0.2, 1.75],
      [-2.2, -1.7, 1.35],
      [2.2, -1.6, 1.35],
      [0, 1.35, 1.7],
    ],
    at(x, y, z, k) {
      let d = min(
        limb(
          x,
          y,
          z,
          -1.75,
          1.3,
          -1.75,
          -2.45,
          -1.75,
          -1.6,
          1.42,
          1.42 + 0.14 * k,
        ),
        limb(x, y, z, 1.75, 1.45, -1.7, 2.35, -1.5, -1.5, 1.5, 1.5),
      );
      // They only meet in front, lower than their own backs.
      d = smin(d, limb(x, y, z, -1.2, 1.7, -2.3, 1.2, 1.75, -2.3, 1.35), 0.55);
      d = smin(d, blob(x, y, z, 0, 0.1, -4, 2.4, 1.7, 1.7), 0.7);
      d = smax(
        d,
        -limb(x, y, z, 0.05, -3.2, -0.7, 0, -0.4, -1.5, 0.95, 0.6),
        0.35,
      );
      d = smax(d, -limb(x, y, z, 0, 3.4, -0.2, 0, 0.3, -0.35, 0.8, 0.6), 0.5);
      d = smin(d, blob(x, y, z, -3.55, -0.1, -2.6, 0.6, 0.9, 0.9), 0.6);
      d = smin(d, blob(x, y, z, 3.5, 0, -2.5, 0.6, 0.9, 0.9), 0.6);
      return smin(d, limb(x, y, z, 0, 0.6, -3, 0, 0.5, -9, 2.5, 1.4), 1.1);
    },
  },
  // Hip end: a ball with the pit of its ligament, the neck, a rough horn.
  hip: {
    discs: [
      [-2.1, 0.2, 2.35],
      [0.3, 0, 1.5],
      [2.5, 0, 1.8],
      [2.8, -1.3, 1.1],
    ],
    at(x, y, z, k) {
      let d = ball(x, y, z, -2.1, 0.2, -2.35, 2.36);
      d = smax(d, -ball(x, y, z, -2.35, 0.05, 0.2, 0.5), 0.16);
      const neck = limb(x, y, z, -1.2, 0.1, -2.9, 1.9, 0, -4.1, 1.45, 1.65);
      let horn = blob(x, y, z, 2.5, 0.1, -2.6, 1.6, 2 + 0.25 * k, 1.9);
      horn = smin(horn, blob(x, y, z, 2.7, -1.35, -2.9, 1.15, 1.1, 1.6), 0.6);
      horn = smax(horn, -blob(x, y, z, 1.5, -0.6, -1.2, 0.8, 0.9, 0.9), 0.5);
      d = smin(d, smin(neck, horn, 0.7), 0.25);
      return smin(d, limb(x, y, z, 1.9, 0, -4, 1.4, 0, -10, 1.8, 1.35), 1);
    },
  },
  // Top of a shin: two shallow saucers, the spines, the bump of the tendon.
  shin: {
    discs: [
      [-1.9, 0, 2],
      [1.9, 0, 2],
      [0, 0.5, 2.1],
      [0, 2, 1],
    ],
    at(x, y, z, k) {
      let d = smin(
        blob(x, y, z, -1.75, -0.1, -1.2, 2.2, 2.35, 1.2),
        blob(x, y, z, 1.75, -0.1, -1.2, 2.15, 2.1 + 0.2 * k, 1.2),
        0.7,
      );
      d = smin(d, blob(x, y, z, 0, 1.2, -1.6, 2, 1.6, 1.3), 0.7);
      d = smax(d, -blob(x, y, z, -1.8, -0.1, 0.62, 1.5, 1.75, 0.85), 0.3);
      d = smax(d, -blob(x, y, z, 1.8, -0.1, 0.62, 1.4, 1.6, 0.85), 0.3);
      d = smin(
        d,
        limb(x, y, z, -0.38, -0.2, -0.6, -0.4, 0.1, 0.12, 0.3, 0.14),
        0.25,
      );
      d = smin(
        d,
        limb(x, y, z, 0.42, 0, -0.6, 0.42, -0.2, 0.06, 0.3, 0.14),
        0.25,
      );
      d = smin(d, blob(x, y, z, 0, 2.3, -3.6, 0.9, 0.7, 1.4), 0.7);
      return smin(d, limb(x, y, z, 0, 0.2, -2.6, 0, 0.3, -9, 2.3, 1.25), 1.2);
    },
  },
  // Shoulder: a flattened ball, its two knobs and the gutter between them.
  shoulder: {
    discs: [
      [-0.8, 0, 2.2],
      [1.5, 0.6, 1.4],
      [1.4, -0.9, 1.3],
    ],
    at(x, y, z, k) {
      let d = blob(x, y, z, -0.75, 0, -2.2, 2.35, 2.35, 2.1);
      let knobs = smin(
        blob(x, y, z, 1.65, 0.75, -2.1, 1.35, 1.4 + 0.2 * k, 1.6),
        blob(x, y, z, 1.45, -1.15, -2, 1.1, 0.95, 1.4),
        0.25,
      );
      knobs = smax(
        knobs,
        -limb(x, y, z, 2.4, -0.4, -0.4, 1.5, -0.3, -1.4, 0.36),
        0.2,
      );
      d = smin(d, knobs, 0.3);
      return smin(d, limb(x, y, z, 0.2, 0, -3, 0.3, 0, -9, 1.9, 1.1), 1);
    },
  },
  // Elbow: a spool, and the button beside it.
  elbow: {
    discs: [
      [-1.7, 0, 1.25],
      [0.2, 0, 1.1],
      [1.9, 0, 1.25],
    ],
    at(x, y, z, k) {
      const t = unit((x + 2.7) / 3.4),
        waist = 1.12 - 0.34 * sin(t * Math.PI) ** 2 + 0.12 * k;
      let d = smax(hypot(y, z + 1.3) - waist, abs(x + 0.95) - 1.75, 0.3);
      d = smin(d, ball(x, y, z, 1.75, 0.05, -1.25, 1.15), 0.25);
      d = smin(d, blob(x, y, z, -2.9, 0, -2.2, 0.6, 0.7, 0.8), 0.6);
      d = smin(d, limb(x, y, z, -1.2, 0, -2.7, 1.2, 0, -2.7, 0.85), 0.6);
      return smin(d, limb(x, y, z, 0, 0, -3.4, 0, 0, -9, 1.15, 0.95), 1);
    },
  },
  // Snapped in the middle: a ring of hard bone around the hollow.
  shaft: {
    discs: [[0, 0, 1.4]],
    at(x, y, z, k) {
      const a = Math.atan2(y, x),
        r = hypot(x / 1.08, y) + 0.07 * sin(a * 3 + k * 9);
      const snap = -0.5 + 0.5 * sin(a * 2 + k * 40) + 0.2 * sin(a * 7 + k * 71);
      return max(
        max(r - 1.36, 0.78 + 0.07 * sin(a * 4 + k * 23) - r),
        z - snap,
      );
    },
  },
  // Wrist, heel, end of a rib: whatever was small enough to be wedged in.
  knob: {
    discs: [
      [-0.5, 0, 1],
      [0.7, 0, 0.9],
    ],
    at(x, y, z, k) {
      const d = smin(
        blob(x, y, z, -0.5, 0, -1, 1.15, 1.1, 1.05),
        blob(x, y, z, 0.7, 0.15 * k, -1.1, 0.95, 0.9, 1),
        0.35,
      );
      return smin(d, limb(x, y, z, 0, 0, -1.8, 0, 0, -7, 0.8, 0.6), 0.6);
    },
  },
};
