// Hospital wall: oil paint coming off in plates over an older coat and plaster.
import { crack, hash, mix, random, step } from "../sheet.mjs";
import { patchwork, scan } from "../scan.mjs";

export const metres = 2.4;

export default async function peel(s) {
  const { mm, w } = s;
  const wide = metres * 1000;
  const lime = patchwork(s, await scan("plaster"), {
    scale: 2.1,
    patch: 340,
    even: 90,
    seed: 4,
  });
  const sand = patchwork(s, await scan("concrete"), {
    scale: 1.6,
    patch: 240,
    crop: [0, 0, 1024, 730],
    seed: 8,
  });
  const grime = patchwork(s, await scan("plaster"), {
    scale: 3.4,
    patch: 520,
    even: 220,
    seed: 21,
  });

  // Where the damp got behind the paint. Rank 0 = lost, 1 = sound. Slow waves
  // are removed: every part of the wall must suffer alike, or the tile shows.
  const damp = s.fbm(400, { octaves: 5, seed: 3, stretch: [1, 1.3] }),
    patches = s.fbm(150, { octaves: 5, seed: 5 }),
    slow = s.blur(damp, 210),
    slower = s.blur(patches, 170);
  const hold = s.rank(
    s.field(
      (i) => damp[i] - 0.95 * slow[i] + 0.85 * patches[i] - 0.6 * slower[i],
    ),
  );

  // Plates get smaller where the paint is weak, more so in some places.
  const brittle = s.fbm(330, { octaves: 3, seed: 14 });
  const plates = s.fracture(40, {
    seed: 12,
    wobble: 0.13,
    spread: 1.1,
    finer: s.field(
      (i) => (0.78 + 1.2 * step(0.2, 0.85, hold[i])) * (1 + 0.75 * brittle[i]),
    ),
  });
  const mean = new Float32Array(plates.count),
    area = new Float32Array(plates.count),
    sx = new Float32Array(plates.count),
    sy = new Float32Array(plates.count);
  for (let i = 0; i < s.n; i++) {
    mean[plates.id[i]] += hold[i];
    area[plates.id[i]]++;
  }
  const rag = s.fbm(14, { octaves: 4, seed: 31 }),
    ragged = s.fbm(60, { octaves: 5, seed: 33 });

  // A plate falls as a whole; its broken edge is then nibbled a little.
  const fallen = (limit, jitter, channel, nibble) => {
    const gone = new Uint8Array(s.n),
      kept = new Uint8Array(s.n);
    for (let i = 0; i < s.n; i++) {
      const k = plates.id[i];
      const lost =
        mean[k] / area[k] + (hash(k, channel) - 0.5) * jitter < limit;
      gone[i] = lost ? 1 : 0;
      kept[i] = lost ? 0 : 1;
    }
    const out = s.distance(gone),
      into = s.distance(kept);
    // Signed distance to the edge in mm, positive on remaining paint.
    return s.field(
      (i) =>
        (out[i] - into[i]) / mm + rag[i] * nibble + ragged[i] * nibble * 1.4,
    );
  };
  const top = fallen(0.225, 0.3, 1, 1.5);
  const base = fallen(0.12, 0.2, 2, 3);

  // Blisters gather where the paint is about to go; the ripe ones have burst.
  const bubble = s.cells(74, { seed: 51, jitter: 0.95 });
  const dent = s.fbm(30, { octaves: 4, seed: 52 });
  const crowd = s.fbm(260, { octaves: 3, seed: 53 });
  const blister = s.field((i) => {
    const k = bubble.id[i];
    if (hash(k, 3) > 0.42) return 0;
    const size = (9 + 24 * hash(k, 4) ** 1.7) * (1 + 0.55 * dent[i]);
    const q = bubble.near[i] / size;
    if (q >= 1) return 0;
    const ripe =
      step(0.24, 0.34, hold[i]) *
      (1 - step(0.55, 0.75, hold[i])) *
      step(-0.1, 0.15, crowd[i]);
    if (hash(k, 12) < 0.4 && ripe > 0.5)
      top[i] = Math.min(top[i], bubble.near[i] - size * 0.62);
    return (1 - q * q) ** 1.4 * size * 0.17 * ripe;
  });
  // The old coat never survives alone in thin lines along the new edge.
  for (let i = 0; i < s.n; i++) base[i] = Math.min(base[i], top[i] + 60);

  // Plates that touch the void lift their edge; each keeps its own curl.
  const touches = new Uint8Array(plates.count);
  for (let i = 0; i < s.n; i++)
    if (top[i] > 0 && top[i] < 2.5) touches[plates.id[i]] = 1;
  for (let y = 0, i = 0; y < s.h; y++)
    for (let x = 0; x < w; x++, i++) {
      const k = plates.id[i];
      if (!sx[k] && !sy[k]) {
        sx[k] = x + 1;
        sy[k] = y + 1;
      }
    }

  const weak = s.field((i) => 1 - step(0.24, 0.82, hold[i] + 0.09 * ragged[i]));
  // Black mould: dense pin-pricks that thin out from their centres.
  const spores = s.cells(5.2, { seed: 81, jitter: 1 });
  const bloom = s.rank(s.fbm(190, { octaves: 5, seed: 82 }));
  const mould = s.field((i) => {
    const k = spores.id[i],
      thick = step(
        0.72,
        0.99,
        bloom[i] + 0.2 * (0.5 - hold[i]) + 0.05 * rag[i],
      );
    const size = (0.5 + 2.6 * hash(k, 2) ** 2.5) * (1 + 0.5 * rag[i]);
    const spot =
      hash(k, 1) < thick * 0.9
        ? 1 - step(size * 0.5, size * 1.3, spores.near[i])
        : 0;
    return Math.max(spot * (0.45 + 0.5 * thick), 0.45 * thick * thick);
  });
  const swell = s.fbm(420, { octaves: 4, seed: 41 });
  const trowel = s.fbm(150, { octaves: 4, seed: 42, stretch: [2.4, 1] });
  const roller = s.fbm(5, { octaves: 2, seed: 43 });
  const brush = s.fbm(5, { octaves: 3, seed: 44, stretch: [1, 14] });

  // Cracks of the plaster itself and scratches across the paint.
  const r = random(77);
  const veins = [];
  for (let k = 0; k < 15; k++)
    veins.push(
      ...crack(
        r,
        [r() * wide, r() * wide],
        r() * 6.28,
        260 + r() * 620,
        0.75 + r() * 0.8,
        { fork: 0.1, pace: 9 },
      ),
    );
  const split = s.strokes(veins, 9);
  const cuts = [];
  for (let k = 0; k < 90; k++) {
    let x = r() * wide,
      y = r() * wide;
    const a = r() < 0.6 ? (r() - 0.5) * 0.9 : r() * 6.28,
      length = 30 + 330 * r() ** 2.5,
      bend = (r() - 0.5) * 0.12;
    const path = [];
    for (let q = 0; q <= 8; q++) {
      path.push([
        x,
        y,
        0.32 * Math.sin((Math.PI * (q + 0.4)) / 8.8) * (0.5 + r()),
      ]);
      x += (Math.cos(a + bend * q) * length) / 8;
      y += (Math.sin(a + bend * q) * length) / 8;
    }
    cuts.push(path);
  }
  const scratch = s.strokes(cuts, 1.5);

  // Dirty water leaves the damp zones and runs down.
  const spring = s.field((i) =>
    top[i] < 4 && top[i] > -4 && rag[i] > 0.42
      ? Math.min(1, (rag[i] - 0.42) * 5)
      : 0,
  );
  const runs = s.blur(s.drain(spring, 210, { seed: 61, wander: 0.5 }), 1.1);
  const sheen = s.drain(
    s.field((i) => (ragged[i] > 0.62 && hold[i] < 0.6 ? 0.9 : 0)),
    330,
    { seed: 62, wander: 0.25 },
  );
  const tide = s.fbm(300, { octaves: 6, seed: 63 });

  const height = s.field(),
    rough = s.field(),
    blue = s.field(),
    color = [s.field(), s.field(), s.field()];
  const paint = [0.6, 0.59, 0.565],
    old = [0.335, 0.375, 0.3],
    chalk = [0.53, 0.5, 0.445],
    brown = [0.34, 0.302, 0.25];
  for (let y = 0, i = 0; y < s.h; y++)
    for (let x = 0; x < w; x++, i++) {
      const k = plates.id[i];
      const a = step(-0.35, 0.35, top[i]), // top coat present
        b = step(-0.3, 0.3, base[i]); // old coat present
      const loose = weak[i] * (0.4 + 0.9 * hash(k, 5));

      // Plaster: fine skim, broken away to the sandy layer where it is worst.
      const skim = step(0.02, 0.07, hold[i] + 0.02 * rag[i] + 0.05 * tide[i]);
      const gap = Math.max(0, 1 - Math.max(0, split.d[i]) / 0.9);
      let z =
        swell[i] * 1.6 +
        trowel[i] * 0.5 +
        lime.height[i] * 2.2 +
        (skim - 1) * (2.2 + 0.5 * sand.height[i]) +
        rag[i] * 0.12 * (2 - skim);
      z -= gap * 1.3 * (1 - 0.75 * a);

      // Coats: thickness, cupped plates, lifted rims, blisters.
      const cup = Math.max(0, 1 - plates.edge[i] / (5 + 5 * hash(k, 6)));
      const seam = 1 - step(0.15, 0.75 + 0.5 * loose, plates.edge[i]);
      // The oldest cracks also cross sound paint, as hairlines.
      const old1 =
        (1 - step(0.1, 0.8, plates.major[i])) * step(-0.25, 0.35, ragged[i]);
      const open = Math.max(weak[i] * (0.25 + 0.75 * hash(k, 7)), 0.55 * old1);
      const reach = 9 + 20 * hash(k, 8);
      const curl = touches[k]
        ? Math.max(0, 1 - Math.max(0, top[i]) / reach) ** 2 *
          (1.5 + 8 * hash(k, 9) ** 2)
        : 0;
      const dx = ((x + 1 - sx[k] + w * 1.5) % w) - w / 2,
        dy = ((y + 1 - sy[k] + s.h * 1.5) % s.h) - s.h / 2;
      const tilt = touches[k]
        ? ((hash(k, 10) - 0.5) * dx + (hash(k, 11) - 0.5) * dy) / mm / 22
        : 0;
      const film =
        0.75 +
        roller[i] * 0.06 +
        brush[i] * 0.05 +
        cup * cup * 1.5 * open +
        curl +
        Math.max(-0.5, Math.min(1.5, tilt)) +
        blister[i] -
        seam * open * 1.1 -
        (scratch.d[i] < 0 ? 0.25 : 0);
      z += b * 0.45 * (1 - a) + a * (0.45 + film);
      height[i] = z;

      // Colour of each layer, always carried by the photographed grain.
      const l = lime.l[i],
        m = sand.l[i];
      const stain = step(
        0.1,
        0.75,
        tide[i] + 0.35 * (1 - hold[i]) + 0.25 * (l - 1),
      );
      const dust = step(0.2, 1.1, grime.l[i] - 0.1);
      const shade =
        1 -
        0.45 * step(0, 1, Math.max(0, 1 - Math.max(0, -top[i]) / 5)) * (1 - a);
      const dirt = Math.min(
        1,
        seam * open * (0.12 + 0.8 * a) + runs[i] * 0.5 + sheen[i] * 0.2,
      );
      const rot = mould[i] * (0.85 - 0.25 * a);
      for (let c = 0; c < 3; c++) {
        const tint = mix(l, [lime.r, lime.g, lime.b][c][i], 0.55),
          tone = mix(m, [sand.r, sand.g, sand.b][c][i], 0.7);
        let ground = mix(
          brown[c] * (0.35 + 0.65 * tone),
          chalk[c] * (0.3 + 0.7 * tint),
          skim,
        );
        ground *= mix(1, [0.7, 0.62, 0.5][c], stain * 0.7);
        ground *= 1 - 0.7 * gap;
        ground *= shade;
        const under =
          old[c] *
          (0.45 + 0.55 * l) *
          (0.85 + 0.15 * dust) *
          (0.9 + 0.1 * m) *
          mix(1, shade, 0.8);
        let coat =
          paint[c] *
          (0.62 + 0.38 * l) *
          (0.86 + 0.14 * dust) *
          (1 + 0.03 * roller[i]);
        coat *= mix(
          1,
          [0.88, 0.83, 0.7][c],
          step(0.15, 0.9, tide[i] * 0.8 + 0.3) * 0.5,
        );
        // The broken edge is clean and pale.
        coat *= 1 + 0.22 * (1 - step(0.3, 1.8, top[i]));
        if (scratch.d[i] < 0.2)
          coat = mix(
            coat,
            old[c] * 1.25,
            0.65 * (1 - step(-0.1, 0.2, scratch.d[i])),
          );
        let v = mix(mix(ground, under, b), coat, a);
        v *=
          mix(1, [0.36, 0.27, 0.185][c], dirt) *
          mix(1, [0.12, 0.12, 0.1][c], rot);
        color[c][i] = v;
      }
      const wet = Math.min(1, runs[i] * 0.7 + sheen[i] * 0.5);
      rough[i] = mix(
        mix(0.94, 0.78, b),
        mix(0.43, 0.6, step(0.8, 1.25, l) * 0.5 + 0.5 * dust) +
          0.18 * seam * open +
          0.03 * roller[i],
        a,
      );
      rough[i] -= wet * 0.12 * a;
      rough[i] = mix(rough[i], 0.9, rot);
      // Dirt lies over the paint: the game must tint what is below it.
      blue[i] = a;
    }
  return { color, height, rough, blue, reach: 26, strength: 1.15 };
}
