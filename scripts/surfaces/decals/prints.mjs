// Hands and bare feet, built from what really touches. Millimetres, fingers
// up (y downwards), origin in the middle of the palm or the sole.
import { clamp, hash, mix, step } from "../sheet.mjs";
import { blood, contact, run, runs } from "./film.mjs";

// Right hand flat on a wall, thumb to the left: [base x, base y, angle,
// length, half width] of each finger, index first.
const FINGERS = [
  [-29, -43, -0.17, 76, 8.8],
  [-8.5, -49, -0.03, 84, 9.2],
  [13, -46, 0.12, 78, 8.8],
  [33, -34, 0.33, 62, 7.6],
  [-33, 14, -0.86, 74, 11],
];
// Pads: [x, y, half width, half length, angle, pressure].
const PALM = [
  [-28, -32, 13, 13, 0, 0.95],
  [-9, -37, 13, 13, 0, 1],
  [12, -35, 13, 13, 0, 0.95],
  [31, -23, 12, 15, 0.2, 0.85],
  [-23, 13, 19, 35, 0.38, 0.9],
  [25, 14, 16, 40, -0.12, 0.95],
  [1, 44, 27, 12, 0, 0.6],
  [2, 2, 24, 34, 0, 0.12],
];
const TOES = [
  [-27, -101, 12.5, 17, 0.06, 1],
  [-5, -110, 8, 10.5, 0.02, 0.8],
  [11, -104, 7.2, 9.5, 0.1, 0.7],
  [24, -94, 6.6, 8.6, 0.2, 0.62],
  [35, -80, 6.2, 8, 0.35, 0.6],
];
const SOLE = [
  [-14, -58, 29, 21, 0.1, 1],
  [18, -52, 22, 21, 0.2, 0.9],
  [24, -14, 13, 34, 0.03, 0.6],
  [18, 34, 12.5, 32, -0.06, 0.5],
  [2, 92, 25, 31, 0, 1],
];
// Creases where skin folds and does not touch.
const LINES = [
  [
    [-46, -14],
    [-28, -13],
    [-8, -17],
    [12, -24],
    [24, -36],
  ],
  [
    [-44, -8],
    [-24, -5],
    [2, 0],
    [22, 10],
    [34, 20],
  ],
  [
    [-40, -10],
    [-22, -3],
    [-8, 14],
    [-6, 34],
    [-11, 52],
  ],
];

const pad = (px, py, [x, y, rx, ry, a]) => {
  const c = Math.cos(a),
    n = Math.sin(a),
    dx = px - x,
    dy = py - y;
  const u = (dx * c + dy * n) / rx,
    v = (dy * c - dx * n) / ry;
  // Between an ellipse and a rounded box.
  return (
    (1 - (Math.abs(u) ** 2.4 + Math.abs(v) ** 2.4) ** (1 / 2.4)) *
    Math.min(rx, ry)
  );
};
// Smooth union of pads; the pressure follows the pad that is deepest.
function pads(u, v, list, out) {
  let flat = -99,
    press = 0;
  for (const p of list) {
    const d = pad(u, v, p);
    const h = clamp(0.5 + (flat - d) / 16);
    flat = mix(d, flat, h) + 4 * h * (1 - h);
    press = mix(p[5], press, h);
  }
  out[0] = flat;
  out[1] = press;
}
// A finger narrows at its joints and presses hardest with its tip.
function finger(u, v, [x, y, a, long, half], spread, out) {
  const c = Math.cos(a * spread),
    n = Math.sin(a * spread),
    dx = u - x,
    dy = v - y;
  const t = (dx * n - dy * c) / long,
    w = Math.abs(dx * c + dy * n);
  const joint =
    Math.exp(-(((t - 0.37) / 0.045) ** 2)) +
    Math.exp(-(((t - 0.67) / 0.04) ** 2));
  const wide = half * (1.02 - 0.12 * t - 0.09 * joint);
  const end =
    t > 0.88
      ? wide * (1 - Math.sqrt(clamp(1 - ((t - 0.88) / 0.12) ** 2)))
      : t < 0.06
        ? (0.06 - t) * long * 0.8
        : 0;
  out[0] = t > 1 || t < -0.12 ? -99 : wide - w - end;
  out[1] =
    mix(0.5, 0.78, step(0.2, 0.6, t)) +
    0.24 * step(0.72, 0.84, t) -
    0.55 * joint -
    0.5 * (1 - step(0, 0.1, t));
}

