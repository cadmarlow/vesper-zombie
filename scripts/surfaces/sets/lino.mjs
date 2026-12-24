// Hospital floor: marbled vinyl-asbestos tiles, worn, broken, partly gone.
import { clamp, hash, mix, random, step } from "../sheet.mjs";
import { patchwork, scan } from "../scan.mjs";

export const metres = 2.4;
const SIZE = 400;

export default async function lino(s) {
  const { mm, w } = s,
    wide = metres * 1000,
    r = random(5);
  const grit = patchwork(s, await scan("concrete"), {
    scale: 1.9,
    patch: 300,
    crop: [0, 0, 1024, 730],
    seed: 3,
  });
  const film = patchwork(s, await scan("plaster"), {
    scale: 2.6,
    patch: 420,
    even: 130,
    seed: 9,
  });
  const tile = s.tiling(6, 6, { gap: 1.1, shift: 0.7, turn: 0.0035, seed: 2 });
  const rag = s.fbm(18, { octaves: 5, seed: 11 }),
    wave = s.fbm(190, { octaves: 5, seed: 12 }),
    slow = s.fbm(620, { octaves: 5, seed: 13 });

  // The marble runs one way, and every other tile is laid a quarter turn off.
  const bend = s.fbm(120, { octaves: 3, seed: 14 });
  const veinsY = s.warp(
      s.fbm(26, { octaves: 5, gain: 0.62, seed: 15, stretch: [1, 9] }),
      bend,
      bend,
      9,
    ),
    veinsX = s.warp(
      s.fbm(26, { octaves: 5, gain: 0.62, seed: 16, stretch: [9, 1] }),
      bend,
      bend,
      9,
    );

  // Which tiles are gone, broken, or lost a corner.
  const gone = new Set([27]),
    broken = new Set([4, 13, 23, 30]);
  const shards = s.fracture(150, {
    seed: 22,
    first: 1.8,
    wobble: 0.06,
    spread: 0.9,
  });
  const pieces = s.field((i) => {
    const k = tile.id[i];
    if (gone.has(k)) {
      // A few shards still stick to the glue along the borders.
      const keep = hash(shards.id[i], 1) < 0.5 && tile.edge[i] < 125;
      return keep ? Math.min(tile.edge[i], shards.edge[i] - 0.5) + rag[i] : -4;
    }
    let e = tile.edge[i];
    // Corners snap along a slightly curved line.
    const c = (tile.u[i] > 0 ? 1 : 0) + (tile.v[i] > 0 ? 2 : 0);
    const luck = hash(k * 4 + c, 5);
    if (luck < 0.3) {
      const cut = 18 + 75 * (luck / 0.3) ** 2,
        lean = 0.6 + 0.8 * hash(k * 4 + c, 6);
      const a = SIZE / 2 - Math.abs(tile.u[i]),
        b = SIZE / 2 - Math.abs(tile.v[i]);
      e = Math.min(
        e,
        (a * lean + b / lean - cut) * 0.7 + rag[i] * 2.4 + bend[i] * 9,
      );
    }
    if (broken.has(k)) {
      e = Math.min(e, shards.edge[i] - 0.35);
      if (hash(shards.id[i], 1) < 0.08) e = -3;
    }
    // Nibbled borders.
    return Math.min(
      e,
      tile.edge[i] + 2.4 - 5 * step(0.35, 0.95, rag[i] + 0.35 * wave[i]),
    );
  });

  // Rubber heels and trolley wheels.
  const marks = [],
    force = [];
  for (let k = 0; k < 210; k++) {
    const heavy = r() < 0.16;
    let x = r() * wide,
      y = r() * wide,
      a = r() * 6.28;
    const length = heavy ? 120 + r() * 260 : 14 + 90 * r() ** 2,
      turn = (r() - 0.5) * (heavy ? 0.5 : 1.6),
      width = heavy ? 1.2 + r() * 2 : 1 + 7 * r() ** 2;
    const path = [];
    for (let q = 0; q <= 10; q++) {
      path.push([x, y, width * Math.sin((Math.PI * (q + 0.5)) / 11) ** 0.6]);
      x += (Math.cos(a) * length) / 10;
      y += (Math.sin(a) * length) / 10;
      a += turn / 10;
    }
    marks.push(path);
    force.push(0.12 + 0.88 * r() ** 1.6);
  }
  const heel = s.strokes(marks, 2);
  const cuts = [];
  for (let k = 0; k < 260; k++) {
    const x = r() * wide,
      y = r() * wide,
      a = r() * 6.28,
      l = 20 + 260 * r() ** 3;
    cuts.push([
      [x, y, 0.1],
      [
        x + Math.cos(a) * l * 0.5,
        y + Math.sin(a) * l * 0.5 + (r() - 0.5) * l * 0.08,
        0.35 + r() * 0.3,
      ],
      [x + Math.cos(a) * l, y + Math.sin(a) * l, 0.1],
    ]);
  }
  const scratch = s.strokes(cuts, 1);

  // Dried spills: the dirt gathers in a dark rim.
  const pool = s.rank(s.field((i) => s_pool(i))),
    wetIn = new Uint8Array(s.n),
    wetOut = new Uint8Array(s.n);
  function s_pool(i) {
    return bend[i] * 0.6 + slow[i] + 0.5 * wave[i];
  }
  for (let i = 0; i < s.n; i++) (pool[i] > 0.83 ? wetIn : wetOut)[i] = 1;
  const into = s.distance(wetOut),
    away = s.distance(wetIn);
  const spill = s.field((i) => (into[i] - away[i]) / mm + rag[i] * 2.5);

  // Bitumen spread with a notched trowel, in arcs.
  const comb = s.field((i, x, y) => {
    const a = x / mm + bend[i] * 40,
      b = y / mm;
    return Math.sin(((a + (b * b) / 1400) / 9) * Math.PI * 2 * 0.98);
  });

  const height = s.field(),
    rough = s.field(),
    color = [s.field(), s.field(), s.field()];
  const ivory = [0.345, 0.318, 0.252],
    sage = [0.232, 0.236, 0.196],
    black = [0.042, 0.038, 0.033],
    cement = [0.185, 0.17, 0.145];
  for (let y = 0, i = 0; y < s.h; y++)
    for (let x = 0; x < w; x++, i++) {
      const k = tile.id[i],
        tx = k % 6,
        ty = (k / 6) | 0,
        odd = (tx + ty) & 1;
      const swap = hash(k, 7) < 0.1 ? 1 - odd : odd;
      const a = step(-0.4, 0.4, pieces[i]);
      const vein = (odd ? veinsX : veinsY)[i],
        l = film.l[i],
        g = grit.l[i];
      const shift = 0.9 + 0.2 * hash(k, 8);

      // Loose tiles: a corner stands proud of the floor.
      const lift = hash(k, 9) < 0.34 ? 1.5 + 5 * hash(k, 10) : 0;
      const cx = hash(k, 11) < 0.5 ? -1 : 1,
        cy = hash(k, 12) < 0.5 ? -1 : 1;
      const far = Math.hypot(
        SIZE / 2 - cx * tile.u[i],
        SIZE / 2 - cy * tile.v[i],
      );
      const shard =
        broken.has(k) || gone.has(k) ? (hash(shards.id[i], 2) - 0.5) * 1.6 : 0;
      const body =
        2.6 +
        (hash(k, 13) - 0.5) * 0.7 +
        lift * Math.max(0, 1 - far / 150) ** 2 +
        shard +
        wave[i] * 0.45 +
        vein * 0.025 +
        grit.height[i] * 0.05 -
        0.5 * (1 - step(0, 2.2, pieces[i])) ** 2 -
        (scratch.d[i] < 0 ? 0.12 : 0);
      // Grey screed shows where the bitumen came off with the tile.
      const patch =
        step(-0.25, 0.5, 1.5 * wave[i] + 0.8 * slow[i] + 0.3 * rag[i]) * 0.85;
      const glue =
        mix(
          0.45 + 0.55 * comb[i] * (0.6 + 0.6 * wave[i]),
          0.1 + 0.25 * grit.height[i],
          patch,
        ) +
        rag[i] * 0.16;
      height[i] = mix(glue, body, a);

      const heelAt =
        heel.k[i] >= 0
          ? force[heel.k[i]] *
            (1 - step(-1.6, 0.6, heel.d[i])) *
            step(
              -0.7,
              0.75,
              rag[i] * 1.1 + 0.5 * Math.sin(heel.s[i] * 7 + heel.k[i]),
            )
          : 0;
      const wear = step(0.75, 1.3, l);
      const joint =
        Math.exp(-Math.max(0, tile.edge[i]) / 9) *
        (0.55 + 0.6 * step(-0.5, 0.6, wave[i]));
      const rim =
          Math.exp(-((spill[i] / 3.2) ** 2)) *
          step(-0.7, 0.4, wave[i] + rag[i] * 0.4),
        inside = step(-1, 3, spill[i]);
      const dirt = clamp(
        joint * 0.75 + (1 - wear) * 0.28 + rim * 0.55 + inside * 0.24,
      );
      for (let c = 0; c < 3; c++) {
        const chroma = mix(l, [film.r, film.g, film.b][c][i], 0.4);
        let v = (swap ? sage : ivory)[c] * shift;
        v *= 1 + vein * 0.17 + (vein > 0.55 ? 0.16 * (vein - 0.55) : 0);
        v *= (0.52 + 0.48 * chroma) * (0.72 + 0.28 * g);
        v *= mix(1, [0.5, 0.41, 0.3][c], dirt);
        if (scratch.d[i] < 0.25)
          v = mix(
            v,
            ivory[c] * 1.5,
            0.35 * (1 - step(-0.1, 0.25, scratch.d[i])),
          );
        v = mix(v, [0.022, 0.02, 0.019][c], heelAt * 0.85);
        // Dust greys the crests of the glue.
        let below = mix(
          black[c] * (0.7 + 0.9 * step(0.1, 0.9, comb[i])),
          cement[c] * (0.4 + 0.6 * g),
          patch,
        );
        below =
          mix(
            below,
            [0.15, 0.135, 0.11][c],
            0.4 + 0.35 * step(0.6, 1.2, chroma),
          ) *
          (0.6 + 0.4 * chroma);
        color[c][i] = mix(below, v, a);
      }
      rough[i] = mix(
        mix(0.52, 0.9, patch),
        0.36 +
          0.2 * wear +
          0.2 * joint +
          0.1 * vein * 0.4 +
          heelAt * 0.12 -
          inside * 0.08 +
          rim * 0.12 +
          0.1 * (g < 0.8 ? 1 : 0),
        a,
      );
    }
  return { color, height, rough, reach: 24 };
}
