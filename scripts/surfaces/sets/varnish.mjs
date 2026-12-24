// Dark oak under old varnish: the coat has shrunk into scales, hands have worn
// it through, damp has bloomed it white. Grain upright.
import { clamp, hash, mix, step } from "../sheet.mjs";
import { patchwork, scan } from "../scan.mjs";
import { scratches } from "../scratches.mjs";

export const metres = 1;
export const size = 512;

export default async function varnish(s) {
  const { mm } = s;
  const bend = s.fbm(300, { octaves: 3, seed: 2, stretch: [0.6, 1.8] }),
    nick = s.fbm(30, { octaves: 4, seed: 3, stretch: [0.5, 3] });
  const strips = s.cells(150, {
    seed: 4,
    jitter: 0.85,
    stretch: [0.62, 2.6],
    warp: [
      bend.map((v, i) => (v * 14 + nick[i] * 4) * mm),
      nick.map((v) => v * 60 * mm),
    ],
  });
  const grain = patchwork(s, await scan("wood"), {
    scale: 0.8,
    patch: 330,
    turn: "half",
    even: 60,
    seed: 5,
    seam: 5,
    ids: strips,
    crop: [470, 0, 540, 1024],
  });
  const film = patchwork(s, await scan("plaster"), {
    scale: 1.1,
    patch: 220,
    even: 140,
    seed: 6,
  });
  const wave = s.fbm(280, { octaves: 5, seed: 7 }),
    even = s.blur(wave, 200),
    mid = s.fbm(66, { octaves: 6, seed: 8, gain: 0.55 }),
    rag = s.fbm(10, { octaves: 4, seed: 9, gain: 0.6 });
  // Oak: broad cathedral figure and short open pores.
  const figure = s.warp(
      s.fbm(30, { octaves: 3, seed: 10, stretch: [0.7, 16] }),
      bend,
      bend,
      26,
    ),
    pore = s.fbm(3.2, { octaves: 1, seed: 11, stretch: [1, 11] });
  const scale = s.fracture(16, {
    seed: 12,
    wobble: 0.24,
    spread: 0.9,
    finer: s.field((i) => 1 + 0.35 * mid[i]),
  });
  const wear = s.rank(
    s.field((i) => 0.6 * (wave[i] - even[i]) + 0.8 * mid[i] + 0.2 * rag[i]),
  );
  const mark = s.strokes(
    scratches(s, 13, 420, {
      length: [8, 150],
      width: [0.15, 0.6],
      along: 0.15,
    }),
    1,
  );

  const height = s.field(),
    rough = s.field(),
    color = [s.field(), s.field(), s.field()];
  for (let i = 0; i < s.n; i++) {
    const gone = step(
      0.93,
      0.965,
      wear[i] + 0.02 * rag[i] + 0.035 * (hash(scale.id[i], 2) - 0.5),
    );
    const crazed = step(0.1, 0.55, wear[i]);
    const crack =
        (1 - step(0.25, 1.5, scale.edge[i] + 0.25 * rag[i])) *
        (0.35 + 0.65 * crazed),
      main = 1 - step(0.4, 1.9, scale.major[i] + 0.3 * rag[i]);
    const gap = Math.max(crack * 0.7, main * crazed) * (1 - gone);
    const scratch = 1 - step(-0.15, 0.5, mark.d[i]);
    const dish = Math.min(1, scale.edge[i] / 5);
    height[i] =
      wave[i] * 0.9 +
      grain.height[i] * 0.45 * (0.45 + 0.55 * gone) +
      figure[i] * 0.12 -
      clamp(pore[i] - 0.3) * 0.25 +
      (1 - gone) * (0.35 + 0.16 * (1 - dish) - 0.42 * gap) -
      scratch * 0.12;
    const bloom =
      step(
        0.55,
        1.3,
        0.5 - 0.7 * (wave[i] - even[i]) + 0.4 * mid[i] + 1.1 * (film.l[i] - 1),
      ) *
      (1 - gone);
    for (let c = 0; c < 3; c++) {
      const chroma = mix(grain.l[i], [grain.r, grain.g, grain.b][c][i], 0.5);
      const wood =
        (0.3 + 0.7 * chroma) *
        (1 + 0.24 * figure[i]) *
        (1 - 0.35 * clamp(pore[i] - 0.2));
      let v = [0.098, 0.05, 0.024][c] * wood * (0.8 + 0.2 * film.l[i]);
      v = mix(
        v,
        [0.215, 0.14, 0.078][c] * wood * (0.6 + 0.4 * film.l[i]),
        gone * 0.85,
      );
      v *= 1 - 0.6 * gap;
      v = mix(v, [0.19, 0.165, 0.13][c], bloom * 0.26);
      v = mix(v, [0.23, 0.155, 0.09][c], scratch * 0.45);
      color[c][i] = v;
    }
    rough[i] = clamp(
      mix(
        0.3 +
          0.05 * rag[i] +
          0.38 * gap +
          0.3 * bloom +
          0.22 * scratch +
          0.16 * step(0.9, 1.3, 1.95 - film.l[i]),
        0.82,
        gone,
      ),
      0.22,
      0.95,
    );
  }
  return { color, height, rough, reach: 6, strength: 1.1, gain: 1.25 };
}