// Depth and pressure of a print placed at (x, y), turned by `angle`; `mirror`
// makes a left one out of a right one. `lift` weakens some fingers.
function shape(
  s,
  kind,
  x,
  y,
  angle,
  { mirror = false, scale = 1, spread = 1, lift = [] } = {},
) {
  const c = Math.cos(angle),
    n = Math.sin(angle),
    depth = s.field(-99),
    press = s.field(),
    out = [0, 0];
  s.field((i, ix, iy) => {
    const dx = (ix / s.mm - x) / scale,
      dy = (iy / s.mm - y) / scale;
    let u = dx * c + dy * n;
    const v = dy * c - dx * n;
    if (mirror) u = -u;
    if (Math.abs(u) > 130 || Math.abs(v) > 170) return 0;
    if (kind === "foot") {
      pads(u, v, SOLE, out);
      for (const toe of TOES) {
        const d = pad(u, v, toe);
        if (d > out[0]) [out[0], out[1]] = [d, toe[5]];
      }
    } else {
      pads(u, v, PALM, out);
      const [flat, weight] = out;
      let best = flat,
        most = weight;
      FINGERS.forEach((f, k) => {
        finger(u, v, f, spread, out);
        if (out[0] > best) [best, most] = [out[0], out[1] - (lift[k] ?? 0)];
      });
      [out[0], out[1]] = [best, most];
    }
    depth[i] = out[0] * scale;
    press[i] = Math.max(0, out[1]);
    return 0;
  });
  return { depth, press };
}

// Fingertips of a hand placed the same way, to continue them as tracks.
export function tips(
  x,
  y,
  angle,
  { mirror = false, scale = 1, spread = 1 } = {},
) {
  return FINGERS.map(([bx, by, a, long, half]) => {
    const u = bx + Math.sin(a * spread) * long * 0.86,
      v = by - Math.cos(a * spread) * long * 0.86,
      m = mirror ? -u : u;
    return [
      x + (m * Math.cos(angle) - v * Math.sin(angle)) * scale,
      y + (m * Math.sin(angle) + v * Math.cos(angle)) * scale,
      half * scale,
    ];
  });
}

// Film left by a palm at (x, y).
export function palm(s, x, y, angle, load, options) {
  const { mirror = false, scale = 1, seed } = options;
  const { depth, press } = shape(s, "hand", x, y, angle, options);
  const film = contact(s, depth, press, load, seed);
  const c = Math.cos(angle),
    n = Math.sin(angle);
  const lines = s.strokes(
    LINES.map((line, q) =>
      line.map(([u, v], k) => {
        const a = (mirror ? -u : u) * scale,
          b = v * scale;
        return [
          x + a * c - b * n,
          y + a * n + b * c,
          (0.3 + 0.5 * hash(q, seed)) *
            Math.sin((Math.PI * (k + 0.6)) / line.length),
        ];
      }),
    ),
    1.6,
  );
  for (let i = 0; i < s.n; i++)
    film[i] *= mix(0.3, 1, step(-0.2, 1.1, lines.d[i]));
  return { film, depth, press };
}

const crust = (s, seed) => {
  const mid = s.fbm(28, { octaves: 5, seed: seed + 2 });
  return s.field((i) => 0.4 + 0.35 * mid[i]);
};

