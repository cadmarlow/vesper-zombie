// Pools, drag marks, spatter and runs. Every recipe fills a film (see
// film.mjs) and leaves the optics to it. Lengths in millimetres, y downwards.
import { clamp, hash, mix, step } from "../sheet.mjs";
import { stamp } from "../stamps.mjs";
import { blood, pour, run, runs } from "./film.mjs";
import { palm, tips, tracks } from "./prints.mjs";

const over = (film, more) => {
  for (let i = 0; i < film.length; i++)
    if (more[i] > film[i]) film[i] = more[i];
};

// Drops: [x, y, radius, angle, stretch, thickness]. Fast ones are drawn out
// along their flight and throw a last bead ahead.
function drops(s, film, list) {
  const px = 0.7 / s.mm;
  list.forEach(([x, y, radius, angle, stretch, thickness], n) => {
    const long = radius * stretch,
      tail = stretch > 1.5 ? long * (0.8 + 1.6 * hash(n, 1)) : 0;
    stamp(s, x, y, angle, long + tail + radius + 2, (i, u, v) => {
      const a = Math.atan2(v, u),
        wild = 1 + 0.1 * Math.sin(3 * a + n) + 0.06 * Math.sin(7 * a + n * 2);
      let d = (1 - Math.hypot(u / long, v / radius) * wild) * radius;
      if (tail && u > 0) {
        const t = u / (long + tail),
          bead = radius * 0.24;
        if (t < 1)
          d = Math.max(d, radius * 0.55 * (1 - t) ** 1.5 - Math.abs(v));
        d = Math.max(d, bead - Math.hypot(u - long - tail - bead * 2, v));
      }
      if (d < -px) return;
      const ring = Math.exp(-((d / Math.max(0.35, radius * 0.16)) ** 2));
      const t =
        step(-px, px, d) *
        thickness *
        (0.62 + 0.38 * Math.min(1, d / (radius * 0.5)) + 0.45 * ring);
      if (t > film[i]) film[i] = t;
    });
  });
}

// Dust-fine drops, too many to throw one by one: `share(i)` is the chance that
// a cell of 2.4 mm caught one.
function mist(s, film, seed, share) {
  const cell = s.cells(2.4, { seed, jitter: 1 }),
    px = 0.6 / s.mm;
  for (let i = 0; i < s.n; i++) {
    const k = cell.id[i];
    if (hash(k, 1) > share(i)) continue;
    const radius = 0.3 + 0.75 * hash(k, 2) ** 2;
    const t =
      (1 - step(radius - px * 0.5, radius + px, cell.near[i])) *
      (0.16 + 0.4 * hash(k, 3));
    if (t > film[i]) film[i] = t;
  }
}

