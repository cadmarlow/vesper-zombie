// Words painted with a finger. Every letter is a set of hand strokes, no font:
// polylines in a box one unit high, y downwards; a leading "~" bends them.
import { hash, mix, step } from "../sheet.mjs";
import { blood, run, runs } from "./film.mjs";

const LETTERS = {
  A: [
    0.62,
    [
      [0.5, 0],
      [0, 1],
    ],
    [
      [0.48, 0.02],
      [1, 1],
    ],
    [
      [0.16, 0.66],
      [0.86, 0.62],
    ],
  ],
  C: [
    0.58,
    [
      "~",
      [0.95, 0.17],
      [0.62, 0],
      [0.2, 0.14],
      [0, 0.5],
      [0.2, 0.88],
      [0.62, 1],
      [0.97, 0.84],
    ],
  ],
  D: [
    0.58,
    [
      [0.02, 0],
      [0, 1],
    ],
    [
      "~",
      [0, 0.01],
      [0.55, 0.06],
      [0.95, 0.38],
      [0.88, 0.74],
      [0.5, 0.97],
      [0, 1],
    ],
  ],
  E: [
    0.5,
    [
      [0.02, 0],
      [0, 1],
    ],
    [
      [0, 0.02],
      [0.9, 0],
    ],
    [
      [0, 0.49],
      [0.7, 0.46],
    ],
    [
      [0, 1],
      [0.95, 0.98],
    ],
  ],
  I: [
    0.07,
    [
      [0.5, 0],
      [0.4, 1],
    ],
  ],
  L: [
    0.48,
    [
      [0.04, 0],
      [0, 0.98],
      [0.9, 0.99],
    ],
  ],
  M: [
    0.8,
    [
      [0.07, 0],
      [0, 1],
    ],
    [
      [0.07, 0.01],
      [0.5, 0.62],
      [0.93, 0],
    ],
    [
      [0.93, 0],
      [1, 1],
    ],
  ],
  N: [
    0.6,
    [
      [0.03, 0],
      [0, 1],
    ],
    [
      [0.03, 0.01],
      [0.92, 0.99],
    ],
    [
      [0.95, 0],
      [0.92, 1],
    ],
  ],
  O: [
    0.62,
    [
      "~",
      [0.52, 0],
      [0.13, 0.17],
      [0, 0.55],
      [0.2, 0.92],
      [0.55, 1],
      [0.91, 0.76],
      [0.98, 0.36],
      [0.76, 0.07],
      [0.42, 0.02],
    ],
  ],
  P: [
    0.54,
    [
      [0.03, 0],
      [0, 1],
    ],
    ["~", [0, 0.03], [0.6, 0], [0.92, 0.23], [0.64, 0.49], [0.02, 0.55]],
  ],
  R: [
    0.56,
    [
      [0.03, 0],
      [0, 1],
    ],
    ["~", [0, 0.03], [0.6, 0], [0.9, 0.23], [0.62, 0.48], [0.02, 0.53]],
    [
      [0.34, 0.52],
      [0.95, 1],
    ],
  ],
  S: [
    0.54,
    [
      "~",
      [0.88, 0.13],
      [0.5, 0],
      [0.12, 0.14],
      [0.14, 0.38],
      [0.52, 0.5],
      [0.87, 0.66],
      [0.82, 0.9],
      [0.44, 1],
      [0.01, 0.86],
    ],
  ],
  T: [
    0.56,
    [
      [0, 0.03],
      [1, 0],
    ],
    [
      [0.5, 0.01],
      [0.47, 1],
    ],
  ],
  U: [
    0.58,
    [
      "~",
      [0, 0],
      [0.02, 0.6],
      [0.2, 0.95],
      [0.52, 1],
      [0.82, 0.88],
      [0.94, 0.5],
      [0.95, 0],
    ],
  ],
  V: [
    0.6,
    [
      [0, 0],
      [0.47, 1],
    ],
    [
      [0.47, 1],
      [0.97, 0],
    ],
  ],
  X: [
    0.56,
    [
      [0, 0],
      [1, 1],
    ],
    [
      [0.95, 0],
      [0.03, 1],
    ],
  ],
  Z: [
    0.56,
    [
      [0.02, 0.02],
      [0.93, 0],
      [0.04, 0.99],
      [0.98, 0.97],
    ],
  ],
  1: [
    0.24,
    [
      [0, 0.22],
      [0.8, 0],
      [0.72, 1],
    ],
  ],
  3: [
    0.52,
    ["~", [0.05, 0.12], [0.42, 0], [0.84, 0.18], [0.64, 0.42], [0.3, 0.48]],
    ["~", [0.3, 0.48], [0.8, 0.6], [0.9, 0.84], [0.45, 1], [0, 0.87]],
  ],
  "'": [
    0.08,
    [
      [0.6, -0.02],
      [0.2, 0.2],
    ],
  ],
  "-": [
    0.34,
    [
      [0, 0.53],
      [1, 0.49],
    ],
  ],
};
const ACCENTS = {
  "\u0300": [
    [0.3, -0.3],
    [0.62, -0.15],
  ],
  "\u0301": [
    [0.68, -0.32],
    [0.36, -0.15],
  ],
};

