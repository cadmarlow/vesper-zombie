// Carved limestone without joints: it dresses piers, ribs, statues and tombs.
import { clamp, hash, mix, random, step } from "../sheet.mjs";
import { patchwork, scan } from "../scan.mjs";

export const metres = 1.6;

export default async function limestone(s) {
  const { mm, w } = s,
    wide = metres * 1000,
    r = random(17);
  const skin = patchwork(s, await scan("plaster"), {
    scale: 1.15,
    patch: 210,
    even: 110,
    seed: 3,
  });
  const sand = patchwork(s, await scan("concrete"), {
    scale: 0.8,
    patch: 130,
    crop: [0, 0, 1024, 730],
    seed: 5,
  });
  const crust = patchwork(s, await scan("plaster"), {
    scale: 2.6,
    patch: 380,
    even: 200,
    seed: 12,
  });
  const wave = s.fbm(300, { octaves: 6, seed: 21 }),
    mid = s.fbm(80, { octaves: 6, seed: 22, gain: 0.55 }),
    rag = s.fbm(16, { octaves: 5, seed: 23, gain: 0.6 }),
    fine = s.fbm(4, { octaves: 3, seed: 24, gain: 0.7 });

  // Tooling: the mason dressed the face patch by patch, each with its own
  // stroke. Weather has eaten most of it.
  const face = s.cells(150, {
    seed: 31,
    jitter: 0.9,
    warp: [mid.map((v) => v * 26 * mm), rag.map((v) => v * 9 * mm)],
  });
  const tool = s.field((i, x, y) => {
    const k = face.id[i],
      a = 0.5 + (hash(k, 1) - 0.5) * 1.5,
      pitch = 5 + 3.5 * hash(k, 2);
    // Integer turns around the sheet keep the strokes seamless.
    const cu = Math.round((Math.cos(a) * wide) / pitch),
      cv = Math.round((Math.sin(a) * wide) / pitch);
    const t =
      (x / w) * cu + (y / s.h) * cv + mid[i] * 0.5 + rag[i] * 0.16 + hash(k, 3);
    const f = t - Math.floor(t);
    return (f < 0.7 ? f / 0.7 : (1 - f) / 0.3) * step(0, 14, face.edge[i]);
  });
  const broken = s.fbm(34, { octaves: 4, seed: 32 });
  const kept = s.field(
    (i) =>
      step(-0.15, 0.55, 0.6 * wave[i] + 0.55 * mid[i]) *
      step(-0.45, 0.45, broken[i]) *
      (0.35 + 0.65 * hash(face.id[i], 4)),
  );

  // Pores and pits: three sizes, clustered along the bed of the stone.
  const bed = s.rank(s.fbm(120, { octaves: 5, seed: 41, stretch: [2.6, 1] }));
  const pits = [
    [5, 0.4, 1.5, 0.75, 0.9],
    [12, 0.9, 3.6, 0.5, 1.7],
    [34, 2.2, 8, 0.26, 3],
  ].map(([size, a, b, chance, depth], q) => {
    const c = s.cells(size, { seed: 50 + q, jitter: 1, stretch: [1.25, 1] });
    return s.field((i) => {
      const k = c.id[i];
      if (hash(k, 5) > chance * (0.12 + 1.5 * step(0.45, 0.95, bed[i]) ** 1.5))
        return 0;
      const R = mix(a, b, hash(k, 6) ** 2) * (1 + 1.1 * rag[i]);
      return R > 0
        ? depth *
            (0.4 + 0.6 * hash(k, 7)) *
            (1 - step(0.35, 1.05, c.near[i] / R))
        : 0;
    });
  });

  // Knocked-off spots: shallow shells with a sharp rim and fresh stone inside.
  const knocks = [];
  for (let k = 0; k < 26; k++) {
    const size = 7 + 34 * r() ** 2.4,
      a = r() * 6.28,
      x = r() * wide,
      y = r() * wide;
    knocks.push([
      [x, y, size],
      [
        x + Math.cos(a) * size,
        y + Math.sin(a) * size,
        size * (0.35 + 0.5 * r()),
      ],
    ]);
  }
  const bite = s.strokes(knocks, 24);
  const shell = s.field((i) => bite.d[i] + mid[i] * 9 + rag[i] * 3.5);

  // Scaling: the hardened skin comes off in sheets over powdery stone.
  const loose = s.rank(
    s.field(
      (i) => 0.9 * mid[i] - 0.7 * broken[i] + 0.4 * bed[i] + 0.22 * rag[i],
    ),
  );
  const bare = s.field((i) => step(0.845, 0.857, loose[i]));

  // Soot crust: rain washed it off the open parts, it stays in runs below.
  const drip = s.field((i) => (mid[i] > 0.3 ? clamp((mid[i] - 0.3) * 4) : 0));
  const runs = s.blur(
    s.drain(drip, 300, { seed: 61, wander: 0.45, size: 130 }),
    2,
  );
  const flow = s.fbm(150, { octaves: 6, seed: 62, stretch: [0.6, 2.2] });
  const even = s.blur(flow, 220);
  const soot = s.rank(
    s.field(
      (i) =>
        0.55 * runs[i] +
        flow[i] -
        0.8 * even[i] +
        0.9 * (1 - crust.l[i]) +
        0.22 * rag[i],
    ),
  );
  // A grey veil only: black runs would repeat on every wall of the abbey, the
  // marks laid over it bring them where water really runs.
  const black = s.field(
    (i) => 0.36 * step(0.15, 0.98, soot[i]) + 0.2 * step(0.9, 1, soot[i]),
  );
  const specks = s.cells(9, { seed: 64, jitter: 1 });
  const damp = s.rank(
    s.field(
      (i) => wave[i] * 0.6 + 0.6 * flow[i] - 0.3 * mid[i] + 0.25 * rag[i],
    ),
  );

  // Lichen: thin round crusts that merge, paler at the growing edge.
  const colony = s.cells(58, { seed: 71, jitter: 1 });
  const lichen = s.field((i) => {
    const k = colony.id[i];
    if (hash(k, 1) > 0.5 * step(-0.2, 0.7, wave[i] - 0.5 * mid[i])) return 0;
    const R = 5 + 21 * hash(k, 2) ** 1.6,
      q = colony.near[i] + rag[i] * 3.4 + mid[i] * 5;
    const inside = 1 - step(R - 1.6, R + 0.5, q);
    return (
      inside *
      (0.45 + 0.55 * step(R * 0.35, R * 0.95, q)) *
      step(-0.6, 0.35, rag[i] + fine[i] * 0.8 + 0.35)
    );
  });

  const height = s.field(),
    rough = s.field(),
    color = [s.field(), s.field(), s.field()];
  const stone = [0.315, 0.285, 0.232],
    fresh = [0.42, 0.385, 0.315],
    pale = [0.47, 0.475, 0.385],
    ochre = [0.33, 0.255, 0.14];
  for (let i = 0; i < s.n; i++) {
    const l = skin.l[i],
      g = sand.l[i];
    const pit = Math.max(pits[0][i], pits[1][i], pits[2][i]);
    const chip = 1 - step(-0.6, 0.6, shell[i]);
    const deep =
      chip * (1.2 + Math.min(5, Math.max(0, -shell[i]) * 0.28)) +
      bare[i] * (1.5 + 0.8 * rag[i] + 1.2 * (loose[i] - 0.85) * 6);
    const dot =
      hash(specks.id[i], 1) < 0.3 * step(0, 0.6, wave[i] + mid[i])
        ? 1 - step(0.5, 1.6 + 1.4 * hash(specks.id[i], 2), specks.near[i])
        : 0;
    height[i] =
      wave[i] * 2.6 +
      mid[i] * 1.5 +
      rag[i] * 0.55 +
      fine[i] * (0.16 + 0.14 * bare[i]) +
      skin.height[i] * 1.8 +
      sand.height[i] * 0.3 +
      tool[i] * kept[i] * 1.05 * (1 - Math.max(chip, bare[i])) -
      pit * (1 - 0.4 * chip) -
      deep +
      lichen[i] * 0.45 +
      black[i] * 0.2 * (1 + fine[i]);
    const hollow = clamp(pit * 0.45);
    const wet = step(0.55, 1, damp[i]);
    const vein = step(0.45, 0.9, bed[i]);
    for (let c = 0; c < 3; c++) {
      const chroma = mix(l, [skin.r, skin.g, skin.b][c][i], 0.65);
      let v = mix(stone[c], ochre[c], 0.3 * vein * step(-0.2, 0.6, mid[i]));
      v = mix(v, fresh[c], Math.max(chip * 0.75, bare[i] * 0.5));
      v *=
        (0.42 + 0.58 * chroma) *
        (0.62 + 0.38 * g) *
        (1 + 0.1 * fine[i] + 0.07 * mid[i]);
      v *= (1 + 0.12 * (tool[i] - 0.5) * kept[i]) * (1 - 0.6 * dot);
      v *= 1 - 0.55 * hollow;
      v *= mix(
        1,
        [0.2, 0.198, 0.195][c],
        black[i] *
          (1 - 0.75 * Math.max(chip, bare[i])) *
          (0.75 + 0.5 * (1.2 - l)),
      );
      v = mix(v, pale[c] * (0.6 + 0.4 * g), lichen[i] * 0.72);
      v *= mix(1, [0.79, 0.775, 0.74][c], wet);
      color[c][i] = v;
    }
    rough[i] =
      0.9 -
      0.06 * chip +
      0.05 * fine[i] -
      0.05 * black[i] -
      0.27 * wet * (1 - lichen[i]) +
      0.05 * hollow;
  }
  return { color, height, rough, reach: 22, strength: 1.15 };
}