// ---------------------------------------------------------------- on floors
// `fresh`: it still flows, one smooth sheet without a crust.
export function pool(
  s,
  r,
  { lobes, tongues = 4, wiped = 0, fresh = false, seed },
) {
  const W = s.metres * 1000,
    H = s.h / s.mm;
  const slow = s.fbm(170, { octaves: 4, seed: seed + 1 }),
    mid = s.fbm(46, { octaves: 5, seed: seed + 2 }),
    fine = s.fbm(7, { octaves: 4, seed: seed + 3, gain: 0.6 });
  const shape = s.field(-9);
  // It found a slope and crept along it.
  const all = lobes.map(([x, y, radius]) => [x * W, y * H, radius]);
  for (let k = 0; k < tongues; k++) {
    const [x, y, radius] = all[k % lobes.length];
    let a = r() * 6.28,
      far = radius * 0.75,
      size = radius * (0.24 + 0.16 * r());
    for (let q = 0; q < 6; q++) {
      all.push([x + Math.cos(a) * far, y + Math.sin(a) * far, size]);
      a += (r() - 0.5) * 0.3;
      far += size * 0.72;
      size *= q === 4 ? 1.12 : 0.84;
    }
  }
  for (const [cx, cy, radius] of all)
    s.field((i, px, py) => {
      const d = (radius - Math.hypot(px / s.mm - cx, py / s.mm - cy)) / 60;
      // Smooth union, so the necks between two gushes are filled.
      const h = clamp(0.5 + (shape[i] - d) / 0.7);
      shape[i] = mix(d, shape[i], h) + 0.35 * h * (1 - h);
      return 0;
    });
  const mask = s.field((i) =>
    shape[i] + 0.52 * slow[i] + 0.2 * mid[i] > 0 ? 1 : 0,
  );
  const depth = pour(s, mask, 5);
  const flake = s.fracture(21, { seed: seed + 5, wobble: 0.24, spread: 1.4 }),
    clot = s.fbm(30, { octaves: 5, seed: seed + 6, gain: 0.58 });
  const dry = s.field();
  const film = s.field((i) => {
    const d = depth[i] + 0.3 * fine[i];
    // Serum creeps ahead of the clot and leaves a thin stained border.
    const serum =
      d < 0.4
        ? 0.05 *
          Math.exp(Math.min(0, d) / 4.5) *
          step(-0.6, 0.5, mid[i] + 0.4 * fine[i])
        : 0;
    if (fresh) {
      // Level on top, uneven below: thin where it has only just arrived, it
      // deepens over the dips of the floor.
      const deep = 1 - Math.exp(-Math.max(0, d) / 30),
        dip = 0.75 + 0.55 * slow[i] + 0.3 * mid[i];
      return (
        step(-0.5, 0.5, d) *
        Math.max(0.075, 0.085 + 0.95 * deep * dip + 0.05 * mid[i])
      );
    }
    if (d < -0.5) return serum;
    const heart = step(
      10,
      58,
      depth[i] + 22 * slow[i] + 13 * mid[i] + 2 * fine[i],
    );
    // Some of it never dried: those patches keep their shine.
    dry[i] =
      heart *
      step(-0.75, 0.15, clot[i] + 0.3 * mid[i]) *
      (0.86 + 0.14 * fine[i]);
    const crack = step(0.35, 0.8, heart + 0.35 * mid[i] - 0.2),
      split =
        crack *
        (1 - step(0.1, 0.75, flake.edge[i] + 0.25 * fine[i])) *
        step(0.35, 0.8, hash(flake.id[i], 1) + 0.5 * clot[i]);
    const body =
      1 * (1 - Math.exp(-Math.max(0, d) / 3)) +
      0.45 * Math.exp(-(((d - 1) / 0.9) ** 2));
    // It dried in clots with a thinner skin between them.
    const lump =
      heart * (0.3 * step(-0.4, 0.5, clot[i]) - 0.36 + 0.08 * fine[i]);
    return Math.max(
      serum,
      step(-0.5, 0.5, d) * Math.max(0.3, body + lump) * (1 - 0.5 * split),
    );
  });
  // Something heavy was pulled out of it, up the cell.
  if (wiped) {
    const streak = s.fbm(4.5, {
        octaves: 3,
        seed: seed + 7,
        stretch: [1, 60],
        gain: 0.7,
      }),
      broad = s.fbm(24, { octaves: 3, seed: seed + 8, stretch: [1, 16] });
    s.field((i, x, y) => {
      const up = 1 - y / s.h,
        bend = 60 * Math.sin(up * 3.4 + 0.6) - 46 + 16 * slow[i];
      const v = (x / s.mm - W * 0.53 - bend) / (W * 0.17);
      const hair = s.at(streak, x - bend * s.mm, y),
        band = s.at(broad, x - bend * s.mm, y);
      const lane =
        step(1.5, 0.2, Math.abs(v) + 0.5 * band + 0.2 * hair) *
        step(0.36, 0.56, up + 0.05 * band);
      if (!lane) return 0;
      const fade = step(1.02, 0.55, up + 0.14 * band + 0.05 * hair);
      const load = 0.95 * fade * lane + 0.42 * hair + 0.46 * band - 0.42;
      const left = Math.max(0, load) * 0.55 * step(0, 0.1, load);
      film[i] = Math.max(left, film[i] * (1 - 0.86 * lane * wiped));
      dry[i] *= 1 - lane * 0.8;
      return 0;
    });
  }
  const spots = [];
  for (let k = 0; k < 90; k++) {
    const [x, y, radius] = all[Math.floor(r() * lobes.length)],
      a = r() * 6.28,
      far = radius * (1 + 0.9 * r() ** 2);
    spots.push([
      x + Math.cos(a) * far,
      y + Math.sin(a) * far,
      0.8 + 6.5 * r() ** 5,
      a,
      1 + 0.5 * r(),
      0.3 + 0.45 * r(),
    ]);
  }
  drops(s, film, spots);
  return blood(s, film, { seed, dry, fresh });
}

