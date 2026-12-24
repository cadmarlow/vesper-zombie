// Old bone: brown from the ground, polished where it rubbed, spongy where the
// shell is gone.
import { clamp, hash, mix, step } from "../sheet.mjs";
import { patchwork, scan } from "../scan.mjs";

export const metres = 0.3;
export const size = 512;

export default async function bone(s) {
  const film = patchwork(s, await scan("plaster"), {
    scale: 0.36,
    patch: 74,
    even: 120,
    seed: 3,
  });
  const soil = patchwork(s, await scan("concrete"), {
    scale: 0.3,
    patch: 60,
    crop: [0, 0, 1024, 730],
    even: 90,
    seed: 4,
  });
  const wave = s.fbm(85, { octaves: 5, seed: 5 }),
    mid = s.fbm(24, { octaves: 6, seed: 6, gain: 0.56 }),
    rag = s.fbm(4.5, { octaves: 4, seed: 7, gain: 0.6 });
  // Long fine grooves, the way bone grows.
  const grain = s.warp(
    s.fbm(2.6, { octaves: 3, seed: 8, stretch: [1, 13], gain: 0.7 }),
    mid,
    wave,
    2.4,
  );
  const split = s.fracture(34, { seed: 9, wobble: 0.2, spread: 1.2 });
  // Where the shell has worn through, a sponge of small holes.
  const open = s.rank(s.field((i) => mid[i] + 0.45 * wave[i] + 0.3 * rag[i])),
    sponge = s.cells(2.1, { seed: 10, jitter: 1 }),
    pore = s.cells(3.8, { seed: 11, jitter: 1, stretch: [0.7, 1.5] });

  const height = s.field(),
    rough = s.field(),
    color = [s.field(), s.field(), s.field()];
  for (let i = 0; i < s.n; i++) {
    const bare = step(0.905, 0.94, open[i]);
    const hole =
      bare *
      step(0.12, 0.5, sponge.edge[i]) *
      (0.35 + 0.65 * hash(sponge.id[i], 1));
    const k = pore.id[i],
      pin =
        hash(k, 1) < 0.34
          ? 1 - step(0.18, 0.32 + 0.5 * hash(k, 2) ** 2, pore.near[i])
          : 0;
    const gate = step(-0.35, 0.35, mid[i] + 0.8 * wave[i]);
    const crack = (1 - step(0.04, 0.26, split.major[i] + 0.05 * rag[i])) * gate;
    height[i] =
      wave[i] * 0.8 +
      mid[i] * 0.32 +
      grain[i] * 0.075 +
      film.height[i] * 0.2 -
      bare * (0.28 + 0.1 * rag[i]) -
      hole * 0.75 -
      pin * 0.34 -
      crack * 0.4;
    const deep = clamp(hole * 0.9 + pin * 0.85 + crack * 0.9);
    const earth = step(
      0.25,
      1.05,
      0.5 +
        0.5 * mid[i] -
        0.35 * wave[i] +
        0.9 * (1 - film.l[i]) +
        0.25 * rag[i],
    );
    const worn = step(0.15, 0.9, wave[i] + 0.4 * mid[i]) * (1 - bare);
    for (let c = 0; c < 3; c++) {
      const chroma = mix(film.l[i], [film.r, film.g, film.b][c][i], 0.7);
      let v =
        [0.43, 0.325, 0.185][c] * (0.45 + 0.55 * chroma) * (1 + 0.1 * grain[i]);
      v *= mix(1, 1.18, worn * 0.7);
      v = mix(
        v,
        [0.19, 0.115, 0.055][c] * (0.4 + 0.6 * soil.l[i]),
        earth * 0.68,
      );
      v = mix(v, [0.27, 0.19, 0.105][c], bare * 0.4);
      v *= mix(1, [0.2, 0.15, 0.12][c], deep);
      color[c][i] = v;
    }
    rough[i] = clamp(
      0.62 + 0.05 * grain[i] - 0.2 * worn + 0.2 * earth + 0.2 * bare,
      0.36,
      0.95,
    );
  }
  return { color, height, rough, reach: 4, strength: 1.2, gain: 1.15 };
}
