// Wall of an ossuary: the ends of long bones stacked in courses, the way monks
// did it. Knees, hips, shins, shoulders, snapped shafts, and smaller bones
// pushed into what was left. Each is sculpted whole (relics.mjs), leans its
// own way, and the heap is shaken until they hold each other.
import { ENDS } from "../relics.mjs";
import { patchwork, scan } from "../scan.mjs";
import { wall } from "../sculpt.mjs";
import { clamp, hash, mix, random, step } from "../sheet.mjs";

export const metres = 1;
/** The heights that shape the walls themselves (scripts/decor/remains). */
export const relief = { file: "../decor/remains/ossuary.png", deep: 78 };
/** Past this depth, in millimetres, there is only the dark. */
const LOW = -58;

// What each course is made of, and what is pushed into the holes.
const COURSE = [
  ["knee", 0.42],
  ["hip", 0.2],
  ["shin", 0.2],
  ["shoulder", 0.12],
  ["elbow", 0.06],
];
const FILL = [
  ["knob", 0.5],
  ["shaft", 0.34],
  ["elbow", 0.16],
];
const pick = (table, luck) => {
  for (const [name, share] of table) if ((luck -= share) < 0) return name;
  return table[0][0];
};
/** Room taken by each bone, in millimetres. */
const ROOM = Object.fromEntries(
  Object.entries(ENDS).map(([name, { discs }]) => [
    name,
    discs.map((disc) => disc.map((v) => v * 10)),
  ]),
);

/** Lays the courses, then shakes them until nobody stands in anybody. */
function stack(wide, tall, seed, base) {
  const r = random(seed),
    bell = () => (r() + r() + r() - 1.5) / 0.87;
  const rows = 16,
    pitch = tall / rows,
    bones = [];
  for (let row = 0; row < rows; row++) {
    const line = [];
    let sum = 0;
    while (sum < wide * 1.05 - 34) {
      const shape = pick(COURSE, r()),
        upright = r() < 0.12,
        scale = 0.9 + 0.2 * r();
      const discs = ROOM[shape],
        at = upright ? 1 : 0;
      const size =
        (Math.max(...discs.map((d) => d[at] + d[2])) -
          Math.min(...discs.map((d) => d[at] - d[2]))) *
        scale *
        0.96;
      line.push({ shape, upright, scale, size });
      sum += size;
    }
    let x = r() * wide;
    for (const { shape, upright, scale, size } of line) {
      const share = (size * wide) / sum;
      bones.push({
        shape,
        scale,
        x: x + share / 2,
        y: (row + 0.5) * pitch + bell() * 5,
        turn:
          bell() * 0.2 +
          (r() < 0.42 ? Math.PI : 0) +
          (upright ? Math.PI / 2 : 0),
        // Some were pushed in, some have slid out.
        deep: base + bell() * 6 - (r() < 0.12 ? 9 + 12 * r() : 0),
        flip: r() < 0.5 ? -1 : 1,
        lean: [bell() * 0.13, bell() * 0.13],
        luck: r(),
      });
      x += share;
    }
  }
  const wrap = (d, size) => d - Math.round(d / size) * size;
  for (let turn = 0; turn < 260; turn++) {
    // The room each one wants grows until the gaps are gone.
    const grow = 0.9 + 0.07 * Math.min(1, turn / 180);
    for (const b of bones) {
      const c = Math.cos(b.turn),
        s = Math.sin(b.turn);
      b.discs = ROOM[b.shape].map(([x, y, q]) => [
        (x * b.flip * c - y * s) * b.scale,
        (x * b.flip * s + y * c) * b.scale,
        q * b.scale * grow,
      ]);
      b.push = [0, 0, 0];
    }
    for (let i = 0; i < bones.length; i++)
      for (let j = i + 1; j < bones.length; j++) {
        const a = bones[i],
          b = bones[j],
          dx = wrap(b.x - a.x, wide),
          dy = wrap(b.y - a.y, tall);
        if (dx * dx + dy * dy > 110 * 110) continue;
        for (const [ax, ay, ar] of a.discs)
          for (const [bx, by, br] of b.discs) {
            const ex = dx + bx - ax,
              ey = dy + by - ay,
              l = Math.hypot(ex, ey) || 1e-3,
              over = ar + br - l;
            if (over <= 0) continue;
            const nx = (ex / l) * over * 0.16,
              ny = (ey / l) * over * 0.16;
            a.push[0] -= nx;
            a.push[1] -= ny;
            a.push[2] -= (ax * ny - ay * nx) / 700;
            b.push[0] += nx;
            b.push[1] += ny;
            b.push[2] += (bx * ny - by * nx) / 700;
          }
      }
    for (const b of bones) {
      b.x += clamp(b.push[0], -3, 3);
      b.y += clamp(b.push[1], -3, 3);
      b.turn += clamp(b.push[2], -0.05, 0.05);
    }
  }
  return bones;
}

