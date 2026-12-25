// What a round leaves in what it strikes. Every recipe is drawn once for each
// cut of round (see holes.mjs): a pellet of shot, a slow pistol ball, a fast
// rifle round, a heavy one. Millimetres, y downwards.
//
// `raw` tells where the colour is that of the bare matter. It is painted in a
// middle grey there, and takes the tint of each surface in the game. `metal`:
// where steel or lead shows. Heights below the wall become real depth.
import { clamp, fault, hash, mix, step } from "../sheet.mjs";

const TAU = Math.PI * 2;
const three = (s) => [s.field(), s.field(), s.field()];
const bell = (x, width) => Math.exp(-((x / width) ** 2));
const LEAD = [0.105, 0.104, 0.108],
  STEEL = [0.52, 0.515, 0.5];

/** The blow and the noises around it. `scale`: 1 for a break of 40 mm. */
function stage(s, r, seed, scale) {
  const noise = (size, octaves, k) =>
    s.fbm(size * scale, { octaves, seed: seed + k, gain: 0.58 });
  const cx = (s.metres * 500 + (r() - 0.5) * 2) * s.mm,
    cy = s.h * 0.5 + (r() - 0.5) * 2 * s.mm,
    phase = Array.from({ length: 4 }, () => r() * TAU);
  return {
    mid: noise(40, 5, 2),
    rag: noise(9, 5, 3),
    fine: s.fbm(1.6, { octaves: 3, seed: seed + 4, gain: 0.6 }),
    at: [cx / s.mm, cy / s.mm],
    away: s.field((i, x, y) => Math.hypot(x - cx, y - cy) / s.mm),
    /** Rays thrown out of the blow, -1 to 1. */
    ray: s.field((i, x, y) => {
      const a = Math.atan2(y - cy, x - cx);
      return (
        Math.sin(a * 5 + phase[0]) * 0.3 +
        Math.sin(a * 11 + phase[1]) * 0.3 +
        Math.sin(a * 19 + phase[2]) * 0.24 +
        Math.sin(a * 31 + phase[3]) * 0.16
      );
    }),
  };
}
/** Cracks leaving a point: `count` of them, `reach` millimetres long. */
function rays(r, [cx, cy], count, near, reach, radius, rough = 0.12) {
  const paths = [];
  for (let k = 0; k < count; k++) {
    const a = ((k + 0.15 + r() * 0.7) / count) * TAU,
      long = reach * (0.45 + 0.75 * r() ** 1.4);
    paths.push(
      ...fault(
        r,
        [cx + Math.cos(a) * near, cy + Math.sin(a) * near],
        [cx + Math.cos(a) * long, cy + Math.sin(a) * long],
        radius * (0.6 + 0.6 * r()),
        { branches: r() < 0.45 ? 1 : 0, pace: 3, rough },
      ),
    );
  }
  return paths;
}
/**
 * Hard matter breaks along planes: a funnel with a few flat sides, that meet in
 * sharp creases, and smaller chips off its rim. The outline is where they come
 * out of the wall. Depths and distances in millimetres.
 */
function facets(s, r, { at: [cx, cy], rag, mid, fine }, options) {
  const { size, deep, sides = 9, chips = 5 } = options;
  const cone = (x, y, wide, low, count) => ({
    x,
    y,
    planes: Array.from({ length: count }, (_, k) => {
      const a = ((k + 0.7 * r()) / count) * TAU,
        out = wide * (0.72 + 0.5 * r());
      return {
        x: Math.cos(a),
        y: Math.sin(a),
        out,
        slope: (low / wide) * (0.75 + 0.75 * r()),
        tone: r() * 2 - 1,
      };
    }),
  });
  const cones = [cone(cx, cy, size, deep, sides)];
  for (let k = 0; k < chips; k++) {
    const a = ((k + 0.8 * r()) / chips) * TAU,
      q = size * (0.62 + 0.3 * r());
    cones.push(
      cone(
        cx + Math.cos(a) * q,
        cy + Math.sin(a) * q,
        size * (0.24 + 0.24 * r()),
        deep * (0.12 + 0.16 * r()),
        5 + Math.floor(3 * r()),
      ),
    );
  }
  const depth = s.field(),
    tone = s.field(),
    inside = s.field(),
    bend = size * 0.05;
  s.field((i, x, y) => {
    const px = x / s.mm + bend * (rag[i] + 0.9 * mid[i]),
      py = y / s.mm + bend * (0.8 * rag[i] - mid[i]);
    let best = -1e3;
    for (const { x: ox, y: oy, planes } of cones) {
      let low = 1e3,
        shade = 0;
      for (const plane of planes) {
        const v =
          plane.slope * (plane.out - (px - ox) * plane.x - (py - oy) * plane.y);
        if (v < low) {
          low = v;
          shade = plane.tone;
        }
      }
      if (low <= best) continue;
      best = low;
      tone[i] = shade;
    }
    const grit = 0.5 * rag[i] + 0.3 * fine[i];
    inside[i] = best * (size / deep) + 0.5 * grit;
    // Crushed deeper where it struck, without a border.
    const far =
        Math.hypot(x / s.mm - cx, y / s.mm - cy) * (1 + 0.45 * rag[i]) +
        size * 0.1 * mid[i],
      heart = clamp(1 - far / (size * 0.48)) ** 2;
    depth[i] = Math.max(
      0,
      best + 0.5 * deep * heart + grit * Math.min(1, deep / 7) * 0.7,
    );
    return 0;
  });
  return { depth, tone, inside };
}
/**
 * Soft matter crumbles: a funnel of loose lumps, each at its own slant. What
 * stands out of the wall never broke, so the outline is that of the lumps.
 */
