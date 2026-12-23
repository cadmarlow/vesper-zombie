// Cast concrete that kept the print of its boards: grain, grout fins in the
// joints, tie holes, air bubbles. Damp, lime and rusting bars did the rest.
import { clamp, fault, hash, mix, random, step } from "../sheet.mjs";
import { patchwork, scan } from "../scan.mjs";
import { stamp } from "../stamps.mjs";

export const metres = 2.4;

const ROWS = 12;

// The photo of the planks, laid down like the boards of the mould.
function lying({ n, rgb, height }) {
  const turn = (f) =>
    Float32Array.from(f, (_, i) => f[(i % n) * n + ((i / n) | 0)]);
  return { n, rgb: rgb.map(turn), height: turn(height) };
}

// Boards run along x, none quite as wide as the next, butted here and there.
// For each pixel: its board, and the distance (mm) to the bed joint and to the
// end of the board.
function boards(s, r, sway) {
  const wide = metres * 1000;
  const widths = Array.from({ length: ROWS }, () => 170 + 60 * r()),
    total = widths.reduce((a, b) => a + b);
  let sum = 0;
  const beds = widths.map((v) => (sum += (v * wide) / total));
  const ends = beds.map(() => {
    const first = r() * wide;
    return [first, r() < 0.55 ? wide * (0.36 + 0.28 * r()) : wide];
  });
  const id = new Int32Array(s.n),
    bed = s.field(),
    end = s.field();
  const wrap = (v) => ((v % wide) + wide) % wide;
  for (let y = 0, i = 0; y < s.h; y++)
    for (let x = 0; x < s.w; x++, i++) {
      const v = wrap(y / s.mm + 90 + sway[i]);
      let row = 0;
      while (row < ROWS - 1 && v > beds[row]) row++;
      const u = wrap(x / s.mm - ends[row][0]),
        cut = ends[row][1];
      const second = u > cut ? 1 : 0;
      id[i] = row * 2 + second;
      bed[i] = Math.min(v - (row ? beds[row - 1] : 0), beds[row] - v);
      end[i] = second ? Math.min(u - cut, wide - u) : Math.min(u, cut - u);
    }
  return { id, bed, end, beds, ends, count: ROWS * 2 };
}

// What the planks printed: fibres that part around the knots, and the rings
// of the knots themselves.
function fibres(s, r) {
  const wide = metres * 1000;
  const part = s.field(),
    ring = s.field(),
    knot = s.field();
  for (let k = 0; k < 26; k++) {
    const size = 7 + 12 * r() ** 1.5,
      pitch = 2.8 + 1.4 * r();
    stamp(
      s,
      r() * wide,
      r() * wide,
      (r() - 0.5) * 0.12,
      size * 7,
      (i, u, v) => {
        const round = Math.hypot(u / 1.5, v),
          near = Math.exp(-((u / (size * 2.8)) ** 2));
        const from = Math.sqrt(Math.max(0, v * v - size * size * near));
        const shift =
          (Math.sign(v) * from - v) * (1 - step(4, 7, round / size));
        if (Math.abs(shift) > Math.abs(part[i])) part[i] = shift;
        const inside = 1 - step(0.75, 1.05, round / size);
        if (inside > knot[i]) {
          knot[i] = inside;
          ring[i] = Math.cos((round / pitch) * Math.PI * 2);
        }
      },
    );
  }
  const still = s.field();
  const lines = [
    [4.2, 90, 1],
    [11, 60, 0.8],
    [34, 34, 0.6],
  ].map(([size, long, share], q) => {
    const f = s.fbm(size, { octaves: 2, seed: 60 + q, stretch: [long, 1] });
    return s.warp(f, still, part, 1).map((v) => v * share);
  });
  const line = s.field((i) =>
    mix((lines[0][i] + lines[1][i] + lines[2][i]) / 1.4, ring[i], knot[i]),
  );
  return { line, knot };
}