// A palm slapped on the wall. `load` how bloody it was, `falls` runs that
// leave its lower edge, `slip` how far (mm) it slid before letting go.
export function hand(
  s,
  r,
  { angle = 0, load = 1, falls = 0, slip = 0, at = [0.5, 0.52], seed, ...pose },
) {
  const W = s.metres * 1000,
    H = s.h / s.mm,
    x = W * at[0],
    y = H * at[1];
  const { film, depth, press } = palm(s, x, y, angle, load, { ...pose, seed });
  if (slip) {
    // Sliding: each point keeps a share of every pad that passed over it.
    const { w, h, mm } = s,
      steps = Math.round(slip * mm);
    const streak = s.fbm(2.6, {
        octaves: 2,
        seed: seed + 6,
        stretch: [1, 70],
        gain: 0.7,
      }),
      broad = s.fbm(9, { octaves: 2, seed: seed + 7, stretch: [1, 30] }),
      cloud = s.fbm(50, { octaves: 4, seed: seed + 8 });
    const passed = s.field(),
      far = s.field(1);
    for (let k = 2; k < steps; k += 2) {
      const t = k / steps,
        shift = Math.round((7 * Math.sin(t * 3.1 + seed) + 15 * t * t) * mm);
      for (let py = k; py < h; py++)
        for (let px = Math.max(0, shift); px < Math.min(w, w + shift); px++) {
          const o = (py - k) * w + px - shift;
          if (depth[o] <= 0) continue;
          const i = py * w + px,
            weight = Math.min(1, depth[o] / 3.5) * (0.35 + 0.65 * press[o]);
          if (weight > passed[i]) {
            passed[i] = weight;
            far[i] = t;
          }
        }
    }
    const soft = s.blur(passed, 0.7);
    for (let i = 0; i < s.n; i++) {
      if (soft[i] < 0.02) continue;
      const left = load * (1 - 0.8 * far[i] ** 0.7);
      const t =
        left * 0.95 +
        0.34 * streak[i] +
        0.36 * broad[i] +
        0.3 * cloud[i] -
        0.44;
      if (t > 0)
        film[i] = Math.max(
          film[i] * 0.85,
          soft[i] * Math.min(0.5, 0.36 * t ** 1.1) * step(0, 0.12, t),
        );
    }
  }
  if (falls) {
    const paths = [];
    for (let k = 0; k < falls; k++)
      paths.push(
        run(
          r,
          x + (r() - 0.5) * 70,
          y + 28 + 22 * r(),
          (H - y - 60) * (0.2 + 0.75 * r()),
          0.9 + 1 * r(),
        ),
      );
    const line = runs(s, paths, 0.85);
    for (let i = 0; i < s.n; i++) film[i] = Math.max(film[i], line[i]);
  }
  return blood(s, film, { seed, dry: crust(s, seed) });
}

// Film of fingers drawn over a surface: loaded where they landed, dry and
// hair-streaked where they let go. Shared by the walls and the drag marks.
export function tracks(s, paths, load, seed) {
  const mid = s.fbm(24, { octaves: 4, seed: seed + 21 }),
    fine = s.fbm(3.6, { octaves: 3, seed: seed + 22, gain: 0.6 });
  const line = s.strokes(paths, 1.5);
  return s.field((i) => {
    const d = line.d[i] + 0.55 * fine[i];
    if (d > 0.6) return 0;
    const q = (line.s[i] + 1) * 4.2 + line.k[i] * 11,
      k = Math.floor(q),
      hair = mix(hash(k, seed), hash(k + 1, seed), step(0, 1, q - k));
    const t = line.t[i],
      left = load * (1.05 - 0.92 * t ** 0.65);
    const cover = step(
      0.02,
      0.34,
      left + 0.62 * (hair - 0.5) + 0.2 * fine[i] + 0.2 * mid[i] - 0.1,
    );
    const side = Math.abs(line.s[i]) ** 6;
    return (
      (1 - step(-0.6, 0.5, d)) *
      cover *
      Math.max(
        0.02,
        0.06 +
          0.28 * left * hair +
          0.2 * left * side +
          0.24 * (1 - step(0, 0.05, t)) * load,
      )
    );
  });
}