function crumble(s, r, { at: [cx, cy], rag, mid, fine }, options) {
  const { size, deep, seed, steep = 1.25 } = options;
  const depth = s.field(-1e3),
    tone = s.field(),
    sway = [0, 1].map((k) =>
      s.fbm(size * 0.5, { octaves: 4, seed: seed + 60 + k, gain: 0.55 }),
    ),
    warp = sway.map((f) => f.map((v) => v * size * 0.07 * s.mm));
  for (const [share, wide] of [
    [0.72, 0.46],
    [0.28, 0.19],
  ]) {
    const net = s.cells(size * wide, {
      seed: seed + Math.round(wide * 100),
      jitter: 1,
      warp,
    });
    const sums = new Float64Array(net.count * 3);
    s.field((i, x, y) => {
      const o = net.id[i] * 3;
      sums[o]++;
      sums[o + 1] += x / s.mm - cx;
      sums[o + 2] += y / s.mm - cy;
      return 0;
    });
    const planes = Array.from({ length: net.count }, (_, id) => {
      const [n, sx, sy] = [0, 1, 2].map((k) => sums[id * 3 + k]),
        px = sx / (n || 1),
        py = sy / (n || 1),
        d = Math.hypot(px, py) || 1e-3,
        k = 1 - d / size,
        slope = (-deep * steep * Math.max(0.12, k) ** (steep - 1)) / size,
        tilt = deep / size;
      return {
        px,
        py,
        // Below zero out of the crater: that face still belongs to the wall.
        at:
          deep * (k > 0 ? k ** steep : k * 1.4) +
          deep * 0.17 * (hash(id + seed, 1) - 0.5),
        gx: (px / d) * slope + tilt * (hash(id + seed, 2) - 0.5) * 0.95,
        gy: (py / d) * slope + tilt * (hash(id + seed, 3) - 0.5) * 0.95,
        tone: hash(id + seed, 4) * 2 - 1,
      };
    });
    s.field((i, x, y) => {
      const face = planes[net.id[i]],
        dx = x / s.mm - cx - face.px,
        dy = y / s.mm - cy - face.py;
      if (share > 0.5) depth[i] = 0;
      depth[i] += share * (face.at + face.gx * dx + face.gy * dy);
      tone[i] += share * face.tone;
      return 0;
    });
  }
  // Grain of the break, and how far each point is inside it, in millimetres.
  const inside = s.field();
  for (let i = 0; i < s.n; i++) {
    const grit = 0.55 * rag[i] + 0.3 * fine[i] + 0.4 * mid[i];
    inside[i] = (depth[i] + 0.4 * grit) * (size / deep / steep);
    depth[i] = Math.max(0, depth[i] + 0.35 * grit * Math.min(1, deep / 8));
  }
  return { depth, tone, inside };
}
/** Fields of a mark, and how they are written. */
function sheet(s, rough) {
  const color = three(s);
  return {
    color,
    alpha: s.field(),
    raw: s.field(),
    rough: s.field(rough),
    metal: s.field(),
    height: s.field(),
  };
}
const HOLE = 50;

/**
 * Plaster on a wall: the white coat jumps off in plates, the render under it
 * opens in a funnel, and a heavy round finds the brick.
 */
export function plaster(s, r, options) {
  const { seed, size, hole, deep, coat = 1.2, cracks = 7, brick = 0 } = options;
  const st = stage(s, r, seed, size / 40),
    { mid, rag, fine, at, away, ray } = st;
  const core = crumble(s, r, st, { seed, size: size * 0.8, deep, steep: 1.5 }),
    plate = s.fracture(Math.max(2.5, size * 0.3), {
      seed: seed + 7,
      wobble: 0.16,
      spread: 1.2,
    }),
    line = s.strokes(
      rays(r, at, cracks, size * 0.5, size * 2.5, 0.16 + size * 0.005, 0.13),
      3,
    ),
    sand = s.cells(1.3, { seed: seed + 8, jitter: 1 }),
    chalk = s.fbm(size * 0.24, { octaves: 5, seed: seed + 13, gain: 0.66 });
  const out = sheet(s, 0.95),
    { color, alpha, raw, rough, metal, height } = out;
  for (let i = 0; i < s.n; i++) {
    const id = plate.id[i],
      d = away[i] * (1 + 0.16 * mid[i]);
    const edge = size * (1 + 0.62 * (hash(id, 1) - 0.52)) - d - 0.7 * rag[i],
      inner = step(-0.25, 0.25, core.inside[i]),
      off = Math.max(step(-0.25, 0.25, edge), inner);
    const pit =
        1 - step(hole * 0.72, hole * 1.05, away[i] + hole * 0.22 * rag[i]),
      open =
        (1 - step(-0.1, 0.22, line.d[i] + 0.12 * fine[i])) * (1 - 0.7 * off),
      // Plates that hold by a corner: only their outline shows.
      slack =
        (1 - off) *
        (hash(id, 3) < 0.55 ? 1 : 0) *
        step(size * 0.75, 0, -edge) *
        (1 - step(0.12, 0.5, plate.edge[i]));
    const dust =
      0.55 *
      Math.exp(-Math.max(0, -edge) / (size * 0.45)) *
      (0.62 + 0.36 * ray[i] + 0.34 * mid[i]);
    const depth = core.depth[i] * inner,
      red =
        brick *
        inner *
        step(deep * 0.36, deep * 0.44, depth + 0.6 * rag[i] + mid[i]);
    height[i] = -(
      off * coat * (0.8 + 0.25 * chalk[i]) +
      depth +
      pit * HOLE +
      (open + slack) * 0.6 -
      (0.45 * rag[i] - 0.3 * sand.near[i]) * inner
    );
    alpha[i] = clamp(Math.max(off, open * 0.92, slack * 0.7, dust));
    // Slow lead smears the way in, a fast round leaves clean powder.
    const lead = clamp(
      options.lead *
        bell(d - hole * 1.2, hole * (0.5 + 0.3 * ray[i])) *
        (0.8 + rag[i]),
    );
    const white = 0.6 + 0.13 * chalk[i] + 0.07 * fine[i],
      grey =
        (0.36 + 0.09 * core.tone[i] + 0.08 * rag[i] + 0.06 * fine[i]) *
        (0.76 + 0.5 * hash(sand.id[i], 2));
    raw[i] = 1 - Math.max(pit, red, lead * 0.8, open);
    for (let c = 0; c < 3; c++) {
      let v = mix(white, grey, inner);
      // Crushed to powder at the heart of a fast blow.
      v = mix(
        v,
        0.7,
        inner * (1 - options.lead) * bell(d - hole * 1.3, hole * 0.8) * 0.75,
      );
      if (!off) v = 0.62;
      v = mix(
        v,
        [0.22, 0.105, 0.07][c] * (0.8 + 0.3 * rag[i] + 0.25 * core.tone[i]),
        red,
      );
      v = mix(v, LEAD[c] * 0.7, lead * 0.85);
      v = mix(v, [0.02, 0.017, 0.014][c], Math.max(open, slack * 0.8));
      color[c][i] = mix(v, 0.004, pit);
    }
    metal[i] = lead * 0.3;
    rough[i] = mix(0.96, 0.6, lead);
  }
  return { ...out, reach: 8, strength: 1.25 };
}

