// Wall of an ossuary: the ends of long bones stacked in courses, the way monks
// did it. Knees, hips, shins, shoulders, snapped shafts, and smaller bones
// pushed into what was left. Every bone is shaped on its own, then the heap is
// shaken until they hold each other.
import { clamp, hash, mix, random, step } from "../sheet.mjs";
import { patchwork, scan } from "../scan.mjs";

export const metres = 1;
/** The heights that shape the walls themselves (scripts/decor/abbey). */
export const relief = { file: "../decor/abbey/ossuary.png", deep: 62 };

const OUT = -99;
// How far inside an ellipse, in millimetres; negative outside.
const oval = (u, v, a, b) =>
  (1 - Math.sqrt((u / a) ** 2 + (v / b) ** 2)) * Math.min(a, b);
const turned = (u, v, t) => {
  const c = Math.cos(t),
    s = Math.sin(t);
  return [u * c + v * s, v * c - u * s];
};
// Smooth union, k in millimetres.
const melt = (a, b, k) => {
  const t = clamp(0.5 + (0.5 * (a - b)) / k);
  return mix(b, a, t) + k * t * (1 - t);
};
// Border of a bone: how high it stands at a depth `d` inside its outline.
const round = (d, radius, high, p = 2.3) =>
  d <= 0 ? OUT : high * (1 - (1 - Math.min(1, d / radius)) ** p) ** (1 / p);
const bump = (u, v, a, b) => Math.exp(-((u / a) ** 2) - (v / b) ** 2);

