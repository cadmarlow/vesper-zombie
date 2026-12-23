// Enamel on sheet steel: knocked, scratched, rust creeping out of the chips.
import { clamp, hash, mix, random, step } from "../sheet.mjs";
import { patchwork, scan } from "../scan.mjs";

export const metres = 0.6;
export const size = 512;

export default async function painted(s) {
  const r = random(3),
    wide = metres * 1000;
  // A photographed rusty door gives the outline of the chips: where the photo
  // is orange the paint is gone.
  const photo = await scan("metal");
  const intact = Float32Array.from(photo.rgb[0], (v, i) =>
    clamp((photo.rgb[2][i] / Math.max(0.004, v) - 0.25) / 0.75),
  );
  const worn = patchwork(s, photo, {
    scale: 0.42,
    patch: 74,
    crop: [60, 130, 330, 360],
    turn: "half",
    seed: 5,
    raw: intact,
  });
  const rot = patchwork(s, photo, {
    scale: 0.34,
    patch: 75,
    crop: [700, 620, 300, 280],
    even: 70,
    seed: 6,
  });
  const film = patchwork(s, await scan("plaster"), {
    scale: 0.7,
    patch: 150,
    even: 140,
    seed: 7,
  });
  const wave = s.fbm(170, { octaves: 5, seed: 8 }),
    even = s.blur(wave, 130),
    mid = s.fbm(42, { octaves: 6, seed: 9, gain: 0.55 }),
    rag = s.fbm(8, { octaves: 4, seed: 10, gain: 0.6 }),
    peel = s.fbm(3.4, { octaves: 2, seed: 11 });

  // Knocks add small round chips to the photographed ones.
  const knock = s.cells(21, { seed: 12, jitter: 1 });
  // Rust eats a tenth of the sheet, wherever the photo is the most orange.
  const weak = s.field(
    (i) => 0.42 * (wave[i] - even[i]) + 0.12 * rag[i] - worn.raw[i],
  );
  const sound = s.rank(weak);
  let limit = Infinity;
  for (let i = 0; i < s.n; i++)
    if (sound[i] > 0.91 && weak[i] < limit) limit = weak[i];
  const chips = s.field((i) => {
    const k = knock.id[i];
    const size = hash(k, 1) < 0.2 ? 0.5 + 4.2 * hash(k, 2) ** 2.6 : 0;
    const dent = size ? size * (1 + 0.6 * rag[i]) - knock.near[i] : -9;
    const eaten = (weak[i] - limit) * 7;
    return Math.max(dent, eaten);
  });
  const cuts = [];
  for (let k = 0; k < 170; k++) {
    let x = r() * wide,
      y = r() * wide,
      a = r() < 0.55 ? (r() - 0.5) * 0.7 : r() * 6.28;
    const long = 5 + 120 * r() ** 3,
      deep = 0.12 + 0.36 * r() ** 2,
      path = [];
    for (let q = 0; q <= 6; q++) {
      path.push([
        x,
        y,
        deep * Math.sin((Math.PI * (q + 0.5)) / 7) * (0.5 + r()),
      ]);
      a += (r() - 0.5) * 0.08;
      x += (Math.cos(a) * long) / 6;
      y += (Math.sin(a) * long) / 6;
    }
    cuts.push(path);
  }
  const cut = s.strokes(cuts, 0.6);
  // Rust water seeps down from the largest chips.
  const seep = s.blur(
    s.drain(
      s.field((i) => step(0.4, 1.6, chips[i]) * step(-0.2, 0.4, mid[i])),
      26,
      { seed: 13, wander: 0.4, size: 30 },
    ),
    0.7,
  );
  const halo = s.blur(
    s.field((i) => step(-0.2, 0.6, chips[i])),
    1.7,
  );

  const height = s.field(),
    rough = s.field(),
    blue = s.field(),
    color = [s.field(), s.field(), s.field()];
  const enamel = [0.6, 0.59, 0.555],
    primer = [0.14, 0.074, 0.052],
    oxide = [0.104, 0.05, 0.027];
  for (let i = 0; i < s.n; i++) {
    const gone = step(-0.18, 0.12, chips[i]),
      line = 1 - step(-0.12, 0.12, cut.d[i]);
    const deep = step(0.35, 1.3, chips[i] + 0.35 * mid[i]);
    const paint = (1 - gone) * (1 - line * 0.9);
    const l = film.l[i];
    height[i] =
      paint * 0.24 +
      wave[i] * 0.5 +
      peel[i] * 0.012 * paint +
      mid[i] * 0.05 +
      deep * (rot.height[i] * 0.5 + rag[i] * 0.13 - 0.1) +
      // Rust lifts the paint next to a chip.
      paint * 0.16 * Math.exp(-Math.max(0, -chips[i]) / 0.7);
    const grime = step(0.2, 1, 1.45 - l + 0.3 * mid[i]);
    const stain = clamp(seep[i] * 0.75 + halo[i] * 0.55) * paint;
    for (let c = 0; c < 3; c++) {
      const chroma = mix(l, [film.r, film.g, film.b][c][i], 0.4);
      let v = enamel[c] * (0.74 + 0.26 * chroma) * (1 + 0.04 * mid[i]);
      v *= mix(1, [0.62, 0.56, 0.46][c], grime * 0.55);
      v *= mix(1, [0.6, 0.38, 0.2][c], stain);
      const under = mix(
        primer[c] * (0.7 + 0.3 * rot.l[i]),
        oxide[c] *
          (0.25 + 0.75 * [rot.r, rot.g, rot.b][c][i]) *
          (1 + 0.3 * rag[i]),
        deep,
      );
      color[c][i] = mix(under, v, paint);
    }
    rough[i] = mix(
      mix(0.6, 0.88, deep),
      0.27 +
        0.05 * peel[i] +
        0.27 * grime +
        0.3 * stain +
        0.06 * step(1, 1.3, l),
      paint,
    );
    blue[i] = paint;
  }
  return { color, height, rough, blue, reach: 5, strength: 1.2, gain: 1.5 };
}