/** Stone and concrete: broken off in faces, white where it was crushed. */
export function stone(s, r, options) {
  const { seed, size, deep, lead = 0, cracks = 5, hole = 0 } = options;
  const st = stage(s, r, seed, size / 40),
    { mid, rag, fine, at, away, ray } = st;
  const chip = facets(s, r, st, { size, deep }),
    grit = s.cells(Math.max(1.1, size * 0.05), { seed: seed + 8, jitter: 1 }),
    line = s.strokes(
      rays(r, at, cracks, size * 0.6, size * 2.3, 0.16 + size * 0.005, 0.17),
      3,
    );
  const out = sheet(s, 0.96),
    { color, alpha, raw, rough, metal, height } = out;
  for (let i = 0; i < s.n; i++) {
    const d = away[i],
      gone = step(-0.25, 0.25, chip.inside[i]),
      crush = clamp(1.1 - d / (size * 0.42) + 0.35 * rag[i]) * gone,
      // Nothing about it is round: it broke along its grains.
      odd = d * (1 + 0.2 * ray[i]) + size * 0.11 * mid[i],
      pit = hole
        ? 1 -
          step(
            hole * 0.55,
            hole * 1.3,
            d + size * 0.05 * mid[i] + hole * 0.5 * rag[i],
          )
        : 0,
      open = (1 - step(-0.1, 0.2, line.d[i] + 0.1 * fine[i])) * (1 - gone);
    // Powder blown over the wall, all round.
    const dust =
      0.4 *
      Math.exp(-Math.max(0, d - size * 0.85) / (size * 0.4)) *
      (0.6 + 0.5 * ray[i] + 0.34 * mid[i]) *
      (1 - step(size * 1.5, size * 2.5, d));
    // Struck through or not, the heart of the crater is a black dot.
    const heart =
        clamp(1.2 - odd / (size * (hole ? 0.4 : 0.29)) + 0.4 * rag[i]) **
          (hole ? 1.6 : 1) *
        gone *
        (hole ? 0.62 : 0.9),
      low = clamp(chip.depth[i] / deep);
    height[i] = -(
      gone * 0.4 +
      chip.depth[i] +
      crush * (0.8 * rag[i] + 0.5 * fine[i]) +
      pit * HOLE * 0.7 +
      open * 0.7
    );
    alpha[i] = clamp(Math.max(gone, open * 0.85, dust));
    const splash =
      lead *
      clamp(
        1.1 * bell(d, size * 0.36) * (0.85 + 0.4 * rag[i]) +
          0.9 * step(0.1, 0.55, ray[i]) * bell(d - size * 0.45, size * 0.5),
      );
    const speck = hash(grit.id[i], 2);
    let base =
      (0.47 + 0.13 * chip.tone[i] + 0.1 * rag[i] + 0.07 * fine[i]) *
      (0.78 + 0.44 * speck) *
      (1 - 0.62 * low ** 0.8);
    base = mix(base, 0.6 + 0.1 * fine[i], crush * 0.4 * (1 - 0.6 * lead));
    // The edge of a fresh break catches the light.
    base = mix(base, 0.68, gone * bell(chip.inside[i] - 0.4, 0.8) * 0.55);
    raw[i] = 1 - Math.max(pit, splash * 0.85, open);
    for (let c = 0; c < 3; c++) {
      let v = gone ? base : 0.52;
      v = mix(v, LEAD[c] * (0.8 + 0.5 * speck), splash * 0.85);
      v *= 1 - 0.9 * heart;
      v = mix(v, [0.024, 0.021, 0.017][c], open);
      color[c][i] = mix(v, 0.006, pit);
    }
    metal[i] = splash * 0.4;
    rough[i] = mix(0.96, 0.5, splash);
  }
  return { ...out, reach: 9, strength: 1.3 };
}

/**
 * Sheet metal: pushed in, its paint burst off around the blow. `hole`: 0 when
 * the lead only flattened itself there. `petals`: torn open like a flower.
 */
export function steel(s, r, options) {
  const { seed, size, hole = 0, petals = 0 } = options;
  const st = stage(s, r, seed, size / 26),
    { mid, rag, fine, at, away, ray } = st;
  const flake = s.fracture(Math.max(2, size * 0.36), {
      seed: seed + 7,
      wobble: 0.16,
      spread: 1.3,
    }),
    line = s.strokes(
      rays(r, at, 9, size * 0.7, size * 2.5, 0.12 + size * 0.004, 0.07),
      2,
    ),
    brush = s.fbm(0.8, { octaves: 3, seed: seed + 9, stretch: [16, 1] }),
    turn = r() * TAU;
  const [cx, cy] = at;
  const out = sheet(s, 0.7),
    { color, alpha, raw, rough, metal, height } = out;
  s.field((i, x, y) => {
    const d = away[i],
      a = Math.atan2(y / s.mm - cy, x / s.mm - cx) + turn;
    const tear = petals
      ? Math.abs(Math.sin((a * petals) / 2 + 0.35 * mid[i])) ** 1.7
      : 0;
    const mouth = hole * (petals ? 0.74 + 0.62 * tear : 1 + 0.06 * mid[i]),
      pit = hole ? 1 - step(mouth - 0.3, mouth + 0.3, d + 0.12 * rag[i]) : 0,
      dish = bell(d, size * 0.62),
      lip = hole ? bell(d - mouth * 1.12, 0.5 + hole * 0.13) : 0;
    const edge =
        size * (1 + 0.5 * (hash(flake.id[i], 1) - 0.5)) - d - 0.35 * rag[i],
      bare = step(-0.2, 0.2, edge),
      open = (1 - step(-0.06, 0.16, line.d[i])) * (1 - bare);
    const slug = hole
      ? 0.75 * options.lead * bell(d - hole * 1.5, hole * 0.5)
      : clamp(
          1.2 * bell(d, size * 0.4) * (0.8 + 0.35 * rag[i]) +
            0.8 * step(0.12, 0.5, ray[i]) * bell(d - size * 0.5, size * 0.36),
        );
    height[i] =
      -dish * size * (hole ? 0.2 : 0.26) -
      pit * HOLE +
      lip * (0.5 + 0.1 * hole) * (petals ? 1.4 - tear : 1) +
      slug * (hole ? 0 : 0.8 + 0.5 * rag[i]) -
      bare * 0.15 -
      open * 0.15;
    // Outside the bare steel, the dish only bends the light.
    alpha[i] = clamp(Math.max(bare, open * 0.8, dish * 0.35 - 0.06));
    const rust = bare * bell(edge - 0.35, 0.45),
      scuff = 0.78 + 0.2 * brush[i] + 0.12 * fine[i];
    raw[i] = 0;
    for (let c = 0; c < 3; c++) {
      let v = mix([0.03, 0.027, 0.024][c], STEEL[c] * scuff, bare);
      v = mix(v, STEEL[c] * 1.35, clamp(lip) * bare * 0.7);
      v = mix(v, LEAD[c] * (1.5 + 0.5 * rag[i]), clamp(slug) * bare * 0.9);
      v = mix(v, [0.12, 0.05, 0.02][c], rust * 0.6);
      color[c][i] = mix(v, 0.003, pit);
    }
    metal[i] = bare * (1 - rust) * (1 - pit) * (1 - 0.45 * clamp(slug));
    rough[i] = mix(
      0.8,
      mix(0.34 + 0.12 * brush[i], 0.55, clamp(slug)),
      bare * (1 - rust),
    );
    return 0;
  });
  return { ...out, reach: 6, strength: 1.1 };
}