// Every shape gives a height in millimetres. `discs` (x, y, radius) is the
// room it takes, `k` its own luck.
const SHAPES = {
  // Knee end of a femur: two runners joined by the groove of the kneecap.
  condyles: {
    discs: [
      [-21, 0, 19],
      [21, 0, 19],
      [-20, -16, 14],
      [20, -14, 14],
      [0, 14, 17],
    ],
    at(u, v, k) {
      const [a, b] = turned(u + 20.5, v + 2, 0.13),
        [c, d] = turned(u - 20.5, v + 1, -0.17);
      const left = oval(a, b, 18 + 2 * k, 31.5),
        right = oval(c, d, 19.5 - 2 * k, 28.5 + 2 * k),
        front = oval(u, v - 14, 35, 17.5);
      const h = round(melt(melt(left, right, 3), front, 6), 17, 27);
      if (h < 0) return OUT;
      return (
        h +
        5.5 * bump(a, b + 5, 13, 22) +
        4.8 * bump(c, d + 4, 14, 20) -
        5 * bump(u, v - 17, 10, 15) -
        3.5 * bump(Math.abs(u) - 39, v - 3, 4, 6)
      );
    },
  },
  // Hip end: a ball with the pit of its ligament, the neck, a rough horn.
  head: {
    discs: [
      [-21, 2, 23.5],
      [3, 0, 16],
      [25, 0, 19],
      [28, -13, 11],
    ],
    at(u, v, k) {
      const ball = 1 - ((u + 21) / 24.5) ** 2 - ((v - 2) / 24.5) ** 2;
      const neck = round(oval(u - 3, v, 28, 16), 13, 17),
        horn = round(
          melt(
            oval(u - 25, v + 1, 18, 22 + 3 * k),
            oval(u - 27, v + 13, 13, 12),
            6,
          ),
          12,
          23,
        );
      let h = Math.max(neck, OUT);
      if (horn > 0) h = h > 0 ? melt(h, horn, 5) : horn;
      if (ball > 0) {
        const top = 9 + 27 * Math.sqrt(ball);
        h = h > 0 ? melt(h, top, 3) : top;
        h -= 4.6 * bump(u + 24, v + 1.5, 3.8, 4.6);
      }
      return h;
    },
  },
  // Top of a shin: two shallow saucers, the spines, the bump of the tendon.
  plateau: {
    discs: [
      [-19, 0, 20.5],
      [19, 0, 20.5],
      [0, 5, 22],
      [0, 20, 10],
    ],
    at(u, v, k) {
      const d = melt(
        melt(
          oval(u + 17, v + 1, 23, 24.5),
          oval(u - 17, v + 1, 23, 22 + 2 * k),
          5,
        ),
        oval(u, v - 12, 22, 17),
        6,
      );
      const h = round(d, 9, 25, 2.6);
      if (h < 0) return OUT;
      const side = Math.abs(u);
      return (
        h -
        5 * bump(side - 18.5, v + 1, 11, 14) +
        5.5 * bump(side - 4.5, v + 1, 3, 6) -
        2.6 * bump(u, v - 10, 7, 5) -
        3 * step(8, 27, v)
      );
    },
  },
  // Shoulder: a flattened ball, its two knobs and the gutter between them.
  shoulder: {
    discs: [
      [-8, 0, 23],
      [15, 6, 14],
      [14, -9, 13],
    ],
    at(u, v, k) {
      const ball = 1 - ((u + 8) / 24.5) ** 2 - (v / 24) ** 2;
      const knobs = round(
        melt(
          oval(u - 17, v - 8, 14, 14 + 2 * k),
          oval(u - 14, v + 12, 12, 10),
          2.5,
        ),
        9,
        21,
      );
      if (ball <= 0) return knobs;
      const top = 6 + 23 * Math.sqrt(ball);
      return knobs > 0 ? melt(top, knobs, 2.5) : top;
    },
  },
  // Elbow: a spool, and the button beside it.
  elbow: {
    discs: [
      [-17, 0, 13],
      [2, 0, 11],
      [19, 0, 12.5],
    ],
    at(u, v, k) {
      const wide = 13 - 2.6 * Math.cos((u + 17) / 5.6) * (u < 9 ? 1 : 0);
      const spool = round(
          Math.min(wide - Math.abs(v), 31 - Math.abs(u + 1)),
          12,
          20 + 3 * k,
        ),
        button = 1 - ((u - 18.5) / 13) ** 2 - (v / 13) ** 2;
      if (button <= 0) return spool;
      const top = 6 + 17 * Math.sqrt(button);
      return spool > 0 ? melt(spool, top, 3) : top;
    },
  },
  // Ankle end of a shin: a hollow square and its peg.
  ankle: {
    discs: [
      [-7, 0, 20],
      [10, 0, 19],
      [27, -3, 9],
    ],
    at(u, v, k) {
      const box = Math.hypot(Math.abs(u) * 0.94, v) * 0.5,
        square = 0.5 * Math.max(Math.abs(u) * 1.02, Math.abs(v) * 1.15);
      const h = round(23 - box - square, 8, 22, 2.4),
        peg = round(oval(u - 27, v + 3, 9.5, 11 + k), 7, 27);
      if (h < 0) return peg;
      const face = h - 5 * bump(u, v, 14, 11);
      return peg > 0 ? melt(face, peg, 2) : face;
    },
  },
  // Snapped in the middle: a ring of hard bone around the hollow.
  shaft: {
    discs: [[0, 0, 15]],
    at(u, v, k) {
      const a = Math.atan2(v, u),
        r = Math.hypot(u / 1.08, v) + 0.8 * Math.sin(a * 3 + k * 9);
      if (r > 15) return OUT;
      const snap =
        4 * Math.sin(a * 2 + k * 40) + 1.6 * Math.sin(a * 7 + k * 71);
      return r < 8 + 0.7 * Math.sin(a * 4 + k * 23)
        ? 2
        : 25 + snap - 4 * step(12.2, 15, r) ** 2;
    },
  },
  // Wrist, heel, end of a rib: whatever was small enough to be wedged in.
  knob: {
    discs: [
      [-5, 0, 10],
      [7, 0, 9],
    ],
    at(u, v, k) {
      return round(
        melt(oval(u + 5, v, 11.5, 11.5), oval(u - 7, v + 2 * k, 10, 9), 4),
        9,
        15,
        2.1,
      );
    },
  },
};
const COURSE = [
  ["condyles", 0.36],
  ["head", 0.23],
  ["plateau", 0.19],
  ["shoulder", 0.12],
  ["elbow", 0.05],
  ["ankle", 0.05],
];
const FILL = [
  ["knob", 0.55],
  ["shaft", 0.3],
  ["elbow", 0.15],
];
const pick = (table, luck) => {
  for (const [name, share] of table) if ((luck -= share) < 0) return name;
  return table[0][0];
};