// Fingers that clawed down the wall. One arm drives them, so they shake
// together; the outer two weigh less and lose their hold for a moment.
export function claw(s, r, { load = 1, bow = 0.2, seed }) {
  const W = s.metres * 1000,
    H = s.h / s.mm,
    parts = 30;
  const film = s.field();
  const jerk = Array.from({ length: parts + 1 }, () => (r() - 0.5) * 0.2);
  [
    [0.2, 0.23, 6.8, 0.52, 0.6],
    [0.385, 0.11, 8.5, 0.83, 1],
    [0.57, 0.085, 8.9, 0.76, 0.92],
    [0.76, 0.2, 7.4, 0.6, 0.68],
  ].forEach(([fx, fy, half, long, weight], k) => {
    let x = W * fx,
      y = H * fy,
      a = Math.PI / 2 + (fx - 0.5) * 0.35;
    const lost = weight < 0.8 ? 0.32 + 0.3 * r() : 2,
      pace = (H * long) / parts,
      path = [];
    for (let q = 0; q <= parts; q++) {
      const t = q / parts;
      // The fingertip lands flat, then only its edge and the nail drag.
      const pad = 1 + 0.14 * (1 - step(0.02, 0.2, t)) - 0.55 * t,
        held = step(0.03, 0.07, Math.abs(t - lost));
      path.push([x, y, half * pad * (0.8 + 0.36 * r()) * (0.1 + 0.9 * held)]);
      a += (bow * (t - 0.35)) / 9 + jerk[q] + (r() - 0.5) * 0.05;
      a += (Math.PI / 2 + (fx - 0.5) * 0.35 - a) * 0.12;
      x += Math.cos(a) * pace;
      y += Math.sin(a) * pace;
    }
    const track = tracks(s, [path], load * weight, seed + k * 40);
    for (let i = 0; i < s.n; i++) film[i] = Math.max(film[i], track[i]);
  });
  return blood(s, film, { seed, dry: crust(s, seed) });
}

// Someone walked away barefoot, up the cell, leaving less at every step.
export function steps(s, r, { count = 4, seed }) {
  const W = s.metres * 1000,
    H = s.h / s.mm;
  const film = s.field();
  const streak = s.fbm(5, {
    octaves: 2,
    seed: seed + 6,
    stretch: [1, 30],
    gain: 0.7,
  });
  for (let k = 0; k < count; k++) {
    const left = k % 2 === 0;
    const y = H * (1 - (k + 0.5) / count) + (r() - 0.5) * 40,
      x = W / 2 + (left ? -1 : 1) * (82 + 22 * r()),
      angle = (left ? -1 : 1) * (0.1 + 0.12 * r());
    const { depth, press } = shape(s, "foot", x, y, angle, { mirror: left });
    const print = contact(s, depth, press, 1.2 - 0.23 * k, seed + k * 20);
    for (let i = 0; i < s.n; i++) film[i] = Math.max(film[i], print[i]);
    if (k !== 1) continue;
    // The bad leg drags its toes before it lands.
    const { w, h, mm } = s,
      long = Math.round(150 * mm);
    for (let q = 3; q < long; q += 3)
      for (let py = 0; py < Math.min(h - q, (y - 40) * mm); py++)
        for (let px = 0; px < w; px++) {
          if (depth[py * w + px] < 1.5) continue;
          const i = (py + q) * w + px,
            t = 0.75 * (1 - q / long) + 0.45 * streak[i] - 0.3;
          if (t > 0) film[i] = Math.max(film[i], Math.min(0.4, 0.34 * t));
        }
  }
  return blood(s, film, { seed, dry: crust(s, seed) });
}