/**
 * How wood gives way: every fibre along y breaks at a length of its own, up and
 * down from the blow. `at(i, dx, dy)` is above 0 where the fibre is lost: 1 at
 * the blow, 0 where it broke.
 */
function fibres(s, seed, { wide, long }) {
  const strip = (size, k, octaves) =>
      s.fbm(size, { octaves, seed: seed + k, stretch: [1, 900], gain: 0.7 }),
    ends = [s.rank(strip(wide * 0.5, 31, 5)), s.rank(strip(wide * 0.5, 32, 5))];
  return {
    tone: strip(wide * 0.34, 33, 5),
    at(i, dx, dy) {
      const side = dx / wide,
        // Fewer fibres are lost, and shorter ones, away from the round.
        far =
          long *
            (0.12 + 0.88 * ends[dy < 0 ? 0 : 1][i] ** 1.8) *
            Math.exp(-((side * 1.25) ** 2)) -
          wide * 0.35;
      return far < wide * 0.12 ? -1 : 1 - Math.abs(dy) / far;
    },
  };
}

/**
 * Boards: the grain runs along y and tears that way, pale and dry inside.
 * `long`: how far the fibres go, in times the hole. `split`: cracks that run
 * on along the grain.
 */
export function wood(s, r, options) {
  const { seed, hole, long = 5, split = 0, torn: width = 1.7 } = options;
  const st = stage(s, r, seed, hole / 11),
    { mid, rag, fine, at, away } = st,
    [cx, cy] = at;
  const grain = s.fbm(1.5, { octaves: 4, seed: seed + 8, stretch: [1, 30] }),
    broad = s.fbm(7, { octaves: 3, seed: seed + 10, stretch: [1, 14] }),
    lost = fibres(s, seed, { wide: hole * width, long: hole * long });
  // Splinters that still hold by one end, and the slots they came out of.
  const levers = (count, radius) =>
    Array.from({ length: count }, () => {
      const side = r() < 0.5 ? -1 : 1,
        x = cx + (r() + r() - 1) * hole * width * 1.1,
        from = cy + side * hole * (0.5 + r() * long * 0.45),
        far = hole * long * (0.16 + 0.34 * r()),
        lean = (r() - 0.5) * 0.12;
      return [0, 0.25, 0.65, 1].map((t) => [
        x + lean * far * (1 - t),
        from + side * far * t,
        radius * (0.6 + 0.7 * r()) * (t ? 1.1 - 0.95 * t : 0.25),
      ]);
    });
  const splinters = s.strokes(levers(7 + split * 2, hole * 0.17), 3),
    slots = s.strokes(levers(9 + split, hole * 0.09), 3),
    cracks = s.strokes(
      Array.from({ length: split }, (_, k) => {
        const side = k % 2 ? -1 : 1,
          x = cx + (r() - 0.5) * hole * 0.9,
          far = (s.h / s.mm) * (0.3 + 0.16 * r());
        return fault(
          r,
          [x, cy],
          [x + (r() - 0.5) * hole * 0.7, cy + side * far],
          hole * 0.12,
          { pace: 6, rough: 0.035 },
        )[0];
      }),
      3,
    );
  const out = sheet(s, 0.92),
    { color, alpha, raw, rough, height } = out;
  s.field((i, x, y) => {
    const dx = x / s.mm - cx + 0.05 * hole * rag[i],
      dy = y / s.mm - cy,
      // Fibres close behind the round: the hole is smaller than it.
      d = Math.hypot(dx, dy * 0.72) * (1 + 0.12 * mid[i]);
    const left = lost.at(i, dx, dy + 0.5 * grain[i]),
      torn = Math.max(
        step(-0.01, 0.03, left),
        1 - step(hole * 1.05, hole * 1.25, d + 0.2 * hole * grain[i]),
      ),
      pit =
        1 -
        step(
          hole * 0.55,
          hole * 0.85,
          d + hole * (0.12 * rag[i] + 0.12 * lost.tone[i]),
        ),
      open = Math.max(
        1 - step(-0.12, 0.16, slots.d[i] + 0.1 * fine[i]),
        1 - step(-0.15, 0.2, cracks.d[i]),
      ),
      lever = (1 - step(-0.1, 0.16, splinters.d[i])) * (1 - pit),
      smear = bell(d - hole * 0.95, hole * 0.2) * options.lead;
    alpha[i] = clamp(
      Math.max(torn, open * 0.94, pit, lever, 0.22 * bell(d, hole * 2.4)),
    );
    // Deepest at the round, and each fibre at a depth of its own.
    const sunk =
      hole * 0.34 * clamp(left) * (0.6 + 0.5 * lost.tone[i]) +
      0.25 * hole * torn;
    height[i] =
      -torn * (sunk * (1 - lever) - 0.4 * grain[i]) +
      lever * (0.6 + hole * 0.16 * (1 - splinters.t[i])) -
      pit * HOLE -
      open * (1 - lever) * 2.6;
    const pale =
      (0.47 +
        0.1 * grain[i] +
        0.1 * lost.tone[i] +
        0.07 * broad[i] +
        0.12 * lever +
        // Longer broken fibres are the whiter ones.
        0.1 * (1 - clamp(left))) *
      (1 - 0.1 * fine[i]);
    raw[i] =
      Math.max(torn, lever) *
      (1 - Math.max(pit, open * (1 - lever), smear * 0.7));
    for (let c = 0; c < 3; c++) {
      let v = mix([0.05, 0.036, 0.024][c], pale, Math.max(torn, lever));
      v = mix(v, [0.05, 0.043, 0.038][c], clamp(smear) * 0.75);
      color[c][i] = mix(
        v,
        [0.014, 0.009, 0.006][c],
        Math.max(pit, open * (1 - lever)),
      );
    }
    return 0;
  });
  return { ...out, reach: 7, strength: 1.35 };
}

