// Graveyard ground: churned wet earth, puddles, dead leaves, stones, prints.
import { clamp, hash, mix, random, step } from "../sheet.mjs";
import { patchwork, scan } from "../scan.mjs";
import { leaf, sole, stamp } from "../stamps.mjs";
import { facets } from "../stones.mjs";

export const metres = 2;

export default async function mud(s) {
  const { mm } = s,
    wide = metres * 1000,
    r = random(23);
  const soil = patchwork(s, await scan("concrete"), {
    scale: 1.5,
    patch: 230,
    crop: [0, 0, 1024, 730],
    seed: 3,
  });
  const film = patchwork(s, await scan("plaster"), {
    scale: 2.2,
    patch: 330,
    even: 140,
    seed: 4,
  });
  const wave = s.fbm(430, { octaves: 5, seed: 5 }),
    even = s.blur(wave, 330),
    mid = s.fbm(130, { octaves: 6, seed: 6, gain: 0.55 }),
    rag = s.fbm(26, { octaves: 5, seed: 7, gain: 0.62 }),
    fine = s.fbm(6, { octaves: 3, seed: 8, gain: 0.75 });

  // Clods: crumbs of three sizes pressed together, softened by the rain.
  const clods = [
    [62, 15, 0.42],
    [27, 7, 0.42],
    [11, 2.6, 0.5],
  ].map(([size, tall, chance], q) => {
    const c = s.cells(size, {
      seed: 20 + q,
      jitter: 1,
      warp: [
        rag.map((v) => v * size * 0.32 * mm),
        fine.map((v, i) => (v * 0.5 + mid[i]) * size * 0.32 * mm),
      ],
    });
    return s.field((i) => {
      const k = c.id[i];
      if (hash(k, 1) > chance) return 0;
      const d = 1 - clamp(c.edge[i] / (size * 0.42));
      return (1 - d * d) * tall * (0.3 + 0.7 * hash(k, 2));
    });
  });
  const churned = s.field((i) => step(-0.5, 0.45, mid[i] + 0.5 * wave[i]));
  const height = s.field(
    (i) =>
      (wave[i] - even[i] * 0.8) * 26 +
      mid[i] * 15 +
      rag[i] * 2 +
      fine[i] * 0.22 +
      soil.height[i] * 0.5 +
      (clods[0][i] + clods[1][i]) * churned[i] +
      clods[2][i] * churned[i],
  );

  // Boot prints, older ones half closed again.
  const trodden = s.field();
  for (let k = 0; k < 13; k++) {
    const x = r() * wide,
      y = r() * wide,
      a = r() * 6.28,
      age = 0.35 + 0.65 * r(),
      left = r() < 0.5;
    const floor = s.at(s.blur(height, 45), x * mm, y * mm);
    stamp(s, x, y, a, 185, (i, u, v) => {
      const p = sole(u, v, left);
      if (p) {
        const keep = step(0, 7, p.edge);
        const bottom =
          floor - 15 * age * p.depth + p.lug * 5.5 * age + rag[i] * 1.2;
        height[i] = mix(
          height[i],
          bottom + (height[i] - floor) * 0.12,
          keep * (0.45 + 0.55 * age),
        );
        trodden[i] = Math.max(trodden[i], keep * age);
      } else {
        // Mud squeezed out around the sole.
        const d = Math.max(Math.abs(u) - 150, Math.abs(v) - 44, 0);
        if (d < 26)
          height[i] +=
            5 * age * Math.exp(-((d - 8) ** 2) / 90) * (0.6 + rag[i]);
      }
    });
  }

  // Colours are laid down in the order things fell on the ground.
  const color = [s.field(), s.field(), s.field()],
    rough = s.field();
  const earth = [0.078, 0.0585, 0.041],
    clay = [0.128, 0.102, 0.072];
  const low = s.blur(height, 60);
  for (let i = 0; i < s.n; i++) {
    const l = soil.l[i],
      dry = step(
        -0.4,
        0.8,
        (height[i] - low[i]) / 12 + 0.4 * mid[i] + 0.3 * rag[i],
      );
    for (let c = 0; c < 3; c++) {
      const chroma =
        mix(l, [soil.r, soil.g, soil.b][c][i], 0.7) * (0.55 + 0.45 * film.l[i]);
      color[c][i] =
        mix(earth[c], clay[c], dry * 0.5) *
        (0.3 + 0.7 * chroma) *
        (1 + 0.16 * fine[i]);
    }
    // It rained: only the crests of the clods have begun to dry.
    rough[i] =
      0.4 +
      0.4 * dry +
      0.06 * fine[i] +
      0.06 * rag[i] -
      0.1 * trodden[i] * (1 - dry);
  }

  const lay = (i, z, rgb, q, sink = 0) => {
    height[i] = Math.max(height[i] * sink + z, z);
    for (let c = 0; c < 3; c++) color[c][i] = rgb[c];
    rough[i] = q;
  };
  // Stones, half sunk.
  const rocks = [
    [0.21, 0.19, 0.155],
    [0.15, 0.14, 0.125],
    [0.25, 0.215, 0.165],
    [0.11, 0.105, 0.098],
  ];
  for (let k = 0; k < 520; k++) {
    const size = 2 + 22 * r() ** 4,
      squash = 0.5 + 0.45 * r(),
      x = r() * wide,
      y = r() * wide;
    const base = s.at(low, x * mm, y * mm),
      tone = rocks[Math.floor(r() * 4)],
      light = 0.7 + 0.5 * r();
    stamp(s, x, y, r() * 6.28, size * 1.5 + 2, (i, u, v) => {
      // Between a disc and a box, chipped: pebbles are never balls.
      const a = Math.abs(u / size),
        b = Math.abs(v / (size * squash));
      const d =
        (a ** 3 + b ** 3) ** (1 / 3) * (1 + 0.42 * rag[i] + 0.25 * mid[i]);
      if (d > 1) return;
      const crown = Math.min(1, (1 - d) * 3.4) ** 0.6;
      const z =
        base +
        size * (0.34 * crown - 0.1) +
        facets(k, u, v, size, 0.3, 60) +
        rag[i] * 0.5;
      if (z < height[i]) return;
      const l =
        (0.45 + 0.55 * film.l[i]) *
        light *
        (0.6 + 0.4 * soil.l[i]) *
        mix(0.45, 1, step(0, 5, z - low[i]));
      lay(
        i,
        z,
        tone.map((c) => c * l),
        0.62 + 0.15 * fine[i],
      );
    });
  }
  // Twigs and roots.
  const twigs = [];
  for (let k = 0; k < 40; k++) {
    let x = r() * wide,
      y = r() * wide,
      a = r() * 6.28;
    const long = 40 + 210 * r() ** 2,
      size = 0.9 + 2.6 * r() ** 2,
      path = [];
    for (let q = 0; q <= 9; q++) {
      path.push([x, y, size * (1 - 0.06 * q)]);
      a += (r() - 0.5) * 0.55;
      x += (Math.cos(a) * long) / 9;
      y += (Math.sin(a) * long) / 9;
    }
    twigs.push(path);
  }
  const twig = s.strokes(twigs, 1);
  for (let i = 0; i < s.n; i++) {
    if (twig.d[i] > 0) continue;
    const z = low[i] + 4 + 3.4 * Math.sqrt(clamp(1 - twig.s[i] ** 2));
    if (z < height[i]) continue;
    const l =
      (0.4 + 0.6 * film.l[i]) *
      (0.8 + 0.4 * hash(twig.k[i], 1)) *
      (1 + 0.3 * rag[i]);
    lay(i, z, [0.085 * l, 0.062 * l, 0.043 * l], 0.78);
  }
  // Dead grass, pressed flat, in tufts.
  const blades = [];
  for (let t = 0; t < 70; t++) {
    const cx = r() * wide,
      cy = r() * wide,
      lean = r() * 6.28,
      count = 4 + Math.floor(r() * 13);
    for (let k = 0; k < count; k++) {
      let x = cx + (r() - 0.5) * 60,
        y = cy + (r() - 0.5) * 60,
        a = lean + (r() - 0.5) * 2.2;
      const long = 45 + 150 * r(),
        path = [],
        turn = (r() - 0.5) * 0.35;
      for (let q = 0; q <= 8; q++) {
        path.push([x, y, (0.75 + 0.7 * r()) * (1 - q / 9.5)]);
        a += turn + (r() - 0.5) * 0.12;
        x += (Math.cos(a) * long) / 8;
        y += (Math.sin(a) * long) / 8;
      }
      blades.push(path);
    }
  }
  const blade = s.strokes(blades, 0.8);
  for (let i = 0; i < s.n; i++) {
    if (blade.d[i] > 0) continue;
    const k = blade.k[i],
      z =
        low[i] +
        5 +
        7 * hash(k, 1) * Math.sin(Math.PI * blade.t[i]) +
        0.8 * (1 - blade.s[i] ** 2);
    if (z < height[i] - 5) continue;
    const l =
      (0.55 + 0.75 * hash(k, 2)) *
      (0.8 + 0.2 * film.l[i]) *
      (1 - 0.35 * Math.abs(blade.s[i]));
    const straw =
      hash(k, 3) < 0.35 ? [0.12, 0.092, 0.052] : [0.265, 0.21, 0.118];
    lay(
      i,
      Math.max(z, height[i] + 0.6),
      straw.map((c) => c * l),
      0.7,
    );
  }
  // Rotten leaves, the last to fall lie on top.
  const browns = [
    [0.062, 0.043, 0.03],
    [0.105, 0.066, 0.04],
    [0.135, 0.086, 0.049],
    [0.165, 0.112, 0.064],
    [0.2, 0.15, 0.088],
  ];
  const bedded = s.blur(height, 16);
  for (let k = 0; k < 300; k++) {
    const x = r() * wide,
      y = r() * wide,
      long = 38 + 62 * r(),
      tone = browns[Math.floor(r() ** 1.5 * 5)],
      light = 0.7 + 0.5 * r(),
      rot = r() * 0.7;
    // A leaf is stiffer than mud: it follows the ground only loosely.
    const base = s.at(low, x * mm, y * mm);
    const buried = r() < 0.45 ? 4 : 0;
    stamp(s, x, y, r() * 6.28, long * 0.75, (i, u, v) => {
      const p = leaf(u, v, k, long);
      if (!p || rag[i] * 0.5 + 0.5 * mid[i] + 0.1 < rot - 0.62) return;
      const z = base * 0.35 + bedded[i] * 0.65 + p.z * 0.55 + 2 - buried;
      if (z < height[i] - (buried ? 0 : 5)) return;
      const spots = 0.72 + 0.28 * step(-0.3, 0.2, rag[i] + 0.4);
      const l =
        light *
        p.tone *
        spots *
        (0.62 + 0.38 * soil.l[i]) *
        mix(1, 0.72, p.vein * 0.8) *
        step(0, 1.6, p.edge + 0.7);
      lay(
        i,
        z,
        tone.map((c) => c * l),
        0.5 + 0.2 * hash(k, 9) + 0.1 * fine[i],
      );
    });
  }

  // Water finds its level: every hollow below it is a still, dark mirror.
  const ground = s.rank(s.blur(height, 4)),
    basin = s.rank(s.field((i) => -(wave[i] - 0.8 * even[i]) - 0.25 * mid[i]));
  const level = s.field((i) => 0.05 + 0.2 * step(0.6, 0.97, basin[i]));
  const water = s.field((i) => step(-0.004, 0.012, level[i] - ground[i]));
  const shore = s.field(
    (
      (near, far) => (i) =>
        clamp(1.5 * near[i] + 1.6 * far[i])
    )(s.blur(water, 7), s.blur(water, 34)),
  );
  for (let i = 0; i < s.n; i++) {
    const wet = shore[i],
      deep = step(0, 0.13, level[i] - ground[i]);
    for (let c = 0; c < 3; c++) {
      const soaked = color[c][i] * mix(1, 0.52, wet);
      color[c][i] = mix(
        soaked,
        mix(soaked * 0.8, [0.032, 0.0255, 0.0175][c], 0.35 + 0.65 * deep),
        water[i],
      );
    }
    rough[i] = mix(mix(rough[i], 0.27, wet * 0.9), 0.055, water[i]);
  }
  // The mirror meets the mud without a step.
  const still = s.blur(height, 45),
    rim = s.blur(height, 4);
  for (let i = 0; i < s.n; i++)
    height[i] = mix(height[i], mix(rim[i], still[i], 0.75), water[i]);
  return { color, height, rough, reach: 40, strength: 1.05 };
}
