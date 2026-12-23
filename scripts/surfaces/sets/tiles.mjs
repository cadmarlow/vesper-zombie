// White glazed wall tiles, 15 cm: crazed, chipped, some fallen off their bed.
import { clamp, hash, mix, random, step } from "../sheet.mjs";
import { patchwork, scan } from "../scan.mjs";

export const metres = 1.2;
const SIDE = 8;

export default async function tiles(s) {
  const { mm, w } = s,
    r = random(31);
  const bed = patchwork(s, await scan("concrete"), {
    scale: 1.1,
    patch: 170,
    crop: [0, 0, 1024, 730],
    seed: 3,
  });
  const film = patchwork(s, await scan("plaster"), {
    scale: 1.5,
    patch: 260,
    even: 150,
    seed: 9,
  });
  const tile = s.tiling(SIDE, SIDE, {
    gap: 3.2,
    shift: 0.45,
    turn: 0.004,
    seed: 4,
  });
  const rag = s.fbm(12, { octaves: 5, seed: 11 }),
    wave = s.fbm(130, { octaves: 5, seed: 12 }),
    fine = s.fbm(5, { octaves: 3, seed: 13 });

  const fallen = new Set([13, 34]),
    halves = new Set([47]),
    cracked = new Set([5, 9, 26, 38, 47, 59]);
  const shards = s.fracture(80, {
    seed: 6,
    first: 2,
    wobble: 0.07,
    spread: 1,
  });
  // Glaze crazing: a net of hairlines, denser on some tiles.
  const craze = s.fracture(10.5, {
    seed: 7,
    first: 6,
    wobble: 0.14,
    spread: 0.6,
    finer: s.field((i) => 0.7 + 1.3 * hash(tile.id[i], 21)),
  });
  // Knocks on the borders tear shells out of the glaze.
  const knocks = [];
  for (let k = 0; k < 130; k++) {
    const line = Math.floor(r() * SIDE) * 150,
      along = r() * 1200,
      size = 1 + 15 * r() ** 4,
      off = (r() < 0.5 ? -1 : 1) * (1 + size * 0.25);
    const [x, y] = r() < 0.5 ? [line + off, along] : [along, line + off];
    const a = r() * 6.28;
    knocks.push([
      [x, y, size],
      [
        x + Math.cos(a) * size * 0.8,
        y + Math.sin(a) * size * 0.8,
        size * (0.4 + r() * 0.5),
      ],
    ]);
  }
  const bite = s.strokes(knocks, 10);
  const shell = s.field((i) => bite.d[i] + rag[i] * 2.6);

  // What is left of each tile: positive inside the glazed plate.
  const plate = s.field((i) => {
    const k = tile.id[i];
    if (fallen.has(k))
      return hash(shards.id[i], 1) < 0.16 && tile.edge[i] < 40
        ? Math.min(tile.edge[i], shards.edge[i] + rag[i])
        : -6;
    let e = tile.edge[i];
    if (cracked.has(k)) {
      e = Math.min(e, shards.edge[i] + 0.05 + 0.12 * rag[i]);
      if (halves.has(k) && hash(shards.id[i], 1) < 0.34) return -5;
    }
    return e;
  });

  // Rust weeps from a few joints and holes; lime weeps from others.
  const weep = (count, seed, length, wander) => {
    const q = random(seed),
      source = s.field();
    for (let k = 0; k < count; k++) {
      const x = Math.floor(q() * w),
        y = Math.round((Math.floor(q() * SIDE) * 150 + 1.5) * mm),
        half = (1 + 7 * q() ** 2) * mm,
        power = 0.35 + 0.65 * q();
      for (let d = -Math.ceil(half); d <= half; d++)
        source[(y % s.h) * w + ((x + d + w) % w)] =
          power * (0.55 + 0.45 * Math.cos((d / half) * 1.4));
    }
    return s.blur(s.drain(source, length, { seed, wander, size: 90 }), 0.7);
  };
  const rust = weep(26, 41, 120, 0.22),
    lime = weep(20, 42, 90, 0.3),
    soot = weep(46, 43, 150, 0.35);

  const height = s.field(),
    rough = s.field(),
    color = [s.field(), s.field(), s.field()];
  const glaze = [0.64, 0.632, 0.575],
    biscuit = [0.47, 0.37, 0.25],
    // Limed over: a dark bed would show the tile from across the room.
    mortar = [0.52, 0.49, 0.425],
    grout = [0.2, 0.185, 0.155];
  for (let y = 0, i = 0; y < s.h; y++)
    for (let x = 0; x < w; x++, i++) {
      const k = tile.id[i],
        on = step(-0.25, 0.25, plate[i]),
        l = film.l[i],
        g = bed.l[i];
      const joint = tile.edge[i] < 0 ? 1 : 0;
      const hole = on < 0.5 && !joint ? 1 : 0;

      // Pressed tiles: soft cushion edge, slight tilt, orange peel.
      const e = Math.max(0, tile.edge[i]);
      const cushion = -0.95 * Math.max(0, 1 - e / 4.2) ** 2.2;
      const lean =
        ((hash(k, 1) - 0.5) * tile.u[i] + (hash(k, 2) - 0.5) * tile.v[i]) *
        0.017;
      const chip = on * (1 - step(-0.5, 0.35, shell[i]));
      const slab = cracked.has(k)
        ? (hash(shards.id[i], 3) - 0.5) * 0.7 +
          (hash(shards.id[i], 4) - 0.5) * tile.u[i] * 0.006
        : 0;
      let z =
        6 +
        (hash(k, 3) - 0.5) * 1.1 +
        cushion +
        lean +
        slab +
        wave[i] * 0.05 +
        fine[i] * 0.012 +
        rag[i] * 0.01;
      z -=
        chip *
        (0.6 + Math.min(1.6, Math.max(0, -shell[i]) * 0.35) + 0.25 * rag[i]);
      // Joint: crumbly, washed out in places. Hole: combed mortar.
      const lost = step(0.1, 0.7, wave[i] + rag[i] * 0.45);
      const jz = 4.6 - 2.6 * lost + rag[i] * 0.45 + bed.height[i] * 0.3;
      const ridge = Math.abs((((y / mm + wave[i] * 7) / 7.5) % 1) - 0.5) * 2;
      const spall = step(0.2, 0.6, wave[i] * 0.8 + rag[i] * 0.5);
      const hz =
        mix(1.6 * step(0.25, 0.8, ridge), -1.8, spall) +
        rag[i] * 0.5 +
        bed.height[i] * 0.55;
      z = mix(joint ? jz : hz, z, on);
      height[i] = z;

      // Mould creeps from the joints over the glaze.
      const foul = step(-0.15, 0.75, wave[i] + 0.25 * rag[i]);
      const creep = clamp(
        Math.exp(-e / (2.4 + 13 * foul * foul)) *
          (0.55 + 0.9 * rag[i]) *
          (0.8 + 0.6 * foul),
      );
      const veil = clamp(
        step(0.3, 1.1, 1.5 - l + 0.4 * wave[i]) * 0.8 +
          0.45 * soot[i] +
          0.25 * foul * step(-20, 75, tile.v[i]),
      );
      const lines =
        (1 - step(0.05, 0.42, craze.edge[i])) *
        step(0.25, 0.85, hash(k, 21) + 0.35 * wave[i] + 0.25 * creep);
      const crack = cracked.has(k) ? 1 - step(0.02, 0.5, shards.edge[i]) : 0;
      const tone = 0.9 + 0.14 * hash(k, 5),
        yellow = hash(k, 6) ** 2;
      const old = step(0.35, 0.7, 0.5 - wave[i] * 0.7 + rag[i] * 0.3);
      for (let c = 0; c < 3; c++) {
        const chroma = mix(l, [film.r, film.g, film.b][c][i], 0.5);
        let v = glaze[c] * tone * mix(1, [1, 0.95, 0.78][c], yellow);
        v *= 0.86 + 0.14 * chroma;
        v *= mix(1, [0.52, 0.42, 0.28][c], lines * 0.75);
        const body = biscuit[c] * (0.55 + 0.45 * g) * mix(1, 0.55, veil);
        v = mix(v, body, chip);
        v *= mix(1, [0.42, 0.36, 0.265][c], veil * 0.75);
        v *= mix(1, [0.1, 0.095, 0.08][c], creep * 0.9);
        v *= 1 - 0.8 * crack;
        const seam =
          mix(
            [0.034, 0.033, 0.028][c],
            grout[c] * (0.45 + 0.55 * g),
            old * 0.55,
          ) *
          (1 - 0.45 * lost);
        const under =
          mortar[c] *
          (0.35 + 0.65 * g) *
          (0.5 + 0.5 * chroma) *
          mix(1, [0.5, 0.44, 0.35][c], 0.18 + 0.4 * (1 - old));
        v = mix(joint ? seam : under, v, on);
        v *= mix(
          1,
          [0.5, 0.215, 0.07][c],
          clamp(rust[i] * 1.5 * (0.45 + 0.6 * chroma)),
        );
        v = mix(
          v,
          [0.46, 0.44, 0.38][c],
          clamp(lime[i] * 0.42 * (0.3 + g * 0.7)) * (on ? 1 : 0.4),
        );
        color[c][i] = v;
      }
      const shine =
        0.1 +
        0.055 * hash(k, 7) +
        0.34 * veil +
        0.4 * creep +
        0.28 * clamp(rust[i] + lime[i]) +
        0.06 * lines +
        0.05 * step(0.9, 1.2, l);
      rough[i] = mix(
        joint ? mix(0.55, 0.85, old) : 0.92,
        mix(shine, 0.86, chip),
        on,
      );
      if (hole) rough[i] = 0.92;
    }
  return { color, height, rough, reach: 14, strength: 1.1 };
}
