// Liquid that soaked in, dried and came back. The dirt it carried stays where
// the edge stood: a stain is a stack of tide lines around a paler heart.
import { hash, step } from "./sheet.mjs";
import { stamp } from "./stamps.mjs";

// spots: [x, y, radius, rings, strength] in millimetres. `bend` displaces the
// outline (mm, for a spot of 120 mm), `width` is the thickness of a tide line,
// `clip(i, spot)` may keep a spot inside its panel.
export function tides(s, spots, { bend, width = 2.4, clip = null }) {
  const soak = s.field(),
    rim = s.field();
  spots.forEach((spot, n) => {
    const [x, y, size, rings, strength] = spot,
      give = Math.min(1.3, size / 120) * (0.7 + 0.5 * hash(n, 1));
    // Several splashes that ran together, each with its own uneven outline.
    const lobes = Array.from(
      { length: 2 + Math.floor(hash(n, 4) * 3) },
      (_, k) => {
        const a = hash(n, 60 + k) * 6.28,
          far = k ? size * (0.3 + 0.55 * hash(n, 70 + k)) : 0;
        return [
          Math.cos(a) * far,
          Math.sin(a) * far,
          k ? 0.35 + 0.5 * hash(n, 80 + k) : 0.85,
          ...[0, 1, 2, 3].map((q) => hash(n, 90 + k * 8 + q) * 6.28),
        ];
      },
    );
    stamp(s, x, y, 0, size * 2, (i, u, v) => {
      if (clip && !clip(i, spot)) return;
      let d = Infinity;
      for (const [lu, lv, share, p2, p3, p5, p8] of lobes) {
        const a = Math.atan2(v - lv, u - lu);
        const wild =
          1 +
          0.17 * Math.sin(2 * a + p2) +
          0.12 * Math.sin(3 * a + p3) +
          0.07 * Math.sin(5 * a + p5) +
          0.04 * Math.sin(8 * a + p8);
        // Smooth union: the necks between splashes are filled.
        const own = Math.hypot(u - lu, v - lv) * wild + size * (1 - share);
        const h = Math.max(0, size * 0.22 - Math.abs(d - own)) / (size * 0.22);
        d = Math.min(d, own) - (d === Infinity ? 0 : h * h * size * 0.055);
      }
      d += bend[i] * give;
      let shift = 0;
      for (let q = 0; q < rings; q++) {
        const edge = size * (1 - shift);
        shift += 0.09 + 0.2 * hash(n, 5 + q);
        const o = d - edge + width;
        const within = 1 - step(-width * 0.5, width * 0.9, o);
        soak[i] +=
          within *
          strength *
          (0.4 + 0.45 * hash(n, 30 + q)) *
          (0.55 + 0.45 * Math.exp(Math.min(0, o) / (6 + size * 0.12)));
        const line =
          Math.exp(-((o / (width * (0.6 + 0.8 * hash(n, 50 + q)))) ** 2)) +
          (o < 0 ? 0.3 * Math.exp(o / (width * 4)) : 0);
        rim[i] = Math.max(
          rim[i],
          line * strength * (0.35 + 0.8 * hash(n, 40 + q)),
        );
      }
    });
  });
  return { soak, rim };
}

// Evenly spread places with random sizes, so no corner of the tile stands out.
export function spread(
  s,
  r,
  count,
  [small, large],
  { rings = 3, power = 2 } = {},
) {
  const wide = s.metres * 1000,
    side = Math.ceil(Math.sqrt(count));
  return Array.from({ length: count }, (_, k) => {
    const size = small + (large - small) * r() ** power;
    return [
      ((k % side) + r()) * (wide / side),
      (Math.floor(k / side) + r()) * (wide / side),
      size,
      size < 30 ? 1 : 1 + Math.floor(r() * rings),
      0.35 + 0.65 * r(),
    ];
  });
}