// A body dragged from the bottom of the cell to its top.
export function smear(s, r, { weight, sway, halts, clutch, seed }) {
  const W = s.metres * 1000,
    H = s.h / s.mm;
  const slow = s.fbm(420, { octaves: 3, seed: seed + 1 }),
    curl = s.fbm(300, { octaves: 3, seed: seed + 4, stretch: [1, 2.4] }),
    mid = s.fbm(60, { octaves: 5, seed: seed + 2 }),
    fine = s.fbm(6, { octaves: 4, seed: seed + 3, gain: 0.6 });
  const lanes = [
    [2.6, 110, 1],
    [6, 80, 2],
    [18, 34, 3],
    [62, 9, 3],
  ].map(([thin, long, octaves], k) =>
    s.fbm(thin, { octaves, seed: seed + 10 + k, stretch: [1, long] }),
  );
  const middle = (up) =>
    W / 2 +
    sway * Math.sin(up * 4.2 + seed) +
    sway * 0.35 * Math.sin(up * 11 + seed * 2);
  const film = s.field((i, x, y) => {
    const up = 1 - y / s.h;
    const shift = (middle(up) - W / 2 + 24 * curl[i] + 2.5 * mid[i]) * s.mm;
    const v =
      (x / s.mm - middle(up) - 16 * curl[i]) /
      (W * 0.31 * (1 + 0.16 * slow[i]));
    const lane = lanes.map((f) => s.at(f, x - shift, y));
    // Hips and shoulders carry the weight, the small of the back floats.
    const press =
      step(1.15, 0.55, Math.abs(v) + 0.12 * lane[2]) *
      (0.7 +
        0.3 * Math.sin(Math.min(1.57, Math.abs(v) * 2.4)) +
        0.12 * slow[i]);
    // It lay there first: the print of a back, rounded and ragged, that the
    // streaks leave one after the other.
    const lain = 0.085 + 0.075 * Math.min(1.3, Math.abs(v)) ** 2;
    const begun = step(
      -0.028,
      0.03,
      up - lain + 0.05 * slow[i] + 0.034 * mid[i] + 0.02 * curl[i],
    );
    let load =
      weight * (1.08 - 0.6 * up) * begun * step(1, 0.78, up + 0.06 * lane[2]);
    let ridge = 0;
    for (const [at, size] of halts) {
      const o =
        up - at - 0.016 * Math.cos(v * 2.2) - 0.012 * mid[i] - 0.012 * slow[i];
      load += size * 0.32 * Math.exp(-((o / 0.032) ** 2));
      ridge +=
        size *
        Math.exp(-((o / 0.006) ** 2)) *
        step(-0.3, 0.8, mid[i] + 0.5 * lane[2]);
    }
    const streaks =
      0.24 * lane[0] + 0.32 * lane[1] + 0.5 * lane[2] + 0.5 * lane[3];
    const t =
      load * press +
      (0.42 + 0.5 * up) * streaks * press -
      0.36 +
      0.07 * fine[i] +
      0.1 * mid[i];
    // The cloth also leaves a thin wash between its streaks.
    const wash =
      0.055 *
      begun *
      step(
        0.25,
        0.85,
        load * press + 0.35 * lane[3] + 0.35 * mid[i] + 0.12 * lane[1],
      );
    if (t <= 0) return wash;
    return Math.max(
      wash,
      Math.min(0.8, 0.7 * t ** 1.25 + 0.26 * ridge * press) * step(0, 0.09, t),
    );
  });
  // Hands that tried to hold on: a palm, then its fingers drawn along.
  for (const [at, side, long, load] of clutch) {
    const x = middle(at) + side * W * 0.31,
      y = H * (1 - at),
      angle = side * (0.12 + 0.2 * r()),
      pose = {
        mirror: side < 0,
        spread: 1.15,
        seed: seed + Math.round(at * 90),
      };
    over(film, palm(s, x, y, angle, load, pose).film);
    const paths = tips(x, y, angle, pose)
      .slice(0, 4)
      .map(([tx, ty, half], f) => {
        const run0 = long * (0.62 + 0.5 * r()) * (f === 3 ? 0.65 : 1),
          path = [];
        let px = tx,
          py = ty,
          a = -Math.PI / 2 + side * 0.1;
        for (let q = 0; q <= 16; q++) {
          path.push([
            px,
            py,
            half * 0.86 * (1 - 0.36 * (q / 16)) * (0.8 + 0.35 * r()),
          ]);
          a -= side * 0.02 + (r() - 0.5) * 0.09;
          px += (Math.cos(a) * run0) / 16;
          py += (Math.sin(a) * run0) / 16;
        }
        return path;
      });
    over(film, tracks(s, paths, load, seed + 31));
  }
  const spots = [];
  for (let k = 0; k < 110; k++) {
    const up = r();
    spots.push([
      middle(up) + (r() + r() - 1) * W * 0.5,
      H * (1 - up),
      0.7 + 5 * r() ** 5,
      r() * 6.28,
      1 + 0.5 * r(),
      0.3 + 0.4 * r(),
    ]);
  }
  drops(s, film, spots);
  return blood(s, film, {
    seed,
    dry: s.field((i) => 0.45 + 0.35 * mid[i]),
    tone: 0.6,
  });
}

