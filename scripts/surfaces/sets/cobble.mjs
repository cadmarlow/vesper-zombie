// Cloister paving: worn uneven stones bedded in earth and moss.
import { clamp, hash, mix, step } from "../sheet.mjs";
import { patchwork, scan } from "../scan.mjs";
import { facets, stones } from "../stones.mjs";

export const metres = 2;

export default async function cobble(s) {
  const { mm } = s;
  const wave = s.fbm(400, { octaves: 5, seed: 2 }),
    mid = s.fbm(100, { octaves: 6, seed: 3, gain: 0.55 }),
    rag = s.fbm(20, { octaves: 5, seed: 5, gain: 0.6 }),
    fine = s.fbm(5, { octaves: 3, seed: 6, gain: 0.7 });
  const sway = [11, 12].map((seed) =>
    s.fbm(170, { octaves: 3, seed, gain: 0.42 }),
  );
  // Large slabs split where they broke; small stones fill what was missing.
  const slabs = s.cells(255, {
    seed: 8,
    jitter: 0.82,
    warp: sway.map((f) => f.map((v, i) => (v * 26 + rag[i] * 2) * mm)),
  });
  const bits = s.cells(118, {
    seed: 9,
    jitter: 0.85,
    warp: sway.map((f) => f.map((v, i) => (v * 18 + rag[i] * 2) * mm)),
  });
  const id = new Int32Array(s.n);
  for (let i = 0; i < s.n; i++) {
    const k = slabs.id[i];
    id[i] = hash(k, 1) < 0.42 ? slabs.count + k * bits.count + bits.id[i] : k;
  }
  // Number the pieces without holes.
  const names = new Map();
  for (let i = 0; i < s.n; i++) {
    let k = names.get(id[i]);
    if (k === undefined) names.set(id[i], (k = names.size));
    id[i] = k;
  }
  const gap = s.field((i) => 5.5 + 6 * step(-0.6, 0.8, mid[i]) + 2.6 * rag[i]);
  const flag = stones(s, { id, count: names.size }, { round: 0.5, gap });

  const rock = patchwork(s, await scan("floor"), {
    scale: 1.15,
    patch: 250,
    even: 80,
    seed: 7,
    crop: [100, 378, 286, 292],
    ids: flag,
  });
  const skin = patchwork(s, await scan("plaster"), {
    scale: 1.2,
    patch: 260,
    even: 110,
    seed: 8,
    ids: flag,
  });
  const soil = patchwork(s, await scan("concrete"), {
    scale: 0.9,
    patch: 150,
    crop: [0, 0, 1024, 730],
    seed: 9,
  });
  const veil = patchwork(s, await scan("plaster"), {
    scale: 3,
    patch: 430,
    even: 200,
    seed: 10,
  });
  const pores = s.cells(9, { seed: 51, jitter: 1 }),
    cushion = s.cells(8, { seed: 71, jitter: 1 });
  const loose = s.rank(
    s.field((i) => mid[i] - 0.6 * sway[0][i] + 0.35 * rag[i]),
  );
  const damp = s.rank(
    s.field((i) => wave[i] + 0.4 * mid[i] + 0.5 * (1 - veil.l[i])),
  );

  const height = s.field(),
    rough = s.field(),
    color = [s.field(), s.field(), s.field()];
  const palette = [
    [0.235, 0.21, 0.17],
    [0.2, 0.184, 0.156],
    [0.265, 0.235, 0.185],
    [0.17, 0.16, 0.14],
    [0.22, 0.186, 0.14],
  ];
  for (let i = 0; i < s.n; i++) {
    const k = flag.id[i],
      R = flag.radius[k],
      into = flag.into[i],
      l = skin.l[i],
      g = soil.l[i];
    const on = step(-0.6, 1, into);
    // Feet polished the crowns, the rims stay rough and drop away.
    const roll = 10 + R * 0.5,
      t = 1 - clamp(into / roll),
      dome = Math.sqrt(Math.max(0, 1 - t ** 2.4));
    const crown =
      step(0.35, 1, clamp(into / (R * 0.45))) * (0.4 + 0.6 * hash(k, 3));
    const chip = step(0.885, 0.897, loose[i]);
    const K = pores.id[i],
      pit =
        hash(K, 1) < 0.3
          ? (1 - step(0.4, 2.6 * hash(K, 2) + 0.7, pores.near[i])) * 1.3
          : 0;
    const top =
      24 +
      (hash(k, 2) - 0.5) * 13 +
      facets(k, flag.u[i], flag.v[i], R, 0.075, 40) +
      (mid[i] * 2.4 + rag[i] * 0.9) * (1 - 0.55 * crown) +
      fine[i] * 0.2 * (1 - crown) +
      rock.height[i] * 1.5 +
      skin.height[i] * 1.2 -
      chip * (2.4 + rag[i]) -
      pit * (1 - 0.6 * crown);
    const bedding =
      6 + mid[i] * 4 + rag[i] * 2.4 + soil.height[i] * 0.9 + fine[i] * 0.7;
    let z = mix(bedding, Math.max(bedding, top * (0.25 + 0.75 * dome)), on);

    const near = Math.exp(-Math.max(0, into) / 7),
      wet = step(0.4, 0.95, damp[i]);
    const moss = step(
      0.78,
      1.1,
      near * 0.66 + 0.42 * wet + 0.34 * rag[i] + 0.3 * mid[i],
    );
    const tuft = 1 - clamp(cushion.near[i] / 5.6);
    z += moss * (3 + 4.4 * tuft + fine[i]);
    height[i] = z;

    const base = palette[Math.floor(hash(k, 9) * palette.length)],
      tone = 0.74 + 0.36 * hash(k, 10);
    const grime = step(0.25, 1.05, 1.5 - veil.l[i] + 0.35 * mid[i]);
    for (let c = 0; c < 3; c++) {
      const chroma = mix(rock.l[i], [rock.r, rock.g, rock.b][c][i], 0.5);
      let v =
        base[c] *
        tone *
        (0.3 + 0.7 * chroma) *
        (0.5 + 0.5 * l) *
        (1 + 0.08 * fine[i] + 0.1 * mid[i]);
      v *= (1 + 0.13 * crown) * (1 + 0.16 * chip) * (1 - 0.4 * pit);
      v *= mix(
        1,
        [0.42, 0.37, 0.3][c],
        Math.min(1, grime * 0.8 * (1 - 0.4 * crown) + 0.45 * near),
      );
      const earth =
        [0.085, 0.064, 0.043][c] * (0.35 + 0.65 * g) * (1 + 0.2 * fine[i]);
      v = mix(earth, v, on) * mix(1, [0.62, 0.59, 0.54][c], wet);
      const green = mix(
        [0.021, 0.0215, 0.011][c],
        [0.066, 0.0635, 0.031][c],
        tuft * (0.5 + 0.5 * hash(cushion.id[i], 2)),
      );
      color[c][i] = mix(v, green * (0.75 + 0.25 * g), moss);
    }
    rough[i] =
      mix(0.92, 0.8 - 0.3 * crown + 0.1 * grime, on) -
      0.26 * wet * (1 - moss) +
      0.1 * moss * (1 - on);
  }
  return { color, height, rough, reach: 45, strength: 1.15 };
}
