// Old lime plaster, floated by hand and whitewashed many times: dirty white
// going grey, ringed by damp, spotted with mould, scaling off coat by coat.
import { clamp, fault, hash, mix, random, step } from "../sheet.mjs";
import { patchwork, scan } from "../scan.mjs";
import { scratches } from "../scratches.mjs";
import { spread, tides } from "../stains.mjs";

export const metres = 2.4;

export default async function render(s) {
  const r = random(97),
    wide = metres * 1000;
  const skin = patchwork(s, await scan("plaster"), {
    scale: 1.6,
    patch: 340,
    even: 120,
    seed: 3,
  });
  const sand = patchwork(s, await scan("concrete"), {
    scale: 0.75,
    patch: 140,
    crop: [0, 0, 1024, 730],
    seed: 4,
  });
  const veil = patchwork(s, await scan("plaster"), {
    scale: 3.8,
    patch: 600,
    even: 200,
    seed: 5,
  });
  const wave = s.fbm(430, { octaves: 5, seed: 6 }),
    even = s.blur(wave, 330),
    slow = s.field((i) => wave[i] - even[i]),
    mid = s.fbm(105, { octaves: 6, seed: 7, gain: 0.55 }),
    side = s.fbm(105, { octaves: 6, seed: 8, gain: 0.55 }),
    rag = s.fbm(17, { octaves: 5, seed: 9, gain: 0.6 }),
    fine = s.fbm(5, { octaves: 3, seed: 10, gain: 0.7 });

  // The float left shallow arcs with a ridge where its edge passed.
  const float = s.strokes(
    scratches(s, 21, 150, {
      length: [220, 760],
      width: [34, 78],
      along: 0.35,
      bent: 0.9,
      taper: 0.35,
    }),
    6,
  );
  // The coats are brittle: they crack into plates and leave plate by plate.
  const plate = s.fracture(46, {
    seed: 22,
    first: 5,
    wobble: 0.2,
    spread: 1,
  });
  const weak = s.rank(
    s.field((i) => mid[i] + 0.5 * slow[i] + 0.42 * rag[i] - 0.25 * side[i]),
  );
  const lost = s.rank(
    s.field(
      (i) =>
        0.9 * mid[i] +
        0.55 * slow[i] +
        0.2 * rag[i] +
        (hash(plate.id[i], 1) - 0.5) * 1.5,
    ),
  );
  // Where the plates are gone: first the last whitewash, then the older coats,
  // at the worst places the sandy plaster itself.
  const wash = s.field((i) => step(0.872, 0.878, lost[i])),
    coat = s.field((i) => step(0.952, 0.956, lost[i] + 0.004 * rag[i]));
  const chip = s.cells(15, { seed: 23, jitter: 1 });
  const nick = s.field((i) => {
    const k = chip.id[i];
    if (hash(k, 1) > 0.32 * step(0.35, 0.95, weak[i])) return 0;
    const R = (1.2 + 4.2 * hash(k, 2) ** 2) * (1 + 0.6 * rag[i]);
    return 1 - step(R - 1, R + 0.2, chip.near[i]);
  });

  const lines = [];
  for (let k = 0; k < 8; k++) {
    const x = r() * wide,
      y = ((k + r()) * wide) / 8,
      a = r() * 6.28,
      long = 350 + 950 * r() ** 1.4;
    lines.push(
      ...fault(
        r,
        [x, y],
        [x + Math.cos(a) * long, y + Math.sin(a) * long],
        0.8 + 0.6 * r(),
        { rough: 0.2, branches: r() < 0.5 ? 1 : 0, pace: 7 },
      ),
    );
  }
  const hair = s.strokes(lines, 10);

  // Leaks from above: rings of many sizes, none of them darker than the rest.
  const bend = s.field((i) => slow[i] * 44 + mid[i] * 30 + rag[i] * 5);
  const damp = tides(s, spread(s, r, 20, [45, 250], { rings: 3, power: 1.4 }), {
    bend,
    width: 4,
  });
  // Mould: round colonies of all sizes, thick where the wall stays wet.
  const wetness = s.rank(
    s.field(
      (i) => side[i] - 0.4 * slow[i] + 0.3 * damp.soak[i] + 0.35 * rag[i],
    ),
  );
  const spores = [
    [8, 0.8, 3, 0.85],
    [21, 1.8, 8.5, 0.62],
  ].map(([size, a, b, chance], q) => {
    const c = s.cells(size, { seed: 31 + q, jitter: 1 });
    return s.field((i) => {
      const k = c.id[i];
      if (hash(k, 1) > chance * step(0.6, 0.97, wetness[i])) return 0;
      const R = mix(a, b, hash(k, 2) ** 2.4) * (1 + 0.35 * rag[i]);
      return (
        (0.45 + 0.55 * hash(k, 3)) * (1 - step(R * 0.35, R * 1.25, c.near[i]))
      );
    });
  });
  const soot = s.rank(
    s.field(
      (i) =>
        0.55 * slow[i] + 0.4 * side[i] + 1.1 * (1 - veil.l[i]) + 0.15 * rag[i],
    ),
  );

  const height = s.field(),
    rough = s.field(),
    color = [s.field(), s.field(), s.field()];
  const white = [0.505, 0.492, 0.448],
    old = [0.415, 0.388, 0.322],
    body = [0.33, 0.292, 0.228];
  for (let i = 0; i < s.n; i++) {
    const trowel =
      float.k[i] < 0
        ? 0
        : (hash(float.k[i], 1) - 0.5) * 0.9 * step(0, 14, -float.d[i]) +
          0.5 * Math.exp(-((float.d[i] / 2.4) ** 2));
    const gone = Math.max(wash[i], nick[i]),
      deep = coat[i];
    const line = 1 - step(-0.35, 0.6, hair.d[i]);
    const craze =
      (1 - step(0.3, 1.3, plate.edge[i])) *
      step(0.45, 0.95, weak[i]) *
      (1 - deep);
    // Plates about to fall stand off the wall along their edges.
    const curl =
      step(0.74, 0.872, lost[i]) *
      (1 - gone) *
      Math.exp(-plate.edge[i] / 5) *
      0.7;
    const grit = sand.height[i] * 0.45 + fine[i] * 0.1;
    height[i] =
      wave[i] * 3.2 +
      mid[i] * 1.1 +
      side[i] * 0.5 +
      rag[i] * 0.14 +
      trowel * 0.55 * (1 - deep) +
      skin.height[i] * 0.42 +
      sand.height[i] * 0.1 +
      curl -
      gone * 0.75 -
      deep * (1.7 + 0.5 * rag[i]) +
      deep * grit -
      craze * 0.28 -
      line * 0.7;

    const mould = clamp(Math.max(spores[0][i], spores[1][i]));
    const film = 0.3 * step(0.72, 1, wetness[i]);
    const grey = step(0.12, 0.95, soot[i]);
    for (let c = 0; c < 3; c++) {
      const hue = mix(skin.l[i], [skin.r, skin.g, skin.b][c][i], 0.5);
      let v = white[c] * (0.6 + 0.4 * hue) * (0.86 + 0.14 * sand.l[i]);
      v = mix(v, old[c] * (0.55 + 0.45 * hue), gone * 0.85);
      v = mix(
        v,
        body[c] * (0.35 + 0.65 * sand.l[i]) * (1 + 0.1 * fine[i]),
        deep,
      );
      v *= 1 + 0.035 * mid[i] + 0.02 * trowel;
      // Smoke and dust: grey, a little warm, never black.
      v *= mix(1, [0.64, 0.635, 0.625][c], grey * 0.8);
      v *= mix(1, [0.84, 0.76, 0.61][c], clamp(damp.soak[i] * 0.5));
      v *= mix(1, [0.6, 0.45, 0.28][c], clamp(damp.rim[i] * 0.85));
      v *= mix(1, [0.17, 0.176, 0.145][c], clamp(mould * 0.85 + film));
      v *= (1 - 0.5 * line) * (1 - 0.3 * craze);
      color[c][i] = v;
    }
    rough[i] = clamp(
      0.9 +
        0.03 * deep +
        0.018 * fine[i] -
        0.03 * clamp(damp.soak[i]) +
        0.02 * mould,
      0.85,
      0.96,
    );
  }
  return { color, height, rough, reach: 14, gain: 1.16 };
}