/** Lays the courses, then shakes them until nobody stands in anybody. */
function stack(wide, tall, seed, base) {
  const r = random(seed),
    bell = () => (r() + r() + r() - 1.5) / 0.87;
  const rows = 17,
    pitch = tall / rows,
    bones = [];
  for (let row = 0; row < rows; row++) {
    const line = [];
    let sum = 0;
    while (sum < wide * 1.06 - 34) {
      const shape = pick(COURSE, r()),
        upright = r() < 0.16,
        scale = 0.88 + 0.2 * r();
      const discs = SHAPES[shape].discs,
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
        deep: base + bell() * 4 - (r() < 0.08 ? 10 : 0),
        flip: r() < 0.5 ? -1 : 1,
      });
      x += share;
    }
  }
  const wrap = (d, size) => d - Math.round(d / size) * size;
  for (let turn = 0; turn < 260; turn++) {
    // The room each one wants grows until the gaps are gone.
    const grow = 0.9 + 0.09 * Math.min(1, turn / 180);
    for (const b of bones) {
      const c = Math.cos(b.turn),
        s = Math.sin(b.turn);
      b.discs = SHAPES[b.shape].discs.map(([x, y, q]) => [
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
    if (room < 2.6) continue;
    fill.push({
      shape: pick(FILL, r()),
      scale: clamp(room / 8, 0.6, 1.25),
      x,
      y,
      turn: r() * 6.283,
      deep: -6 + r() * 12,
      flip: 1,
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
  const sponge = s.cells(2.4, { seed: 10, jitter: 1 }),
    pore = s.cells(5.2, { seed: 11, jitter: 1 }),
    split = s.fracture(38, { seed: 9, wobble: 0.2, spread: 1.2 });

  const z = s.field(OUT),
    id = new Int32Array(s.n).fill(-1),
    tall = s.field();
  // The wall is thick: behind the first bones, others show in the dark.
  const front = stack(w / mm, h / mm, 4127, 10),
    behind = stack(w / mm, h / mm, 91, -15),
    bones = [...behind, ...front, ...wedge(front, w / mm, h / mm)];
  bones.forEach((bone, k) => {
    const { at, discs } = SHAPES[bone.shape],
      reach =
        Math.ceil(
          Math.max(...discs.map(([x, y, q]) => Math.hypot(x, y) + q * 1.35)) *
            bone.scale *
            mm,
        ) + 2,
      c = Math.cos(bone.turn),
      q = Math.sin(bone.turn),
      long = 0.94 + 0.13 * hash(k, 2),
      thick = 0.94 + 0.13 * hash(k, 3);
    const x0 = Math.round(bone.x * mm),
      y0 = Math.round(bone.y * mm),
      luck = hash(k, 1),
      lean = [(hash(k, 11) - 0.5) * 0.22, (hash(k, 12) - 0.5) * 0.22];
    for (let dy = -reach; dy <= reach; dy++)
      for (let dx = -reach; dx <= reach; dx++) {
        const x = (((x0 + dx) % w) + w) % w,
          y = (((y0 + dy) % h) + h) % h,
          i = y * w + x;
        // Nothing here was ever symmetrical.
        const px = dx / mm + lump[i] * 1.5 + rag[i] * 0.35,
          py = dy / mm + mid[i] * 1.3 - lump[i] * 0.8;
        const u = ((px * c + py * q) / (bone.scale * long)) * bone.flip,
          v = (py * c - px * q) / (bone.scale * thick);
        const up = at(u, v, luck);
        if (up <= 0) continue;
        const top =
          up * bone.scale +
          bone.deep +
          (dx * lean[0] + dy * lean[1]) / mm +
          lump[i] * 0.9;
        if (top <= z[i]) continue;
        z[i] = top;
        id[i] = k;
        tall[i] = clamp(up / 28);
      }
  });

  const open = s.rank(s.field((i) => mid[i] + 0.3 * lump[i] + 0.4 * rag[i]));
  const height = s.field(),
    rough = s.field(),
    color = [s.field(), s.field(), s.field()];
  // Tea, honey, old ivory, umber, and a few that have been through a fire.
  const palette = [
    [0.335, 0.232, 0.127],
    [0.375, 0.268, 0.152],
    [0.425, 0.325, 0.2],
    [0.27, 0.176, 0.092],
    [0.345, 0.254, 0.152],
    [0.15, 0.094, 0.05],
  ];
  const LOW = -26;
  for (let i = 0; i < s.n; i++) {
    const k = id[i],
      on = k >= 0 && z[i] > LOW,
      up = tall[i],
      depth = clamp((z[i] + 2) / 34),
      // Below the joint itself the bone is rough and full of holes.
      flank = on ? 1 - step(0.42, 0.62, up + 0.05 * rag[i]) : 0;
    // The shell goes first where hands and other bones rubbed it.
    const worn = on
      ? step(0.79, 0.9, open[i] + 0.2 * (hash(k, 4) - 0.55) + 0.06 * up)
      : 0;
    const hole =
      worn *
      step(0.12, 0.5, sponge.edge[i]) *
      (0.4 + 0.6 * hash(sponge.id[i], 1));
    const pin =
      on && hash(pore.id[i], 1) < 0.16 + 0.4 * flank
        ? 1 - step(0.2, 0.4 + 0.75 * hash(pore.id[i], 2) ** 2, pore.near[i])
        : 0;
    const crack =
      on && hash(k, 6) > 0.45
        ? (1 - step(0.05, 0.3, split.major[i])) *
          step(-0.3, 0.4, mid[i] + lump[i] * 0.5)
        : 0;
    height[i] = on
      ? z[i] -
        flank * 0.9 +
        rag[i] * (0.24 + 0.5 * flank) +
        fine[i] * 0.1 +
        film.height[i] * 0.36 -
        worn * (0.8 + 0.4 * rag[i]) -
        hole * 1.1 -
        pin * 0.9 -
        crack * 0.9
      : LOW + mid[i] * 2 + rag[i] * 1.6 + soil.height[i];
    const base = palette[hash(k, 9) < 0.035 ? 5 : Math.floor(hash(k, 8) * 5)],
      tone = (0.6 + 0.5 * hash(k, 10)) * (1 - 0.14 * flank);
    const stain = step(
      0.15,
      1,
      0.45 +
        0.5 * lump[i] +
        0.85 * (1 - film.l[i]) +
        0.3 * rag[i] +
        0.25 * wave[i] +
        0.35 * flank,
    );
    // What stands out kept its polish. Dust, soot and damp have the rest.
    const deep =
      (0.03 + 0.97 * step(0.04, 0.9, depth)) * (0.34 + 0.66 * step(0, 0.7, up));
    for (let c = 0; c < 3; c++) {
      const chroma = mix(film.l[i], [film.r, film.g, film.b][c][i], 0.7);
      let v = base[c] * tone * (0.52 + 0.48 * chroma) * (1 + 0.06 * fine[i]);
      v *= 1 + 0.2 * step(0.8, 1, up);
      v = mix(
        v,
        [0.15, 0.092, 0.045][c] * (0.4 + 0.6 * soil.l[i]),
        stain * 0.66,
      );
      v = mix(v, [0.3, 0.205, 0.115][c] * tone, worn * 0.55);
      v *= mix(1, [0.2, 0.15, 0.12][c], clamp(hole * 0.95 + crack * 0.8 + pin));
      v *= mix([0.62, 0.5, 0.42][c], 1, deep) * deep;
      color[c][i] = on ? v : [0.011, 0.0085, 0.0065][c] * (0.5 + soil.l[i]);
    }
    rough[i] = on
      ? clamp(
          0.7 -
            0.22 * step(0.75, 1, up) * (1 - worn) * (1 - 0.6 * stain) +
            0.16 * stain +
            0.18 * worn +
            0.14 * (1 - depth) +
            0.05 * fine[i],
          0.4,
          0.97,
        )
      : 0.97;
  }
  return {
    color,
    height,
    rough,
    reach: 38,
    strength: 1.3,
    gain: 1,
    floor: 0.006,
  };
}
