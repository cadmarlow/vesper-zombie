// Things that lie on the ground: each stamp is drawn in its own frame.
import { clamp, hash, step } from "./sheet.mjs";

// Visit the pixels around (x, y): fn(index, u, v) with u, v in mm along and
// across the stamp's axis.
export function stamp(s, x, y, angle, reach, fn) {
  const { w, h, mm } = s,
    c = Math.cos(angle),
    n = Math.sin(angle);
  const r = Math.ceil(reach * mm),
    cx = Math.round(x * mm),
    cy = Math.round(y * mm);
  for (let dy = -r; dy <= r; dy++) {
    if (s.open && (cy + dy < 0 || cy + dy >= h)) continue;
    const row = (((cy + dy) % h) + h) % h;
    for (let dx = -r; dx <= r; dx++) {
      if (s.open && (cx + dx < 0 || cx + dx >= w)) continue;
      const px = (cx + dx) / mm - x,
        py = (cy + dy) / mm - y;
      fn(
        row * w + ((((cx + dx) % w) + w) % w),
        px * c + py * n,
        py * c - px * n,
      );
    }
  }
}

// Dead leaf: toothed outline, midrib, side veins, curled and partly rotted.
// Returns null outside, else { z: lift in mm, tone, vein, edge }.
export function leaf(u, v, k, length) {
  const t = u / length + 0.5; // 0 at the stalk, 1 at the tip
  if (t < -0.22 || t > 1) return null;
  const bow = (hash(k, 1) - 0.5) * 0.5 * length * (t - 0.5) ** 2;
  const y = v - bow;
  if (t < 0)
    return Math.abs(y) < 0.9 ? { z: 1, tone: 0.55, vein: 1, edge: 0.5 } : null;
  const plump = 0.26 + 0.16 * hash(k, 2),
    belly = 0.75 + 0.5 * hash(k, 3);
  const outline = length * plump * Math.sin(Math.PI * t ** belly) ** 0.85;
  const lobes =
    1 +
    (0.05 + 0.2 * hash(k, 4) ** 2) *
      Math.sin(t * (18 + 16 * hash(k, 5)) + Math.sign(y) * 0.8);
  const half = outline * lobes,
    a = Math.abs(y);
  if (a > half) return null;
  const q = a / Math.max(0.5, half);
  const side = (t * 9 - (a / length) * 7.5) % 1;
  const vein = Math.max(
    1 - step(0.4, 1.1, a),
    0.6 * (1 - step(0.03, 0.12, Math.abs(side - 0.5) - 0.02)),
  );
  const curl =
    1.4 + 6 * hash(k, 6) * q * q + 5 * (hash(k, 7) - 0.3) * (2 * t - 1) ** 2;
  return {
    z: Math.max(0.5, curl) + 0.35 * vein,
    tone: 0.85 + 0.3 * (1 - q),
    vein,
    edge: half - a,
  };
}

// Boot sole, 300 mm long: depth of the print 0..1 with its lugs, null outside.
export function sole(u, v, left) {
  const y = left ? -v : v,
    t = u / 300 + 0.5; // 0 heel, 1 toe
  if (t < 0 || t > 1) return null;
  const mid = 5 * Math.sin((t - 0.25) * Math.PI);
  const half =
    t < 0.3
      ? 33 * Math.sqrt(clamp(1 - ((0.3 - t) / 0.3) ** 2.6)) + 1
      : t < 0.62
        ? 34 -
          5 * Math.sin(((t - 0.3) / 0.32) * Math.PI) +
          14 * step(0.42, 0.62, t)
        : 48 * Math.sqrt(clamp(1 - ((t - 0.62) / 0.38) ** 2.4));
  const e = half - Math.abs(y - mid);
  if (e < 0) return null;
  const arch = step(0.3, 0.34, t) * (1 - step(0.4, 0.46, t));
  const bar = Math.abs((((t * 300) / 15) % 1) - 0.5) * 2,
    lug =
      step(0.25, 0.5, bar) * step(1.5, 4, Math.abs(y - mid) - 0) +
      (1 - step(3, 5, e));
  return { depth: 1 - 0.75 * arch, lug: clamp(lug) * (1 - arch), edge: e };
}