/** A trunk: the bark comes off in slabs and bares the pale wet wood. */
export function bark(s, r, options) {
  const { seed, size, hole, thick = 7 } = options;
  const st = stage(s, r, seed, size / 40),
    { mid, rag, fine, at, away } = st,
    [cx, cy] = at;
  const grain = s.fbm(1.8, { octaves: 4, seed: seed + 8, stretch: [1, 22] }),
    bast = s.fbm(size * 0.5, {
      octaves: 5,
      seed: seed + 9,
      stretch: [0.7, 2.4],
    }),
    slab = s.fracture(Math.max(4, size * 0.5), {
      seed: seed + 7,
      wobble: 0.2,
      spread: 1.1,
    }),
    lost = fibres(s, seed, { wide: hole * 2.1, long: size * 1.15 });
  const out = sheet(s, 0.9),
    { color, alpha, raw, rough, height } = out;
  s.field((i, x, y) => {
    const dx = x / s.mm - cx,
      dy = y / s.mm - cy,
      d = Math.hypot(dx, dy * 0.68) * (1 + 0.2 * mid[i]);
    const edge =
        size * (1 + 0.8 * (hash(slab.id[i], 1) - 0.52)) - d - 1.8 * rag[i],
      bare = step(-0.4, 0.4, edge),
      pit = 1 - step(hole * 0.6, hole * 1.1, away[i] + 0.35 * hole * rag[i]),
      torn = bare * step(-0.02, 0.05, lost.at(i, dx, dy)),
      // The cut through the bark: dark, then red, then the wood.
      cut = bare * (1 - step(thick * 0.35, thick * 1.05, edge + 0.8 * rag[i])),
      // The red skin under it holds in places.
      skin = bare * step(0.1, 0.55, bast[i] + 0.4 * mid[i]) * (1 - torn),
      gape = 1 - step(0.1, 0.8, slab.edge[i]),
      slack = (1 - bare) * gape * step(size * 0.7, 0, -edge);
    alpha[i] = clamp(Math.max(bare, slack * 0.8, 0.25 * bell(d, size * 1.2)));
    height[i] =
      -bare * thick * step(-0.4, thick * 0.7, edge) +
      0.5 * grain[i] * bare +
      skin * 0.8 -
      torn * hole * (0.3 + 0.24 * lost.tone[i]) -
      pit * HOLE -
      slack * 1.8;
    const pale =
      (0.42 + 0.1 * grain[i] + 0.12 * lost.tone[i] * torn + 0.08 * torn) *
      (1 - 0.09 * fine[i] + 0.12 * mid[i]);
    raw[i] = bare * (1 - Math.max(pit, cut * 0.9, skin * 0.8));
    for (let c = 0; c < 3; c++) {
      let v = mix([0.035, 0.026, 0.018][c], pale, bare);
      v = mix(v, [0.17, 0.082, 0.042][c] * (1 + 0.5 * grain[i]), skin * 0.85);
      v = mix(v, [0.085, 0.04, 0.02][c] * (1 + 0.5 * rag[i]), cut);
      color[c][i] = mix(v, [0.014, 0.009, 0.006][c], pit);
    }
    // Sap: the wound of a living tree stays damp.
    rough[i] = mix(0.92, 0.56 + 0.12 * rag[i], bare * (1 - cut));
    return 0;
  });
  return { ...out, reach: 10, strength: 1.3 };
}

/** Glazed tile: the glaze jumps off in angular plates and bares the clay. */
export function tile(s, r, options) {
  const { seed, size, deep, hole = 0, cracks = 8, lead = 0 } = options;
  const st = stage(s, r, seed, size / 40),
    { mid, rag, fine, at, away } = st;
  const plate = s.fracture(Math.max(3, size * 0.42), {
      seed: seed + 7,
      wobble: 0.03,
      spread: 1.4,
    }),
    clay = facets(s, r, st, { size: size * 0.8, deep }),
    line = s.strokes(
      rays(r, at, cracks, size * 0.7, size * 4.2, 0.18 + size * 0.004, 0.05),
      3,
    ),
    grit = s.cells(1.3, { seed: seed + 8, jitter: 1 });
  // A plate leaves in one piece: decided at its mean distance to the round.
  const sum = new Map();
  for (let i = 0; i < s.n; i++) {
    const q = sum.get(plate.id[i]) || [0, 0];
    q[0] += away[i];
    q[1]++;
    sum.set(plate.id[i], q);
  }
  const gone = new Map(
    [...sum].map(([id, [total, count]]) => [
      id,
      total / count < size * (1.02 + 0.7 * (hash(id, 3) - 0.4)) ? 1 : 0,
    ]),
  );
  const bares = s.field(
      (i) =>
        gone.get(plate.id[i]) || (away[i] < size * 0.62 + 0.5 * rag[i] ? 1 : 0),
    ),
    /** Millimetres to the glaze that held. */
    rim = s.distance(Uint8Array.from(bares, (v) => 1 - v));
  const out = sheet(s, 0.93),
    { color, alpha, raw, rough, metal, height } = out;
  for (let i = 0; i < s.n; i++) {
    const d = away[i],
      bare = bares[i],
      inner = step(-0.25, 0.25, clay.inside[i]) * bare,
      pit = hole ? 1 - step(hole * 0.7, hole * 1.1, d + 0.2 * rag[i]) : 0,
      open = (1 - step(-0.08, 0.14, line.d[i])) * (1 - bare),
      edge = bare * (1 - step(0.2, 1.1, rim[i] / s.mm)),
      dust =
        0.34 * Math.exp(-Math.max(0, d - size) / (size * 0.6)) * (0.6 + mid[i]);
    height[i] = -(
      bare * (1.1 + 0.1 * rag[i]) +
      clay.depth[i] * inner +
      pit * HOLE * 0.8 +
      open * 0.5 -
      inner * 0.3 * grit.near[i]
    );
    alpha[i] = clamp(Math.max(bare, open * 0.92, dust));
    const splash = lead * bell(d, size * 0.34) * (0.8 + 0.4 * rag[i]),
      heart = clamp(1.2 - d / (size * 0.24) + 0.3 * rag[i]) * inner,
      low = clamp(clay.depth[i] / deep) * inner;
    const base =
      (0.56 + 0.12 * clay.tone[i] * inner + 0.08 * rag[i]) *
      (0.84 + 0.3 * hash(grit.id[i], 2)) *
      (1 - 0.5 * low);
    raw[i] = 1 - Math.max(pit, open, clamp(splash) * 0.8, edge * 0.5);
    for (let c = 0; c < 3; c++) {
      let v = bare ? base : 0.7;
      // The glaze seen in its thickness: white, glassy.
      v = mix(v, [0.8, 0.78, 0.72][c], edge * 0.75);
      v = mix(v, LEAD[c], clamp(splash) * 0.8) * (1 - 0.85 * heart);
      v = mix(v, [0.02, 0.017, 0.014][c], open);
      color[c][i] = mix(v, 0.006, pit);
    }
    metal[i] = clamp(splash) * 0.3;
    rough[i] = mix(mix(0.93, 0.3, edge), 0.55, clamp(splash));
  }
  return { ...out, reach: 8, strength: 1.2 };
}