const bend = (points) => {
  const path = [];
  const at = (i) => points[Math.max(0, Math.min(points.length - 1, i))];
  for (let i = 0; i + 1 < points.length; i++)
    for (let q = 0; q < 6; q++) {
      const t = q / 6,
        [a, b, c, d] = [at(i - 1), at(i), at(i + 1), at(i + 2)];
      path.push(
        [0, 1].map(
          (k) =>
            0.5 *
            (2 * b[k] +
              (c[k] - a[k]) * t +
              (2 * a[k] - 5 * b[k] + 4 * c[k] - d[k]) * t * t +
              (3 * b[k] - a[k] - 3 * c[k] + d[k]) * t ** 3),
        ),
      );
    }
  path.push(points.at(-1));
  return path;
};

// Line spacing, in letter heights: an accent has to stay with its own letter.
const PITCH = 1.52;

// Strokes of the whole text in millimetres, fitted to the width of the cell.
function trace(s, r, lines, { finger, room }) {
  const W = s.metres * 1000,
    H = s.h / s.mm;
  const strokes = [];
  const tall = (H * room) / (1.12 + PITCH * (lines.length - 1));
  lines.forEach((line, row) => {
    const glyphs = [];
    for (const char of line.normalize("NFD")) {
      if (ACCENTS[char]) glyphs.at(-1).accent = ACCENTS[char];
      else glyphs.push({ char, shape: LETTERS[char] });
    }
    // Hands start wide and cramp near the end.
    let x = 0;
    for (const [k, g] of glyphs.entries()) {
      g.size = (1 - (0.14 * k) / glyphs.length) * (0.9 + 0.2 * r());
      g.x = x;
      x +=
        g.char === " "
          ? 0.36
          : (g.shape[0] * (0.92 + 0.18 * r()) + 0.2 + 0.07 * r()) * g.size;
    }
    const fit = Math.min(tall, (W * 0.9) / x),
      left = (W - x * fit) * (0.35 + 0.3 * r()),
      slope = (r() - 0.42) * 0.045;
    let base =
      H * (0.5 - room / 2) + tall * (0.12 + row * PITCH) + (tall - fit) * 0.5;
    for (const g of glyphs) {
      base += (r() - 0.5) * 0.045 * fit;
      if (!g.shape) continue;
      const tilt = (r() - 0.5) * 0.15,
        size = fit * g.size,
        ox = left + g.x * fit,
        oy = base + slope * g.x * fit + (fit - size) * r();
      for (const stroke of [
        ...g.shape.slice(1),
        ...(g.accent ? [g.accent] : []),
      ]) {
        const bent = stroke[0] === "~",
          raw = (bent ? stroke.slice(1) : stroke).map(([u, v]) => [
            u + (r() - 0.5) * 0.09,
            v + (r() - 0.5) * 0.06,
          ]);
        const points = bent ? bend(raw) : raw,
          path = [];
        let sway = 0,
          wide = 1;
        for (let i = 0; i + 1 < points.length || i === 0; i++) {
          const [ax, ay] = points[i],
            [bx, by] = points[i + 1];
          const parts = Math.max(
            1,
            Math.round(
              (Math.hypot((bx - ax) * g.shape[0], by - ay) * size) / 7,
            ),
          );
          for (let q = i ? 1 : 0; q <= parts; q++) {
            const t = q / parts,
              u = mix(ax, bx, t) * g.shape[0],
              v = mix(ay, by, t);
            // The arm shakes a little, at the scale of a few centimetres.
            sway = sway * 0.86 + (r() - 0.5) * 0.9;
            wide = mix(wide, 0.74 + 0.5 * r(), 0.24);
            path.push([
              ox + (u - (v - 0.5) * tilt) * size + sway,
              oy + v * size + sway * 0.6,
              finger * wide,
            ]);
          }
        }
        strokes.push(path);
      }
    }
  });
  return strokes;
}

