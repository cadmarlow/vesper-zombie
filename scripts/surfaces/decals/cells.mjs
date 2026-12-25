// What the atlas holds: real size in metres, resolution in pixels per metre at
// full size, and the recipe. `open` names the sides where the mark runs on to
// the border of its cell (a wall foot, a ceiling); the others fade out.
import { drip, pool, smear, splat } from "./blood.mjs";
import {
  bullet,
  burn,
  crack,
  dirt,
  leak,
  mold,
  moss,
  scratch,
  soot,
  tally,
} from "./decay.mjs";
import { claw, hand, steps } from "./prints.mjs";
import {
  bile,
  blast,
  churn,
  dent,
  fray,
  shard,
  spall,
  splinter,
  star,
} from "./strikes.mjs";
import { text } from "./writing.mjs";

export const cell = (size, density, paint, options, open = "") => ({
  size,
  density,
  paint,
  options,
  open,
});

export const CELLS = {
  "pool-a": cell([1.5, 1.25], 256, pool, {
    seed: 11,
    lobes: [
      [0.42, 0.5, 260],
      [0.6, 0.4, 210],
      [0.33, 0.62, 150],
      [0.68, 0.64, 150],
      [0.5, 0.7, 120],
    ],
    tongues: 5,
  }),
  "pool-b": cell([1.1, 1.1], 272, pool, {
    seed: 23,
    lobes: [
      [0.5, 0.68, 190],
      [0.36, 0.62, 140],
      [0.66, 0.6, 130],
      [0.48, 0.5, 130],
    ],
    tongues: 3,
    wiped: 1,
  }),
  "pool-c": cell([0.75, 0.7], 352, pool, {
    seed: 37,
    lobes: [
      [0.44, 0.52, 120],
      [0.6, 0.44, 90],
      [0.5, 0.68, 70],
    ],
    tongues: 3,
  }),
  // Under a body that has just fallen.
  "wet-a": cell([1.3, 1.15], 170, pool, {
    seed: 311,
    lobes: [
      [0.46, 0.5, 250],
      [0.62, 0.42, 170],
      [0.34, 0.6, 150],
      [0.56, 0.68, 120],
    ],
    tongues: 3,
    fresh: true,
  }),
  "wet-b": cell([1.2, 1.2], 170, pool, {
    seed: 327,
    lobes: [
      [0.52, 0.46, 230],
      [0.4, 0.6, 180],
      [0.64, 0.62, 130],
    ],
    tongues: 4,
    fresh: true,
  }),
  "smear-a": cell([0.8, 2.4], 300, smear, {
    seed: 41,
    weight: 0.95,
    sway: 26,
    halts: [
      [0.1, 1],
      [0.44, 0.7],
      [0.68, 0.4],
    ],
    clutch: [[0.36, 1, 560, 1]],
  }),
  "smear-b": cell([0.7, 2.4], 300, smear, {
    seed: 57,
    weight: 0.74,
    sway: 34,
    halts: [
      [0.16, 0.6],
      [0.58, 0.9],
    ],
    clutch: [
      [0.22, -1, 480, 0.95],
      [0.54, 1, 420, 0.8],
    ],
  }),
  "smear-c": cell([0.75, 2.4], 300, smear, {
    seed: 63,
    weight: 0.62,
    sway: 18,
    halts: [
      [0.28, 0.5],
      [0.82, 0.8],
    ],
    clutch: [[0.5, -1, 520, 0.9]],
  }),
  "splat-a": cell([0.95, 0.9], 384, splat, {
    seed: 71,
    core: 98,
    count: 1300,
    reach: 440,
    drip: 7,
  }),
  "splat-b": cell([0.7, 0.7], 384, splat, {
    seed: 83,
    core: 58,
    count: 800,
    reach: 330,
    drip: 4,
  }),
  "splat-c": cell([0.8, 0.8], 368, splat, {
    seed: 97,
    at: [0.3, 0.64],
    core: 62,
    count: 900,
    aim: -0.75,
    cone: 2.2,
    reach: 560,
    drip: 4,
  }),
  "splat-d": cell([1.1, 0.75], 352, splat, {
    seed: 103,
    at: [0.13, 0.62],
    core: 30,
    count: 640,
    aim: -0.28,
    cone: 0.85,
    reach: 920,
    drip: 2,
  }),
  "drip-a": cell([0.5, 1.2], 320, drip, { seed: 113, count: 13, load: 1 }),
  "drip-b": cell([0.6, 1.2], 320, drip, { seed: 127, count: 19, load: 0.85 }),
  "drip-c": cell([0.4, 1.2], 320, drip, { seed: 139, count: 8, load: 0.95 }),
  "hand-a": cell([0.24, 0.34], 800, hand, {
    seed: 151,
    load: 1.05,
    angle: 0.06,
    at: [0.52, 0.45],
    falls: 5,
  }),
  "hand-b": cell([0.23, 0.25], 800, hand, {
    seed: 163,
    mirror: true,
    load: 0.82,
    angle: -0.12,
    at: [0.47, 0.57],
    lift: [0, 0, 0, 0.45, 0.2],
    spread: 1.25,
  }),
  "hand-c": cell([0.26, 0.52], 720, hand, {
    seed: 179,
    load: 1,
    angle: 0.1,
    at: [0.5, 0.27],
    slip: 235,
    falls: 2,
  }),
  "hand-d": cell([0.22, 0.38], 720, claw, { seed: 191, load: 1 }),
  "steps-a": cell([0.6, 2], 360, steps, { seed: 199 }),

  "leak-a": cell(
    [0.8, 1.7],
    240,
    leak,
    { seed: 211, kind: "rust", count: 9, width: 0.72 },
    "t",
  ),
  "leak-b": cell(
    [0.6, 1.7],
    240,
    leak,
    { seed: 223, kind: "damp", count: 6, width: 0.5 },
    "t",
  ),
  "leak-c": cell(
    [1, 1.6],
    224,
    leak,
    { seed: 227, kind: "grime", count: 14, width: 0.78 },
    "t",
  ),
  "leak-d": cell(
    [0.35, 1.7],
    256,
    leak,
    { seed: 229, kind: "rust", count: 2, width: 0.16 },
    "t",
  ),
  "mold-a": cell([1.2, 1.1], 256, mold, {
    seed: 233,
    spots: [
      [0.45, 0.42, 330],
      [0.68, 0.56, 260],
      [0.28, 0.66, 200],
    ],
  }),
  "mold-b": cell([0.9, 0.9], 272, mold, {
    seed: 239,
    spots: [
      [0.5, 0.45, 260],
      [0.38, 0.65, 170],
    ],
  }),
  "mold-c": cell([1.3, 0.8], 256, mold, {
    seed: 241,
    spots: [
      [0.28, 0.42, 240],
      [0.55, 0.5, 260],
      [0.78, 0.44, 210],
    ],
  }),
  "crack-a": cell([1, 1.5], 272, crack, {
    seed: 251,
    runs: [
      [0.36, 0.03, 0.62, 0.96, 3.6, 5],
      [0.47, 0.44, 0.9, 0.72, 2.2, 2],
    ],
  }),
  "crack-b": cell([1.4, 0.9], 272, crack, {
    seed: 257,
    runs: [
      [0.03, 0.7, 0.96, 0.3, 3.4, 5],
      [0.54, 0.5, 0.66, 0.94, 2, 2],
    ],
  }),
  "crack-c": cell([0.8, 1.4], 272, crack, {
    seed: 263,
    chips: 0.55,
    runs: [[0.7, 0.03, 0.34, 0.95, 2.8, 5]],
  }),
  "crack-d": cell([1.1, 1.1], 272, crack, {
    seed: 269,
    chips: 1.25,
    runs: [
      [0.5, 0.47, 0.95, 0.62, 2.9, 3],
      [0.5, 0.47, 0.12, 0.9, 3.1, 3],
      [0.5, 0.47, 0.42, 0.05, 2.7, 2],
      [0.5, 0.47, 0.66, 0.92, 2.2, 2],
      [0.5, 0.47, 0.08, 0.3, 1.9, 1],
    ],
  }),
  "soot-a": cell([0.8, 1.1], 176, soot, { seed: 271 }),
  "soot-b": cell([0.7, 1], 176, soot, { seed: 277, lean: 0.12 }),
  "moss-a": cell([0.8, 0.6], 320, moss, {
    seed: 281,
    spots: [
      [0.42, 0.5, 260, 170],
      [0.68, 0.56, 190, 130],
    ],
  }),
  "moss-b": cell([0.6, 0.6], 320, moss, {
    seed: 283,
    spots: [
      [0.5, 0.48, 190, 200],
      [0.36, 0.66, 120, 100],
    ],
  }),
  "dirt-a": cell([2, 1], 240, dirt, { seed: 293, level: 210 }, "b"),
  "dirt-b": cell([2, 1], 240, dirt, { seed: 307, level: 130 }, "b"),
  "dirt-c": cell([2, 1], 240, dirt, { seed: 311, level: 330 }, "b"),
  "scratch-a": cell([0.5, 0.5], 512, scratch, {
    seed: 313,
    hands: [
      [0.32, 0.1, 1.72, 0.72, -0.35],
      [0.6, 0.16, 1.45, 0.68, 0.25],
      [0.46, 0.26, 1.62, 0.58, -0.1],
    ],
  }),
  "scratch-b": cell([0.6, 0.4], 480, scratch, {
    seed: 317,
    hands: [
      [0.12, 0.2, 0.32, 1.05, 0.3],
      [0.3, 0.12, 1.1, 0.7, -0.3],
      [0.62, 0.14, 1.75, 0.68, 0.1],
    ],
  }),
  "tally-a": cell([0.6, 0.32], 440, tally, {
    seed: 331,
    groups: [
      [0.1, 0.28, 5],
      [0.27, 0.3, 5],
      [0.44, 0.27, 5],
      [0.61, 0.31, 5],
      [0.78, 0.28, 5],
      [0.11, 0.7, 5],
      [0.28, 0.72, 5],
      [0.46, 0.69, 5],
      [0.63, 0.72, 3],
    ],
  }),
  "bullet-a": cell([0.2, 0.2], 640, bullet, { seed: 337, size: 21 }),
  "bullet-b": cell([0.2, 0.2], 640, bullet, { seed: 347, size: 28 }),
  "burn-a": cell([1, 1], 232, burn, { seed: 349 }),

  // Left by the fight itself (src/effects/marks.js).
  "dent-a": cell([0.14, 0.14], 760, dent, { seed: 503, size: 9 }),
  "dent-b": cell([0.14, 0.14], 760, dent, { seed: 509, size: 7.2 }),
  "splinter-a": cell([0.12, 0.26], 640, splinter, { seed: 521, size: 9 }),
  "splinter-b": cell([0.12, 0.26], 640, splinter, { seed: 523, size: 7.5 }),
  "fray-a": cell([0.07, 0.07], 1100, fray, { seed: 541, size: 6.5 }),
  "shard-a": cell([0.24, 0.24], 560, shard, { seed: 547, size: 21 }),
  "shard-b": cell([0.2, 0.2], 560, shard, { seed: 557, size: 15 }),
  "spall-a": cell([0.22, 0.22], 560, spall, { seed: 563, size: 26 }),
  "spall-b": cell([0.18, 0.18], 560, spall, { seed: 569, size: 18 }),
  "star-a": cell([0.4, 0.4], 440, star, { seed: 571, size: 8 }),
  "blast-a": cell([2.4, 2.4], 112, blast, { seed: 577 }),
  "churn-a": cell([1.3, 1.3], 200, churn, { seed: 587 }),
  "bile-a": cell([0.7, 0.6], 320, bile, {
    seed: 593,
    core: 74,
    count: 520,
    reach: 300,
    drip: 5,
  }),

  "text-ils-entendent": cell([1.9, 0.44], 320, text, {
    seed: 401,
    lines: ["ILS ENTENDENT"],
  }),
  "text-ne-dors-pas": cell([1.5, 0.44], 320, text, {
    seed: 409,
    lines: ["NE DORS PAS"],
    hand: "charcoal",
    finger: 7,
  }),
  "text-aidez-nous": cell([1.4, 0.46], 320, text, {
    seed: 419,
    lines: ["AIDEZ-NOUS"],
    drips: 1.5,
  }),
  "text-elle-est-encore-la": cell([1.3, 0.74], 320, text, {
    seed: 421,
    lines: ["ELLE EST", "ENCORE LÀ"],
    room: 0.72,
  }),
  "text-n-ouvrez-pas": cell([1.5, 0.46], 320, text, {
    seed: 431,
    lines: ["N'OUVREZ PAS"],
    finger: 9,
  }),
  "text-pardon": cell([1, 0.46], 320, text, {
    seed: 433,
    lines: ["PARDON"],
    drips: 1.6,
  }),
  "text-13": cell([0.5, 0.6], 320, text, {
    seed: 439,
    lines: ["13"],
    finger: 12,
    room: 0.62,
    drips: 1.6,
  }),
  "text-eteins-la-lumiere": cell([1.3, 0.78], 320, text, {
    seed: 443,
    lines: ["ÉTEINS LA", "LUMIÈRE"],
    hand: "charcoal",
    finger: 7,
    room: 0.72,
  }),
  "text-memento-mori": cell([1.8, 0.44], 320, text, {
    seed: 449,
    lines: ["MEMENTO MORI"],
    hand: "charcoal",
    finger: 8,
  }),
  "text-ils-sont-dessous": cell([1.4, 0.74], 320, text, {
    seed: 457,
    lines: ["ILS SONT", "DESSOUS"],
    room: 0.72,
    drips: 1.3,
  }),
};