/** Glass: crushed white where it was hit, long straight cracks, a few rings. */
export function glass(s, r, { seed, size, spokes = 13, reach = 16 }) {
  const st = stage(s, r, seed, size / 20),
    { mid, rag, fine, at, away } = st,
    [cx, cy] = at;
  const paths = [],
    ends = [];
  for (let k = 0; k < spokes; k++) {
    const a = ((k + 0.2 + 0.6 * r()) / spokes) * TAU,
      long = size * reach * (0.42 + 0.58 * r() ** 1.3);
    ends.push([a, long]);
    paths.push(
      ...fault(
        r,
        [cx + Math.cos(a) * size, cy + Math.sin(a) * size],
        [cx + Math.cos(a) * long, cy + Math.sin(a) * long],
        0.3 + size * 0.012,
        { branches: r() < 0.5 ? 1 : 0, pace: 9, rough: 0.045 },
      ),
    );
  }
  for (const ring of [1.7, 2.6, 4, 6.2, 9.5])
    for (let k = 0; k < spokes; k++) {
      const [a, one] = ends[k],
        [b, two] = ends[(k + 1) % spokes],
        q = size * ring * (0.88 + 0.24 * r());
      if (q > one || q > two || r() < 0.24) continue;
      paths.push(
        ...fault(
          r,
          [cx + Math.cos(a) * q, cy + Math.sin(a) * q],
          [cx + Math.cos(b) * q * 1.03, cy + Math.sin(b) * q * 1.03],
          0.22 + size * 0.008,
          { pace: 7, rough: 0.045 },
        ),
      );
    }
  const line = s.strokes(paths, 3);
  const out = sheet(s, 0.25),
    { color, alpha, rough, height } = out;
  for (let i = 0; i < s.n; i++) {
    const d = away[i] * (1 + 0.08 * mid[i]) + 0.05 * size * rag[i],
      pit = 1 - step(size * 0.55, size * 0.7, d),
      crush = bell(Math.max(0, d - size * 0.6), size * 0.8),
      open = 1 - step(-0.12, 0.2, line.d[i]);
    alpha[i] = clamp(
      Math.max(
        pit,
        crush * (0.75 + 0.35 * fine[i]),
        open * (0.95 - 0.35 * line.t[i]),
        0.07 * bell(d, size * 8),
      ),
    );
    height[i] = -pit * 5 - open * 0.7 + crush * fine[i] * 0.7;
    rough[i] = 0.16 + 0.5 * crush;
    for (let c = 0; c < 3; c++)
      color[c][i] = mix(
        [0.6, 0.67, 0.66][c] * (0.85 + 0.35 * fine[i] * crush),
        0.004,
        pit,
      );
  }
  return { ...out, reach: 4, strength: 0.6 };
}

/** Cloth, paper, leather: a small burnt hole and its loose threads. */
export function cloth(s, r, { seed, size, rip = 0 }) {
  const st = stage(s, r, seed, size / 18),
    { mid, rag, fine, at, away } = st,
    [cx, cy] = at;
  const threads = Array.from({ length: 40 }, () => {
    const a = r() * TAU,
      from = size * (0.75 + 0.45 * r()),
      long = size * (0.35 + 0.95 * r()),
      inward = r() < 0.55 ? -1 : 1,
      bend = (r() - 0.5) * 1.2;
    return [0, 0.5, 1].map((t) => {
      const q = from + inward * long * t * 0.8,
        w = a + bend * t * 0.5;
      return [cx + Math.cos(w) * q, cy + Math.sin(w) * q, 0.26 - 0.12 * t];
    });
  });
  const line = s.strokes(threads, 2),
    slit = s.strokes(
      Array.from({ length: rip }, (_, k) => {
        const a = (k / rip) * TAU + 0.4 * r();
        return fault(
          r,
          at,
          [cx + Math.cos(a) * size * 3, cy + Math.sin(a) * size * 3],
          size * 0.3,
          { pace: 3, rough: 0.1 },
        )[0];
      }),
      2,
    );
  const out = sheet(s, 0.95),
    { color, alpha, raw, height } = out;
  for (let i = 0; i < s.n; i++) {
    const d = away[i] * (1 + 0.14 * mid[i]) + 0.1 * size * rag[i];
    const pit = Math.max(
        1 - step(size * 0.8, size * 0.95, d),
        1 - step(-0.2, 0.3, slit.d[i] + 0.2 * rag[i]),
      ),
      singe = bell(Math.max(0, d - size), size * 0.5),
      hair = 1 - step(-0.06, 0.14, line.d[i]);
    alpha[i] = clamp(Math.max(pit, singe * 0.8, hair * 0.95));
    height[i] = -pit * 16 * (1 - hair) + singe * 0.5 + hair * 0.8;
    raw[i] = hair;
    for (let c = 0; c < 3; c++)
      color[c][i] = mix(
        mix([0.03, 0.022, 0.016][c], 0.003, pit),
        0.55 + 0.2 * fine[i],
        hair * 0.85,
      );
  }
  return { ...out, reach: 5, strength: 1 };
}