export function text(
  s,
  r,
  { lines, hand = "blood", finger = 8, room = 0.62, drips = 1, seed },
) {
  const strokes = trace(s, r, lines, { finger, room });
  const mid = s.fbm(28, { octaves: 5, seed: seed + 2, gain: 0.55 }),
    fine = s.fbm(4, { octaves: 3, seed: seed + 3, gain: 0.65 }),
    lap = s.fbm(60, { octaves: 3, seed: seed + 4 });
  const H = s.h / s.mm;
  const film = s.field();
  const lay = s.strokes(strokes, 2);
  // A finger is dipped again every few strokes, before it writes nothing.
  let left = 1;
  const load = strokes.map((path) => {
    const spent = path.length * 0.008 * (0.7 + 0.6 * r());
    if (left - spent < 0.45 || r() < 0.14) left = 0.88 + 0.24 * r();
    const now = left;
    left -= spent;
    return now;
  });
  if (hand === "charcoal") {
    // A burnt stick only marks what stands out of the wall.
    const tooth = s.fbm(3, { octaves: 3, seed: seed + 5, gain: 0.75 }),
      alpha = s.field();
    for (let i = 0; i < s.n; i++) {
      const d = lay.d[i] + 1.1 * fine[i] + 0.7 * mid[i];
      if (d > 3) continue;
      const side = Math.abs(lay.s[i]),
        press =
          (0.62 + 0.35 * load[lay.k[i]]) * (1 - 0.35 * side ** 3) +
          0.24 * mid[i];
      const mark =
        (1 - step(-1.2, 0.7, d)) *
        step(-0.32, 0.42, press - 0.52 + 0.5 * tooth[i]);
      const dust =
        0.22 * Math.exp(-Math.max(0, d) / 1.6) * step(-0.2, 0.7, mid[i]);
      alpha[i] = Math.max(mark * 0.95, dust);
    }
    return {
      color: [0.0165, 0.0155, 0.015].map((v) =>
        s.field((i) => v * (1 + 0.25 * fine[i])),
      ),
      alpha,
      rough: s.field(0.96),
      height: s.field((i) => alpha[i] * 0.15 * (1 + tooth[i])),
    };
  }
  for (let i = 0; i < s.n; i++) {
    const d = lay.d[i] + 0.7 * fine[i] + 0.5 * mid[i];
    if (d > 0.7) continue;
    const k = lay.k[i],
      t = lay.t[i],
      full = load[k] * (1.08 - 0.36 * t);
    // Ridges of the fingertip: hair streaks that follow the stroke.
    const q = (lay.s[i] + 1) * 3.6 + k * 17,
      n = Math.floor(q),
      hair = mix(hash(n, seed), hash(n + 1, seed), step(0, 1, q - n));
    const cover = step(
      0.02,
      0.3,
      full - 0.3 + 0.5 * (hair - 0.5) + 0.26 * mid[i] + 0.16 * fine[i],
    );
    const side = Math.abs(lay.s[i]) ** 4;
    const start = 1 - step(0, 0.06, t);
    film[i] =
      (1 - step(-0.7, 0.6, d)) *
      cover *
      Math.max(
        0.04,
        full * (0.2 + 0.3 * hair + 0.36 * side + 0.16 * lap[i]) +
          0.34 * start * load[k],
      );
  }
  // It ran where there was too much: from the low ends of loaded strokes.
  const falls = [];
  strokes.forEach((path, k) => {
    if (r() > 0.5 * drips * load[k]) return;
    for (let q = 0; q < 1 + 1.6 * r(); q++) {
      const [x, y] = path.reduce((a, b) => (b[1] + 14 * r() > a[1] ? b : a));
      const far = Math.min(H * 0.95 - y, 18 + H * 0.42 * r() ** 2.2);
      if (far > 12)
        falls.push(
          run(r, x + (r() - 0.5) * finger, y, far, 1 + 1.4 * r() ** 2),
        );
    }
  });
  if (falls.length) {
    const line = runs(s, falls, 0.95);
    for (let i = 0; i < s.n; i++) if (line[i] > film[i]) film[i] = line[i];
  }
  return blood(s, film, { seed, dry: s.field((i) => 0.42 + 0.4 * mid[i]) });
}