/** Small ones pushed deep into the holes the courses left. */
function wedge(bones, wide, tall) {
  const r = random(77),
    fill = [];
  const wrap = (d, size) => d - Math.round(d / size) * size;
  for (let k = 0; k < 5200; k++) {
    const x = r() * wide,
      y = r() * tall;
    let room = 40;
    for (const b of bones)
      for (const [dx, dy, q] of b.discs)
        room = Math.min(
          room,
          Math.hypot(wrap(b.x + dx - x, wide), wrap(b.y + dy - y, tall)) - q,
        );
    for (const b of fill)
      room = Math.min(
        room,
        Math.hypot(wrap(b.x - x, wide), wrap(b.y - y, tall)) - 13 * b.scale,
      );
    if (room < 3.4) continue;
    fill.push({
      shape: pick(FILL, r()),
      scale: clamp(room / 9, 0.55, 1.15),
      x,
      y,
      turn: r() * 6.283,
      deep: -14 + r() * 12,
      flip: 1,
      lean: [(r() - 0.5) * 0.4, (r() - 0.5) * 0.4],
      luck: r(),
    });
  }
  return fill;
}

export default async function ossuary(s) {
  const { w, h, mm } = s;
  const wave = s.fbm(420, { octaves: 4, seed: 5 }),
    mid = s.fbm(60, { octaves: 6, seed: 6, gain: 0.56 }),
    lump = s.fbm(26, { octaves: 3, seed: 16, gain: 0.5 }),
    rag = s.fbm(9, { octaves: 5, seed: 7, gain: 0.6 }),
    fine = s.fbm(2.4, { octaves: 2, seed: 8, gain: 0.7 });
  const film = patchwork(s, await scan("plaster"), {
    scale: 0.42,
    patch: 90,
    even: 120,
    seed: 3,
  });
  const soil = patchwork(s, await scan("concrete"), {
    scale: 0.4,
    patch: 80,
    crop: [0, 0, 1024, 730],
    even: 90,
    seed: 4,
  });
  const sponge = s.cells(1.7, { seed: 10, jitter: 1 }),
    pore = s.cells(4.6, { seed: 11, jitter: 1 }),
    split = s.fracture(38, { seed: 9, wobble: 0.2, spread: 1.2 });

  // The wall is thick: behind the first bones, others show in the dark.
  const front = stack(w / mm, h / mm, 4127, 12),
    behind = stack(w / mm, h / mm, 91, -24),
    bones = [...front, ...wedge(front, w / mm, h / mm), ...behind];
  const strip = ({ discs, push, ...bone }) => bone;
  const { z, down, id } = await wall(bones.map(strip), w, h, mm, LOW);

  const open = s.rank(s.field((i) => mid[i] + 0.3 * lump[i] + 0.4 * rag[i])),
    near = s.blur(z, 5 * mm),
    wide = s.blur(z, 22 * mm);
  const height = s.field(),
    rough = s.field(),
    color = [s.field(), s.field(), s.field()];
  // Tea, ash, old ivory, umber, and a few that have been through a fire.
  const palette = [
    [0.318, 0.238, 0.15],
    [0.29, 0.238, 0.172],
    [0.378, 0.302, 0.2],
    [0.245, 0.173, 0.103],
    [0.33, 0.262, 0.178],
    [0.13, 0.088, 0.054],
  ];
  for (let y = 0, i = 0; y < h; y++)
    for (let x = 0; x < w; x++, i++) {
      const k = id[i],
        on = k >= 0,
        depth = clamp((z[i] + 34) / 46),
        // Below the joint itself the bone is rough and full of holes.
        flank = on ? step(14, 30, down[i] + 3 * rag[i]) : 0;
      // How it faces the sky: rows climb the wall.
      const up = clamp((z[i] - z[((y + 3) % h) * w + x]) / (6 / mm), -1, 1),
        proud = clamp((z[i] - near[i]) / 7, -1, 1),
        sunk = clamp((wide[i] - z[i]) / 26);
      const worn = on
        ? step(0.84, 0.95, open[i] + 0.16 * (hash(k, 4) - 0.6) + 0.05 * proud)
        : 0;
      const hole =
        worn *
        step(0.1, 0.45, sponge.edge[i]) *
        (0.35 + 0.65 * hash(sponge.id[i], 1));
      const pin =
        on && hash(pore.id[i], 1) < 0.12 + 0.4 * flank
          ? 1 - step(0.2, 0.4 + 0.75 * hash(pore.id[i], 2) ** 2, pore.near[i])
          : 0;
      const crack =
        on && hash(k, 6) > 0.5
          ? (1 - step(0.05, 0.3, split.major[i])) *
            step(-0.3, 0.4, mid[i] + lump[i] * 0.5)
          : 0;
      height[i] = on
        ? z[i] +
          lump[i] * 0.5 +
          rag[i] * (0.2 + 0.4 * flank) +
          fine[i] * 0.08 +
          film.height[i] * 0.34 -
          worn * (0.7 + 0.3 * rag[i]) -
          hole * 0.9 -
          pin * 0.8 -
          crack * 0.8
        : LOW + mid[i] * 2 + rag[i] * 1.4 + soil.height[i];
      const tint = palette[hash(k, 9) < 0.03 ? 5 : Math.floor(hash(k, 8) * 5)],
        tone = 0.62 + 0.52 * hash(k, 10);
      const stain = step(
        0.12,
        1,
        0.36 +
          0.45 * lump[i] +
          0.85 * (1 - film.l[i]) +
          0.28 * rag[i] +
          0.25 * wave[i] +
          0.4 * flank +
          0.5 * sunk -
          0.22 * up,
      );
      // What stands out kept its polish. Dust, soot and damp have the rest.
      const lit = step(0.05, 0.95, depth) * (1 - 0.55 * sunk);
      for (let c = 0; c < 3; c++) {
        const chroma = mix(film.l[i], [film.r, film.g, film.b][c][i], 0.6);
        let v = tint[c] * tone * (0.5 + 0.5 * chroma) * (1 + 0.06 * fine[i]);
        v *= 1 + 0.3 * Math.max(0, proud);
        v = mix(
          v,
          [0.122, 0.079, 0.043][c] * (0.4 + 0.6 * soil.l[i]),
          stain * 0.72,
        );
        v = mix(
          v,
          [0.31, 0.28, 0.232][c] * (0.7 + 0.3 * soil.l[i]),
          0.45 * step(0.15, 0.8, up + 0.2 * lump[i]) * depth,
        );
        v = mix(v, [0.3, 0.212, 0.122][c] * tone, worn * 0.5);
        v *= 0.82 + 0.18 * step(-0.9, 0.1, up);
        v *= mix(
          1,
          [0.2, 0.15, 0.12][c],
          clamp(hole * 0.9 + crack * 0.8 + pin),
        );
        v *= mix([0.52, 0.42, 0.34][c], 1, lit) * (0.05 + 0.95 * lit);
        color[c][i] = on ? v : [0.009, 0.007, 0.0055][c] * (0.5 + soil.l[i]);
      }
      rough[i] = on
        ? clamp(
            0.72 -
              0.22 * step(0.1, 0.8, proud) * (1 - worn) * (1 - 0.6 * stain) +
              0.16 * stain +
              0.16 * worn +
              0.14 * (1 - depth) +
              0.05 * fine[i],
            0.42,
            0.97,
          )
        : 0.97;
    }
  return {
    color,
    height,
    rough,
    reach: 60,
    strength: 1.35,
    gain: 1,
    floor: 0.004,
  };
}