/** Wet ground: a crater with a raised rim, and what it threw around. */
export function earth(s, r, { seed, size, deep }) {
  const st = stage(s, r, seed, size / 40),
    { mid, rag, fine, away, ray } = st;
  const lump = s.cells(size * 0.32, { seed: seed + 5, jitter: 1 }),
    crumb = s.cells(size * 0.12, { seed: seed + 6, jitter: 1 });
  const out = sheet(s, 0.95),
    { color, alpha, raw, rough, height } = out;
  const clod = (net, i, wide, chance) => {
    const id = net.id[i],
      radius = wide * (0.28 + 0.34 * hash(id, 2));
    if (hash(id, 1) > chance) return 0;
    const q = net.near[i] / radius + 0.4 * rag[i] + 0.2 * mid[i];
    return q < 1 ? Math.sqrt(1 - q * q) * radius : 0;
  };
  for (let i = 0; i < s.n; i++) {
    const q = away[i] / size + 0.16 * mid[i] + 0.02 * ray[i] + 0.08 * rag[i],
      bowl = q < 1 ? 1 - q * q : 0,
      rim = bell(q - 1.12, 0.24),
      thrown = clamp(1.25 - step(1, 2.4, q - 0.5 * ray[i]) * 1.25);
    const heap = Math.max(
      clod(lump, i, size * 0.32, thrown * 0.55),
      clod(crumb, i, size * 0.12, thrown * 0.8),
    );
    const body = step(0.2, 1.4, heap),
      inside = 1 - step(1.15, 1.4, q);
    alpha[i] = clamp(Math.max(inside, body, 0.5 * thrown ** 2));
    height[i] =
      heap * 0.6 * (1 - 0.6 * bowl) +
      rim * size * 0.13 -
      bowl ** 1.2 * deep +
      (1.5 * rag[i] + 0.6 * fine[i]) * inside;
    const damp = clamp(0.35 + 0.6 * bowl - 0.05 * heap + 0.25 * mid[i]);
    rough[i] = mix(0.97, 0.66, damp * (1 - body));
    raw[i] = 1;
    const v =
      mix(0.62, 0.2, damp) * (1 + 0.24 * rag[i] + 0.16 * fine[i] + 0.12 * body);
    for (let c = 0; c < 3; c++) color[c][i] = v;
  }
  return { ...out, reach: size * 0.5, strength: 1.3 };
}

/** Bone: a clean hole, bevelled, with a few cracks that run from it. */
export function bone(s, r, options) {
  const { seed, hole, bevel = 0.45, cracks = 5, lost = 0 } = options;
  const st = stage(s, r, seed, hole / 8),
    { mid, rag, fine, at, away } = st;
  const shard = s.fracture(hole * 1.1, {
      seed: seed + 7,
      wobble: 0.05,
      spread: 1.2,
    }),
    line = s.strokes(
      rays(r, at, cracks, hole * 0.9, hole * 5.4, 0.1 + hole * 0.018, 0.1),
      2,
    );
  const out = sheet(s, 0.8),
    { color, alpha, raw, rough, height } = out;
  for (let i = 0; i < s.n; i++) {
    const d = away[i] * (1 + 0.09 * mid[i]) + 0.05 * hole * rag[i];
    const mouth = lost
      ? hole * (1 + lost * (hash(shard.id[i], 1) - 0.35))
      : hole;
    const pit = 1 - step(mouth - 0.3, mouth + 0.3, d),
      ring = 1 - step(mouth * (1 + bevel) - 0.3, mouth * (1 + bevel) + 0.3, d),
      open = (1 - step(-0.08, 0.16, line.d[i])) * (1 - pit),
      dust = 0.3 * Math.exp(-Math.max(0, d - mouth) / (hole * 1.6));
    alpha[i] = clamp(Math.max(ring, open * 0.95, dust));
    const slope = clamp((d - mouth) / (mouth * bevel + 0.01));
    height[i] =
      -pit * 26 - (ring - pit) * (1 - slope) * hole * 0.4 - open * 0.8;
    // The spongy layer shows in the cut.
    const pores = (ring - pit) * step(0.1, 0.6, rag[i] + 0.5 * fine[i]);
    raw[i] = 1 - Math.max(pit, open);
    for (let c = 0; c < 3; c++) {
      let v = 0.72 + 0.1 * fine[i] + 0.06 * mid[i] - 0.34 * pores;
      if (!ring) v = 0.7;
      v = mix(v, [0.03, 0.022, 0.014][c], open);
      color[c][i] = mix(v, [0.008, 0.006, 0.004][c], pit);
    }
    rough[i] = 0.85;
  }
  return { ...out, reach: 5, strength: 1 };
}

/** Dead flesh: a torn hole, a bruise around it, and what still runs out. */
export function wound(s, r, { seed, size }) {
  const st = stage(s, r, seed, size / 16),
    { mid, rag, fine, at, away, ray } = st,
    [cx, cy] = at;
  const run = s.strokes(
    Array.from({ length: 3 }, (_, k) => {
      const x = cx + (k - 1) * size * 0.4 + (r() - 0.5) * size * 0.3,
        far = size * (2 + 3.6 * r());
      return [0, 0.3, 0.7, 1].map((t) => [
        x + (r() - 0.5) * size * 0.16,
        cy + far * t,
        size * (0.24 - 0.14 * t) * (t === 1 ? 1.5 : 1),
      ]);
    }),
    2,
  );
  const out = sheet(s, 0.6),
    { color, alpha, rough, height } = out;
  for (let i = 0; i < s.n; i++) {
    const d = away[i] * (1 + 0.16 * mid[i]) + 0.12 * size * rag[i];
    const pit = 1 - step(size * 0.55, size * 0.75, d),
      torn = 1 - step(size * 1.05, size * 1.35, d + size * 0.2 * ray[i]),
      bruise = 0.72 * bell(d, size * 2.2),
      drip = 1 - step(-0.2, 0.3, run.d[i]);
    alpha[i] = clamp(Math.max(torn, drip, bruise));
    height[i] = -pit * 20 + (torn - pit) * (1.6 + 0.8 * rag[i]) + drip * 0.7;
    rough[i] = mix(0.7, 0.2, Math.max(torn, drip));
    for (let c = 0; c < 3; c++) {
      let v = [0.075, 0.018, 0.016][c];
      v = mix(v, [0.11, 0.011, 0.009][c] * (1 + 0.4 * fine[i]), torn);
      v = mix(v, [0.055, 0.004, 0.0035][c], drip);
      color[c][i] = mix(v, [0.012, 0.002, 0.002][c], pit);
    }
  }
  return { ...out, reach: 5, strength: 0.9 };
}

/**
 * A round that slid along a surface before it left again: a furrow that
 * deepens the way it went, upwards. `kind`: stone, metal or wood.
 */
