// Medieval rubble wall: uneven stones, deep washed-out joints, soot and moss.
import { clamp, hash, mix, step } from "../sheet.mjs";
import { patchwork, scan } from "../scan.mjs";
import { courses, facets, stones } from "../stones.mjs";

export const metres = 2.4;

export default async function masonry(s) {
  const { mm } = s;
  const wave = s.fbm(420, { octaves: 6, seed: 2 }),
    mid = s.fbm(110, { octaves: 6, seed: 3, gain: 0.55 }),
    side = s.fbm(110, { octaves: 6, seed: 4, gain: 0.55 }),
    rag = s.fbm(22, { octaves: 5, seed: 5, gain: 0.6 }),
    fine = s.fbm(6, { octaves: 3, seed: 6, gain: 0.7 });
  // Beds and uprights bend slowly: a jagged warp would make melted stones.
  const sway = [11, 12].map((seed) =>
    s.fbm(230, { octaves: 3, seed, gain: 0.42 }),
  );
  const map = courses(s, {
    seed: 19,
    height: [120, 290],
    width: [170, 560],
    warp: [
      sway[0].map((v, i) => (v * 17 + rag[i] * 2.2) * mm),
      sway[1].map((v, i) => (v * 21 + rag[i] * 2.2) * mm),
    ],
  });
  const gap = s.field((i) => 5 + 9 * step(-0.6, 0.7, side[i]) + 4 * rag[i]);
  const block = stones(s, map, { round: 0.5, gap });

  // Every stone gets its own piece of photographed rock.
  const rock = patchwork(s, await scan("plaster"), {
    scale: 1.3,
    patch: 330,
    even: 100,
    seed: 7,
    ids: block,
  });
  const hewn = patchwork(s, await scan("floor"), {
    scale: 1.6,
    patch: 260,
    even: 60,
    seed: 8,
    crop: [100, 378, 286, 292],
    ids: block,
  });
  const lime = patchwork(s, await scan("concrete"), {
    scale: 1,
    patch: 170,
    crop: [0, 0, 1024, 730],
    seed: 9,
  });
  const veil = patchwork(s, await scan("plaster"), {
    scale: 3.6,
    patch: 560,
    even: 220,
    seed: 10,
  });

  const bed = s.rank(s.fbm(150, { octaves: 5, seed: 41, stretch: [2, 1] }));
  const pits = [
    [8, 0.6, 2.4, 0.6, 1.8],
    [24, 1.6, 6.5, 0.36, 4],
  ].map(([size, a, b, chance, depth], q) => {
    const c = s.cells(size, { seed: 50 + q, jitter: 1 });
    return s.field((i) => {
      const k = c.id[i];
      if (hash(k, 5) > chance * (0.15 + 1.4 * step(0.4, 0.95, bed[i])))
        return 0;
      const R = mix(a, b, hash(k, 6) ** 2) * (1 + 0.9 * rag[i]);
      return R > 0
        ? depth *
            (0.4 + 0.6 * hash(k, 7)) *
            (1 - step(0.3, 1.05, c.near[i] / R))
        : 0;
    });
  });
  const loose = s.rank(s.field((i) => mid[i] - 0.7 * side[i] + 0.3 * rag[i]));

  // Soot hangs in long veils, moss holds in the damp joints and on ledges.
  const flow = s.fbm(260, { octaves: 6, seed: 62, stretch: [0.7, 2] }),
    even = s.blur(flow, 380);
  const soot = s.rank(
    s.field(
      (i) => flow[i] - 0.8 * even[i] + 0.8 * (1 - veil.l[i]) + 0.2 * rag[i],
    ),
  );
  const damp = s.rank(s.field((i) => wave[i] - 0.5 * even[i] + 0.55 * mid[i]));
  const cushion = s.cells(9, { seed: 71, jitter: 1 });

  const height = s.field(),
    rough = s.field(),
    color = [s.field(), s.field(), s.field()];
  const palette = [
    [0.255, 0.225, 0.177],
    [0.218, 0.198, 0.162],
    [0.285, 0.254, 0.202],
    [0.192, 0.176, 0.147],
    [0.246, 0.205, 0.15],
    [0.17, 0.157, 0.133],
  ];
  const mortar = [0.25, 0.225, 0.18];
  // Height of the faces first: moss needs to know which edges look up.
  const face = s.field((i) => {
    const k = block.id[i],
      R = block.radius[k];
    const d = Math.max(0, block.into[i]);
    const roll = 7 + Math.min(34, R * 0.55) * (0.35 + 0.65 * hash(k, 1));
    const t = 1 - Math.min(1, d / roll);
    const dome = Math.sqrt(Math.max(0, 1 - t ** 2.6));
    const worn = step(0.86, 0.872, loose[i]);
    const top =
      34 +
      (hash(k, 2) - 0.5) * 15 +
      facets(k, block.u[i], block.v[i], R, 0.16, 20) +
      mid[i] * 4 +
      side[i] * 2 +
      rag[i] * 1.3 +
      fine[i] * 0.3 +
      rock.height[i] * 2.4 +
      hewn.height[i] * 0.9 -
      worn * (2.2 + rag[i]) -
      pits[0][i] -
      pits[1][i];
    return block.into[i] > 0 ? top * (0.3 + 0.7 * dome) : 0;
  });
  for (let i = 0; i < s.n; i++) {
    const k = block.id[i],
      l = rock.l[i],
      g = lime.l[i];
    const on = step(-0.6, 0.9, block.into[i]);
    // Joints: lime mortar where it holds, a black gap where it washed out.
    const held = step(
      -0.35,
      0.3,
      0.8 * wave[i] + 0.8 * side[i] + 0.35 * rag[i],
    );
    const bank = Math.max(0, -block.into[i]);
    const joint =
      mix(
        -9 + rag[i] * 3,
        11 + rag[i] * 3.4 + lime.height[i] * 1.1 - Math.min(5, bank * 0.4),
        held,
      ) +
      fine[i] * 0.5;
    let z = mix(joint, Math.max(face[i], joint), on);

    const ledge = clamp(
      (s.at(face, i % s.w, ((i / s.w) | 0) + 7 * mm) - face[i]) / 16,
    );
    const near = Math.exp(-Math.max(0, block.into[i]) / 9);
    const wet = step(0.45, 0.95, damp[i]);
    const grown =
      near * 0.6 +
      0.42 * ledge * near ** 0.4 +
      0.5 * wet +
      0.36 * rag[i] +
      0.22 * mid[i];
    const moss = step(0.96, 1.24, grown);
    const tuft = 1 - clamp(cushion.near[i] / 6.5);
    z += moss * (2 + 4.5 * tuft + fine[i]);
    height[i] = z;

    const base = palette[Math.floor(hash(k, 9) * palette.length)],
      tone = 0.82 + 0.36 * hash(k, 10);
    const pit = clamp((pits[0][i] + pits[1][i]) * 0.3);
    const fresh = step(0.86, 0.872, loose[i]);
    const black = clamp(
      0.66 * step(0.2, 0.92, soot[i]) +
        0.26 * step(0.8, 1, soot[i]) +
        0.1 * (hash(k, 11) - 0.5),
    );
    for (let c = 0; c < 3; c++) {
      const chroma = mix(l, [rock.r, rock.g, rock.b][c][i], 0.5);
      let v =
        base[c] *
        tone *
        (0.4 + 0.6 * chroma) *
        (0.5 + 0.5 * hewn.l[i]) *
        (1 + 0.12 * fine[i] + 0.1 * mid[i]);
      v *= (1 - 0.5 * pit) * (1 + 0.22 * fresh);
      const m =
        mortar[c] *
        (0.3 + 0.7 * g) *
        mix(0.32, 0.9, held) *
        (0.75 + 0.25 * chroma);
      v = mix(m, v, on);
      v *= mix(1, [0.2, 0.196, 0.19][c], black * (1 - 0.6 * fresh));
      v *= mix(1, [0.62, 0.6, 0.55][c], wet * 0.8);
      const green =
        mix(
          [0.024, 0.027, 0.012][c],
          [0.088, 0.09, 0.037][c],
          tuft * (0.55 + 0.5 * hash(cushion.id[i], 2)),
        ) *
        (0.7 + 0.5 * step(-0.5, 0.8, side[i]));
      v = mix(v, green * (0.75 + 0.25 * g), moss);
      color[c][i] = v;
    }
    rough[i] =
      mix(0.93, 0.87 + 0.05 * fine[i], on) -
      0.24 * wet * (1 - moss) -
      0.04 * black +
      0.07 * moss;
  }
  return { color, height, rough, reach: 60, strength: 1.2 };
}