export default async function formwork(s) {
  const r = random(83),
    wide = metres * 1000;
  const wave = s.fbm(420, { octaves: 5, seed: 2 }),
    even = s.blur(wave, 330),
    mid = s.fbm(95, { octaves: 6, seed: 3, gain: 0.55 }),
    rag = s.fbm(16, { octaves: 5, seed: 4, gain: 0.6 }),
    fine = s.fbm(5, { octaves: 3, seed: 5, gain: 0.7 });
  const sway = s
    .fbm(900, { octaves: 2, seed: 6, stretch: [1.4, 1] })
    .map((v) => v * 4);
  const board = boards(s, r, sway);

  const plank = patchwork(s, lying(await scan("wood")), {
    scale: 1.3,
    patch: 420,
    crop: [100, 476, 420, 240],
    turn: "half",
    even: 40,
    seed: 7,
    ids: board,
  });
  const skin = patchwork(s, await scan("plaster"), {
    scale: 1.5,
    patch: 330,
    even: 110,
    seed: 8,
  });
  const sand = patchwork(s, await scan("concrete"), {
    scale: 0.8,
    patch: 140,
    crop: [0, 0, 1024, 730],
    seed: 9,
  });
  const veil = patchwork(s, await scan("plaster"), {
    scale: 3.4,
    patch: 560,
    even: 200,
    seed: 10,
  });

  const print = fibres(s, r);

  // Air bubbles gather in the upper half of each lift.
  const crowd = s.rank(s.field((i) => 0.6 * (wave[i] - even[i]) + mid[i]));
  const bubbles = [
    [13, 0.7, 2.6, 0.34, 1.5],
    [37, 1.4, 5.2, 0.3, 2.8],
  ].map(([size, a, b, chance, depth], q) => {
    const c = s.cells(size, { seed: 20 + q, jitter: 1 });
    return s.field((i) => {
      const k = c.id[i];
      if (hash(k, 1) > chance * (0.2 + 1.3 * step(0.35, 0.95, crowd[i])))
        return 0;
      const R = mix(a, b, hash(k, 2) ** 2.2) * (1 + 0.3 * rag[i]);
      return depth * (1 - step(0.45, 1.05, c.near[i] / R));
    });
  });

  // Ties held the two sides of the mould together: a regular grid of holes,
  // some of them stopped with mortar.
  const tie = s.field(99),
    plug = s.field();
  for (let k = 0; k < 9; k++) {
    const x = 400 + 800 * (k % 3) + (r() - 0.5) * 14,
      row = 1 + 4 * Math.floor(k / 3),
      y = (board.beds[row] + board.beds[row - 1]) / 2 - 90 + (r() - 0.5) * 16,
      size = 11.5 + 2 * r(),
      full = r() < 0.45;
    stamp(s, x, y, 0, size * 3, (i, u, v) => {
      const d = Math.hypot(u, v) - size + rag[i] * 0.9;
      if (d < tie[i]) {
        tie[i] = d;
        plug[i] = full ? 1 : 0;
      }
    });
  }
  // Nails left their heads beside the ends of the boards.
  const nail = s.field();
  board.ends.forEach(([first, cut], row) => {
    const top = row ? board.beds[row - 1] : 0,
      tall = board.beds[row] - top;
    for (const x of cut < wide ? [first, first + cut] : [first])
      for (const side of [-1, 1])
        for (const share of [0.22, 0.78])
          stamp(
            s,
            x + side * (22 + 14 * r()),
            top + tall * share - 90 + (r() - 0.5) * 18,
            0,
            6,
            (i, u, v) => {
              nail[i] = Math.max(nail[i], 1 - step(2.6, 3.9, Math.hypot(u, v)));
            },
          );
  });

  // Shrinkage: long hairlines, mostly across the boards.
  const lines = [];
  for (let k = 0; k < 9; k++) {
    const x = r() * wide,
      y = ((k + r()) * wide) / 9,
      a = (r() < 0.7 ? Math.PI / 2 : 0) + (r() - 0.5) * 0.7,
      long = 380 + 1000 * r() ** 1.5;
    lines.push(
      ...fault(
        r,
        [x, y],
        [x + Math.cos(a) * long, y + Math.sin(a) * long],
        0.8 + 0.5 * r(),
        { rough: 0.16, branches: r() < 0.35 ? 1 : 0, pace: 7 },
      ),
    );
  }
  const hair = s.strokes(lines, 40);

  // Bars laid too near the face rusted, swelled and burst the concrete off,
  // one bite after the other. The outer layer of bars runs like the boards,
  // which also hides the wounds among the joints when the sheet repeats. Some
  // stop short of the bar.
  const bursts = [],
    rods = [];
  for (let k = 0; k < 7; k++) {
    const x = (((k * 3) % 7) + 0.15 + 0.7 * r()) * (wide / 7),
      y = ((k + 0.1 + 0.8 * r()) * wide) / 7,
      a = (r() - 0.5) * 0.07,
      size = 24 + 30 * r() ** 1.4;
    const at = (t, off) => [
      x + Math.cos(a) * t - Math.sin(a) * off,
      y + Math.sin(a) * t + Math.cos(a) * off,
    ];
    const bites = 2 + Math.floor(3 * r());
    for (let q = 0; q < bites; q++) {
      const t = (q - (bites - 1) / 2 + (r() - 0.5) * 0.5) * size * 1.3,
        off = (r() - 0.5) * size * 0.7,
        big = size * (0.6 + 0.65 * r());
      bursts.push([
        [...at(t, off), big],
        [...at(t + big * 0.4, off + big * (r() - 0.5)), big * 0.7],
      ]);
    }
    if (k % 3 < 2)
      rods.push([
        [...at(-size * 5, 0), 5],
        [...at(size * 5, 0), 5],
      ]);
  }
  const burst = s.strokes(bursts, 70),
    rod = s.strokes(rods, 30);
  // It breaks along the stones inside: the outline is made of short facets.
  const facet = s.cells(31, { seed: 31, jitter: 1 }),
    pebble = s.cells(12.5, { seed: 32, jitter: 1 });
  const wound = s.field(
    (i) =>
      burst.d[i] + (hash(facet.id[i], 1) - 0.5) * 22 + mid[i] * 12 + rag[i] * 3,
  );
  // The hard skin of the cement came off in thin scales over sandy concrete.
  const scale = s.rank(
    s.field(
      (i) =>
        0.85 * mid[i] -
        0.55 * (wave[i] - even[i]) +
        0.42 * rag[i] +
        (hash(facet.id[i], 5) - 0.5) * 0.5,
    ),
  );
  // Honeycomb: the grout ran out at a joint and left the gravel bare.
  const starved = s.rank(
    s.field(
      (i) =>
        0.9 * Math.exp(-board.bed[i] / 22) +
        0.8 * mid[i] +
        0.5 * (wave[i] - even[i]) +
        0.22 * rag[i],
    ),
  );

  // Water comes out at the joints, the cracks and the holes, brings lime with
  // it, and rust where it passed a bar.
  const thread = s.fbm(17, { octaves: 3, seed: 41, stretch: [1, 6] }),
    source = s.rank(
      s.field((i) => 0.8 * mid[i] + 0.6 * (wave[i] - even[i]) + 0.3 * rag[i]),
    );
  const mouth = s.field((i) =>
    Math.max(
      1 - step(1, 4, board.bed[i]),
      1 - step(0, 3, hair.d[i]),
      1 - step(-2, 2, tie[i]),
    ),
  );
  const iron = s.field(
    (i) => (1 - step(-1, 1, rod.d[i])) * (1 - step(-9, -4, wound[i])),
  );
  const drops = s.field((i) =>
    clamp(
      mouth[i] * step(0.42, 0.9, source[i]) * step(0, 0.75, thread[i]) +
        0.6 * iron[i] * step(-0.4, 0.5, thread[i]),
    ),
  );
  const trickle = s.smear(
    s.drain(drops, 230, { seed: 42, wander: 0.35, size: 150 }),
    2.4,
    5,
  );
  const leach = s.rank(
    s.field((i) => mid[i] - 0.6 * (wave[i] - even[i]) + 0.35 * rag[i]),
  );
  const lime = s.field((i) => {
    const crackle = Math.exp(-Math.max(0, hair.d[i]) / 5),
      seep = 0.8 * Math.exp(-board.bed[i] / 7);
    return (
      step(0.5, 0.92, leach[i]) *
      step(0.4, 0.8, Math.max(crackle, seep) + 0.3 * rag[i] + 0.22 * fine[i])
    );
  });
  const crust = s.smear(
    s.drain(
      lime.map((v, i) => (v > 0.6 ? v * step(0.1, 0.9, thread[i]) : 0)),
      85,
      { seed: 43, wander: 0.25, size: 90 },
    ),
    1.6,
    3,
  );
  const damp = s.rank(
    s.field(
      (i) =>
        0.7 * (wave[i] - even[i]) +
        0.5 * mid[i] +
        0.8 * (1 - veil.l[i]) +
        0.16 * rag[i],
    ),
  );

  const height = s.field(),
    rough = s.field(),
    color = [s.field(), s.field(), s.field()];
  const cement = [0.352, 0.33, 0.288],
    inside = [0.3, 0.274, 0.228],
    salt = [0.55, 0.54, 0.495],
    rust = [0.104, 0.064, 0.042];
  // As pale as the face on the whole: from afar a wound must not stand out.
  const gravel = [
    [0.34, 0.313, 0.265],
    [0.26, 0.246, 0.22],
    [0.39, 0.36, 0.302],
    [0.248, 0.208, 0.16],
  ];
  for (let i = 0; i < s.n; i++) {
    const k = board.id[i],
      bed = board.bed[i],
      end = board.end[i];
    // Grout that leaked between two boards stands as a thin broken fin.
    const kept = step(-0.35, 0.5, mid[i] + 0.8 * rag[i] + 0.3);
    const fin =
      kept *
      Math.max(
        Math.exp(-((bed / 1.9) ** 2)),
        0.7 * Math.exp(-((end / 1.7) ** 2)),
      );
    const level =
      (hash(k, 1) - 0.5) * 2.2 * step(0, 4, Math.min(bed, end)) +
      (hash(k, 2) - 0.5) * 0.014 * Math.min(bed, 60);
    // Where the fin broke off, dirt sits in a rough groove.
    const groove =
      (1 - kept) *
      Math.max(
        Math.exp(-((bed / 2.6) ** 2)),
        0.8 * Math.exp(-((end / 2.3) ** 2)),
      );
    const bubble = Math.max(bubbles[0][i], bubbles[1][i]);
    const line = 1 - step(-0.35, 0.55, hair.d[i]);
    const face =
      level +
      fin * 1.6 -
      groove * (0.8 + 0.5 * rag[i]) +
      print.line[i] * 0.13 * (1 + print.knot[i]) +
      plank.height[i] * 0.3 +
      skin.height[i] * 0.4 +
      sand.height[i] * 0.12 +
      wave[i] * 1.6 +
      mid[i] * 0.55 +
      rag[i] * 0.09 +
      fine[i] * 0.035 -
      bubble -
      nail[i] * 0.9 -
      line * 0.5;

    // Broken floor: gravel in dull mortar, and the bar where it is deep.
    const nest = step(0.982, 0.992, starved[i]);
    const gap = 1 - step(-1.2, 0.8, wound[i]),
      bare = Math.max(gap, nest);
    const stone = Math.sqrt(clamp(pebble.edge[i] / 3.4)),
      big = hash(pebble.id[i], 1);
    const depth =
      gap * (2.1 + 8 * step(0, 42, -wound[i])) + (1 - gap) * nest * 2;
    const peeled = step(0.945, 0.952, scale[i]) * (1 - bare);
    let z =
      face * (1 - 0.8 * bare) -
      depth -
      peeled * (1 + 0.45 * rag[i] + 0.25 * fine[i]) +
      bare * (stone * (0.7 + 1.3 * big) + rag[i] * 0.5);
    const axis = rod.d[i] + 5,
      top = -7.6 + Math.sqrt(Math.max(0, 25 - axis * axis)) + rag[i] * 0.4;
    const steel = axis < 5 && top > z ? 1 : 0;
    if (steel) z = top;

    const inHole = 1 - step(-1.2, 0.8, tie[i]);
    z -= inHole * (plug[i] ? 1 + 0.4 * rag[i] : 8 * step(0, 5, -tie[i]) + 1);
    const flow = clamp(trickle[i]),
      white = clamp(Math.max(lime[i], crust[i] * 0.8)) * (1 - bare);
    height[i] = z + white * (0.35 + 0.25 * rag[i] + 0.12 * fine[i]);

    const wet = step(0.52, 1, damp[i]);
    const tone = 1 + (hash(k, 3) - 0.5) * 0.3 + 0.045 * print.line[i];
    for (let c = 0; c < 3; c++) {
      const hue = mix(skin.l[i], [skin.r, skin.g, skin.b][c][i], 0.5);
      let v =
        cement[c] *
        tone *
        (0.5 + 0.5 * hue) *
        (0.72 + 0.28 * sand.l[i]) *
        (0.72 + 0.28 * plank.l[i]) *
        (1 - 0.07 * print.knot[i]);
      v *= (1 + 0.07 * mid[i]) * (1 - 0.52 * line) * (1 - 0.42 * groove);
      v *= 1 - 0.1 * Math.exp(-bed / 14) * step(-0.4, 0.8, rag[i] + mid[i]);
      v *= 1 - 0.34 * clamp(bubble * 0.6) - 0.2 * nail[i];
      const loose =
        mix(
          inside[c] * 0.78,
          gravel[Math.floor(hash(pebble.id[i], 2) * 4)][c],
          step(0.3, 0.75, stone),
        ) *
        (0.6 + 0.4 * sand.l[i]);
      v = mix(v, inside[c] * (0.35 + 0.65 * sand.l[i]) * 1.12, peeled * 0.75);
      v = mix(v, loose, bare * 0.92);
      v *= mix(
        1,
        [0.66, 0.48, 0.32][c],
        gap * 0.85 * Math.exp(-Math.max(0, axis - 3) / 15),
      );
      v *= mix(1, [0.74, 0.72, 0.68][c], wet);
      v *= mix(1, [0.6, 0.43, 0.27][c], flow * 0.92);
      v = mix(v, salt[c] * (0.75 + 0.25 * sand.l[i]), white * 0.7);
      v *= 1 - 0.5 * inHole * (plug[i] ? 0.16 : 1);
      if (steel)
        v =
          rust[c] *
          (0.5 + 0.5 * sand.l[i]) *
          (1 + 0.5 * rag[i] + 0.3 * fine[i]);
      color[c][i] = v;
    }
    rough[i] = clamp(
      0.895 +
        0.02 * fine[i] +
        0.035 * white -
        0.035 * wet -
        0.02 * flow +
        0.02 * bare,
      0.85,
      0.95,
    );
  }
  return { color, height, rough, reach: 16, gain: 1.15 };
}