export function furrow(s, r, { seed, wide, long, deep, kind }) {
  const st = stage(s, r, seed, wide / 20),
    { mid, rag, fine, at } = st,
    [cx, cy] = at;
  const brush = s.fbm(1.1, { octaves: 4, seed: seed + 8, stretch: [1, 24] }),
    chip = s.fracture(wide * 0.5, {
      seed: seed + 7,
      wobble: 0.16,
      spread: 1.3,
    }),
    flake = crumble(s, r, st, { seed, size: long * 0.6, deep: deep * 1.4 });
  const out = sheet(s, kind === "metal" ? 0.4 : 0.95),
    { color, alpha, raw, rough, metal, height } = out;
  s.field((i, x, y) => {
    const u = x / s.mm - cx,
      // 0 where it touched, 1 where it left.
      t = 0.5 - (y / s.mm - cy) / long;
    const body = clamp(t * 6) * clamp((1 - t) * 14),
      half =
        wide *
        0.5 *
        (0.3 + 0.7 * step(0, 0.75, t)) *
        Math.sqrt(clamp(body)) *
        (1 + 0.12 * mid[i]);
    const loss =
      kind === "wood"
        ? 0.22 * brush[i]
        : (kind === "stone" ? 1.5 : 0.6) * (hash(chip.id[i], 1) - 0.4);
    const edge = half * (1 + loss) - Math.abs(u) - 0.06 * wide * rag[i],
      gone = body > 0 ? step(-0.25, 0.25, edge) : 0,
      core = body > 0 ? clamp(1 - Math.abs(u) / Math.max(half, 0.1)) : 0;
    const streak = 0.8 + 0.2 * brush[i],
      broken = kind === "stone" ? 1 : 0;
    height[i] =
      -gone *
      (0.4 +
        deep * core * (0.4 + 0.6 * t) * streak +
        broken *
          (0.5 * flake.depth[i] + 0.8 * rag[i] + 1.6 * hash(chip.id[i], 4)));
    const veil =
      kind === "stone" && t > -0.05 && t < 1.25
        ? 0.4 *
          bell(u, wide * (0.6 + 0.8 * clamp(t))) *
          clamp(t * 4) *
          (1 - step(1, 1.25, t))
        : 0;
    alpha[i] = clamp(Math.max(gone, veil * (0.8 + 0.4 * mid[i])));
    const lead = kind === "wood" ? 0 : core * (1 - t) * 0.6 * gone;
    raw[i] = kind === "metal" ? 0 : 1 - lead;
    for (let c = 0; c < 3; c++) {
      let v =
        kind === "metal"
          ? STEEL[c] * (0.8 + 0.3 * brush[i])
          : (gone ? 0.5 + broken * 0.2 * flake.tone[i] : 0.62) *
            (0.88 + (broken ? 0.05 : 0.34) * brush[i] + 0.12 * fine[i]) *
            (1 + (broken ? 0.2 : 0.12) * rag[i]);
      v = mix(v, LEAD[c], lead);
      color[c][i] = v;
    }
    metal[i] = kind === "metal" ? gone : lead * 0.4;
    if (kind === "metal") rough[i] = 0.3 + 0.12 * brush[i];
    return 0;
  });
  return { ...out, reach: 6, strength: 1 };
}

/**
 * A wall that took too many rounds: a whole sheet of plaster has come down and
 * the bricks behind it show, their courses level.
 */
export function breach(s, r, { seed, size }) {
  const st = stage(s, r, seed, size / 60),
    { mid, rag, fine, at, away } = st;
  const plate = s.fracture(size * 0.3, {
      seed: seed + 7,
      wobble: 0.1,
      spread: 1.2,
    }),
    crust = s.fracture(size * 0.13, {
      seed: seed + 9,
      wobble: 0.16,
      spread: 1.2,
    }),
    broad = s.fbm(size * 1.1, { octaves: 5, seed: seed + 11, gain: 0.55 }),
    sand = s.cells(2.2, { seed: seed + 8, jitter: 1 }),
    face = s.fbm(30, { octaves: 6, seed: seed + 12, gain: 0.6 }),
    line = s.strokes(rays(r, at, 9, size * 0.8, size * 1.75, 0.7, 0.14), 3);
  const ROW = 66,
    BRICK = 222,
    JOINT = 5.5,
    shift = r() * ROW,
    side = r() * BRICK;
  const out = sheet(s, 0.95),
    { color, alpha, raw, rough, height } = out;
  s.field((i, x, y) => {
    const u = x / s.mm + side + 2.2 * mid[i],
      v = y / s.mm + shift + 1.6 * rag[i];
    const d = away[i] * (1 + 0.42 * broad[i] + 0.06 * mid[i]);
    // The white coat went farther than the render that held it.
    const outer = size * (1 + 0.5 * (hash(plate.id[i], 1) - 0.5)) - d,
      inner =
        size * 0.84 * (1 + 0.42 * (hash(crust.id[i], 2) - 0.5)) - d - rag[i];
    const off = step(-0.4, 0.4, outer),
      deep = step(-0.5, 0.5, inner) * off;
    const row = Math.floor(v / ROW),
      along = u + (row & 1 ? BRICK / 2 : 0),
      col = Math.floor(along / BRICK),
      id = row * 37 + col * 101 + 5000;
    const joint = Math.min(
        v - row * ROW,
        (row + 1) * ROW - v,
        along - col * BRICK,
        (col + 1) * BRICK - along,
      ),
      block = step(JOINT * 0.8, JOINT * 1.25, joint + 1.2 * rag[i]);
    // Crumbs of render still hold on the bricks.
    const crumbs =
      step(0.25, 0.6, 0.6 * broad[i] + 0.7 * mid[i] + (block ? 0 : 0.35)) *
      deep;
    const open = (1 - step(-0.1, 0.4, line.d[i])) * (1 - off),
      thick = 15 + 2 * mid[i];
    height[i] = -(
      off * 2 +
      deep * (thick - 2) +
      deep * (1 - block) * 5 * (1 - crumbs) -
      crumbs * (3 + 2 * rag[i]) -
      deep * (0.8 * face[i] + 0.5 * rag[i]) +
      open * 1
    );
    const dust =
      0.5 *
      Math.exp(-Math.max(0, -outer) / (size * 0.16)) *
      (0.7 + 0.5 * mid[i]);
    alpha[i] = clamp(Math.max(off, open * 0.9, dust));
    const grey =
      (0.46 + 0.1 * rag[i] + 0.08 * fine[i]) *
      (0.82 + 0.36 * hash(sand.id[i], 2));
    const tone = 0.72 + 0.5 * hash(id, 1),
      bare = deep * (1 - crumbs);
    raw[i] = 1 - bare * block;
    for (let c = 0; c < 3; c++) {
      const clayey =
        mix([0.2, 0.094, 0.06][c], [0.15, 0.088, 0.066][c], hash(id, 2)) *
          tone *
          (1 + 0.34 * face[i] + 0.16 * fine[i]) +
        // Lime the render left in its pores.
        [0.2, 0.185, 0.155][c] * step(0.05, 0.8, face[i] + 0.5 * rag[i]);
      let v = mix(0.68, grey, off * step(0.3, 2.4, outer));
      v = mix(v, block ? clayey : grey * 0.72, bare);
      // Powder lies on every edge that looks up.
      if (!off) v = 0.72;
      color[c][i] = mix(v, [0.02, 0.017, 0.014][c], open);
    }
    rough[i] = 0.95;
    return 0;
  });
  return { ...out, reach: 26, strength: 1.2 };
}