// ----------------------------------------------------------------- on walls
// Impact spatter: a torn wet heart of radius `core` in a cloud of drops that
// thins out over `reach`. `aim` is the main direction of the spray (radians, y
// downwards) and `cone` its opening.
export function splat(
  s,
  r,
  {
    at = [0.5, 0.45],
    core,
    count,
    aim = null,
    cone = 6.28,
    reach,
    drip = 4,
    seed,
  },
) {
  const W = s.metres * 1000,
    H = s.h / s.mm,
    cx = at[0] * W,
    cy = at[1] * H;
  const big = s.fbm(core * 1.1, { octaves: 4, seed: seed + 1, gain: 0.55 }),
    mid = s.fbm(22, { octaves: 5, seed: seed + 2, gain: 0.55 }),
    fine = s.fbm(5, { octaves: 4, seed: seed + 3, gain: 0.6 });
  const film = s.field(),
    far = s.field((i, x, y) => {
      const dx = x / s.mm - cx,
        dy = y / s.mm - cy;
      const off =
        aim === null
          ? 0
          : Math.abs(
              Math.atan2(
                Math.sin(Math.atan2(dy, dx) - aim),
                Math.cos(Math.atan2(dy, dx) - aim),
              ),
            );
      return (
        Math.hypot(dx, dy) *
        (1 + 1.6 * step(cone * 0.3, cone * 0.75 + 0.4, off))
      );
    });
  const heading = () =>
    aim === null ? r() * 6.28 : aim + (r() + r() - 1) * cone * 0.55;
  const mask = s.field((i) =>
    1.1 - far[i] / core + 0.62 * big[i] + 0.42 * mid[i] + 0.2 * fine[i] > 0.4
      ? 1
      : 0,
  );
  const depth = pour(s, mask, 0.9);
  for (let i = 0; i < s.n; i++) {
    const d = depth[i] + 0.3 * fine[i];
    if (d < -0.4) continue;
    // Wrung out in the middle, collected towards the edges and downwards.
    const held =
      0.2 +
      0.34 * big[i] +
      0.24 * mid[i] +
      0.12 * fine[i] +
      0.12 * step(0.2, 1, far[i] / core);
    film[i] =
      step(-0.4, 0.4, d) *
      Math.max(0.05, held + 0.22 * Math.exp(-(((d - 0.7) / 0.7) ** 2)));
  }
  mist(
    s,
    film,
    seed + 9,
    (i) =>
      0.85 *
      Math.exp(-Math.max(0, far[i] - core * 0.7) / (reach * 0.19)) *
      (0.7 + 0.6 * mid[i]),
  );
  const list = [];
  for (let k = 0; k < count; k++) {
    const a = heading(),
      away = core * 0.6 + (reach - core * 0.6) * r() ** 2.1,
      share = away / reach;
    // Many small drops, few big ones, and only heavy ones fly far.
    const radius = 0.55 + 0.5 * r() + (1.6 + 3.2 * share) * r() ** 6;
    list.push([
      cx + Math.cos(a) * away,
      cy + Math.sin(a) * away + 26 * share * share,
      radius * 1.08,
      a + 0.25 * share,
      1 + (0.3 + 2.4 * share) * r() ** 1.4,
      0.2 + 0.5 * r(),
    ]);
  }
  drops(s, film, list);
  const falls = [];
  for (let k = 0; k < drip; k++) {
    // Runs start from the lower border of the heart, where it collected.
    const x = cx + (r() - 0.5) * core * 1.3,
      row0 = Math.round(Math.min(H * 0.8, cy + core * 1.4) * s.mm),
      col = clamp(Math.round(x * s.mm), 0, s.w - 1);
    let y = row0;
    while (y > cy * s.mm && !mask[y * s.w + col]) y--;
    falls.push(
      run(
        r,
        x,
        y / s.mm - 3,
        30 + (H - cy - core) * 0.8 * r() ** 1.3,
        1 + 1.3 * r(),
      ),
    );
  }
  for (const [x, y, radius] of list)
    if (radius > 2.6 && r() < 0.55)
      falls.push(run(r, x, y, 10 + 90 * r() ** 2, radius * 0.4));
  if (falls.length) over(film, runs(s, falls, 0.9));
  return blood(s, film, { seed, dry: s.field((i) => 0.35 + 0.4 * mid[i]) });
}

// Blood thrown at the top of the cell that ran down the wall.
export function drip(s, r, { count, load, seed }) {
  const W = s.metres * 1000,
    H = s.h / s.mm;
  const big = s.fbm(90, {
      octaves: 4,
      seed: seed + 1,
      stretch: [1.5, 1],
      gain: 0.55,
    }),
    mid = s.fbm(24, { octaves: 5, seed: seed + 2, gain: 0.55 }),
    fine = s.fbm(5, { octaves: 4, seed: seed + 3, gain: 0.6 });
  const spread = s.field((i, x, y) => {
    const u = Math.abs(x / s.w - 0.5) / 0.4,
      v = Math.abs(y / s.h - 0.13) / 0.09;
    return Math.hypot(u, v);
  });
  const mask = s.field((i) =>
    1.05 - spread[i] + 0.75 * big[i] + 0.4 * mid[i] + 0.16 * fine[i] > 0.42
      ? 1
      : 0,
  );
  // Runs leave the lower border of the stain.
  const falls = [];
  for (let k = 0; k < count; k++) {
    const col = Math.round(s.w * (0.14 + (0.72 * (k + r())) / count));
    let y = Math.round(s.h * 0.27);
    while (y > 0 && !mask[y * s.w + col]) y--;
    if (y < s.h * 0.03) continue;
    falls.push(
      run(
        r,
        col / s.mm,
        y / s.mm - 4,
        Math.min(H * 0.94 - y / s.mm, H * (0.07 + 0.78 * r() ** 1.1)),
        1.1 + 2.3 * r() ** 2,
      ),
    );
  }
  const line = s.strokes(falls, 1);
  const depth = pour(
    s,
    mask.map((v, i) => (line.d[i] < 0 ? 1 : v)),
    0.9,
  );
  const film = s.field((i) => {
    const d = depth[i] + 0.2 * fine[i];
    if (d < -0.4) return 0;
    // What stayed at the top is thin and patchy, the ends are full.
    const along = line.d[i] < 0.4 && !mask[i];
    const held = along
      ? 0.17 +
        0.2 * step(0.15, 0.85, line.t[i]) +
        0.55 * step(0.88, 0.98, line.t[i])
      : 0.2 + 0.24 * big[i] + 0.24 * mid[i] + 0.1 * fine[i];
    return (
      load *
      step(-0.4, 0.4, d) *
      (Math.max(0.05, held) + 0.26 * Math.exp(-(((d - 0.7) / 0.7) ** 2)))
    );
  });
  mist(
    s,
    film,
    seed + 9,
    (i) =>
      0.34 *
      Math.exp(-Math.max(0, spread[i] - 0.7) / 0.6) *
      (0.6 + 0.7 * mid[i]),
  );
  const list = [];
  for (let k = 0; k < 150; k++)
    list.push([
      W * (0.06 + 0.88 * r()),
      H * (0.02 + 0.36 * r() ** 1.4),
      0.5 + 0.5 * r() + 2.8 * r() ** 6,
      1.57 + (r() - 0.5),
      1 + 1.6 * r() ** 2,
      0.2 + 0.45 * r(),
    ]);
  drops(s, film, list);
  return blood(s, film, { seed, dry: s.field((i) => 0.3 + 0.4 * mid[i]) });
}
