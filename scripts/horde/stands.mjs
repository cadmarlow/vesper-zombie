// Bodies that wait: awake and restless, or standing asleep among the dead.
// Both feet hold the floor for the whole loop, each in its own way; the
// weight drifts over them and is caught again; the posture hangs from there
// and the arms swing from whatever the shoulders do.
import path from "node:path";
import { CMU_MAP } from "./sources.mjs";
import {
  centreOfMass,
  ease,
  solve,
  standing,
  take,
  through,
  toFrame,
} from "./takes.mjs";
import { footprint, settle, soleAt } from "./stride.mjs";
import { dangle, dice, posture } from "./impair.mjs";

const FPS = 60;
/** A performer standing at rest: what every pose is bent from. */
const REST = ["104_53", 0, 0.45];

const TAU = 2 * Math.PI;
/** Slow and never quite even: a sum of the first harmonics of the loop. */
function drift(roll, harmonics = 4) {
  const parts = Array.from({ length: harmonics }, (_, h) => [
    h + 1,
    roll() * Math.PI,
    0.62 ** h,
  ]);
  const total = parts.reduce((s, [, , a]) => s + a, 0) * 0.7;
  return (u) =>
    parts.reduce((s, [h, at, a]) => s + a * Math.sin(TAU * h * u + at), 0) /
    total;
}
/** Sinks for most of the loop, wakes with a start, and sinks again. */
const nodding = (u, at = 0.72) => {
  const t = (((u - at) % 1) + 1) % 1;
  return t < 0.035
    ? 1 - ease(0, 0.035, t)
    : ease(0.035, 1, t) - 0.22 * Math.sin(Math.PI * ease(0.035, 0.16, t));
};
/** Leans back, then falls forward until something stops it with a jolt. */
const BLOW = [
  [-0.12, 0],
  [-0.045, -0.7],
  [0, 1],
  [0.022, 0.72],
  [0.11, 0],
];
const knocking = (beats, u) =>
  beats.reduce((sum, at) => {
    const t = ((((u - at + 0.5) % 1) + 1) % 1) - 0.5;
    return t > -0.12 && t < 0.11 ? sum + through(BLOW, t) : sum;
  }, 0);
/** A tremor that comes and goes. */
const tremor = (u, seconds, from, to, hz = 9) =>
  Math.sin(TAU * Math.round(hz * seconds) * u) *
  ease(from, from + 0.04, u) *
  (1 - ease(to - 0.08, to, u));

// feet: left then right, see footprint(); weight: share of the left leg;
// sway: how far the weight drifts, sideways and forwards (metres);
// pose(u, waves): posture angles through the loop; arms: see dangle().
export const STANDS = {
  // Hung from its own shoulders, all the weight on one leg.
  idle_sway: {
    seconds: 7.5,
    feet: [
      { out: 0.08, ahead: 0.06, turn: 0.2 },
      { out: 0.14, ahead: -0.1, turn: 0.65, heel: 0.16 },
    ],
    weight: 0.72,
    sway: [0.042, 0.03],
    drop: 0.02,
    pose: (u, [a, b, c]) => ({
      hips: [0.06, 0.12, -0.09],
      waist: [0.27 + 0.08 * a(u), -0.2 + 0.07 * b(u), 0.2 + 0.07 * c(u)],
      neck: [0.2 + 0.12 * a(u - 0.05), 0.1 * c(u), 0.12 + 0.16 * b(u - 0.06)],
      shoulderL: [0.05, 0, 0.06],
      shoulderR: [0.05, 0, 0.17],
    }),
    arms: [{ flex: 0.18 }, { flex: 0.35 }],
  },
  // Bent double and panting, the head up: about to go.
  idle_hunched: {
    seconds: 6,
    feet: [
      { out: 0.15, ahead: 0.12, turn: 0.25 },
      { out: 0.14, ahead: -0.12, turn: 0.45, heel: 0.35 },
    ],
    weight: 0.56,
    sway: [0.03, 0.032],
    drop: 0.12,
    pose(u, [a, b, c]) {
      const breath = Math.sin(TAU * 5 * u);
      return {
        hips: [0.22, 0.06, 0],
        waist: [
          0.56 + 0.05 * breath + 0.05 * a(u),
          0.12 + 0.1 * b(u),
          0.1 + 0.05 * c(u),
        ],
        neck: [-0.42 - 0.05 * breath, -0.12 + 0.14 * c(u - 0.04), 0.14 * a(u)],
        shoulderL: [0, 0, 0.05 * breath],
        shoulderR: [0, 0, 0.1 - 0.05 * breath],
        // One arm half raised, the wrist broken.
        armR: [-0.75 + 0.05 * b(u), 0.1, -0.22],
        forearmR: [-0.85, 0.25, 0],
        handR: [1.0 + 0.1 * c(u), 0, 0],
      };
    },
    arms: [{ weight: 0.9, flex: 0.45, out: 0.2, hand: 0.35 }, null],
  },
  // One hip out, one shoulder down, the head laid on it.
  idle_drift: {
    seconds: 8.5,
    feet: [
      { out: 0.1, ahead: -0.05, turn: -0.12, heel: 0.2 },
      { out: 0.08, ahead: 0.05, turn: 0.35 },
    ],
    weight: 0.26,
    sway: [0.045, 0.026],
    drop: 0.02,
    pose: (u, [a, b, c]) => ({
      hips: [0.02, -0.12, 0.1],
      waist: [0.16 + 0.07 * a(u), 0.32 + 0.07 * b(u), -0.22 + 0.06 * c(u)],
      neck: [0.16 + 0.07 * b(u - 0.05), -0.18, -0.3 + 0.1 * a(u - 0.06)],
      shoulderL: [0.04, 0, -0.14],
    }),
    arms: [{ flex: 0.1 }, { weight: 0.75, flex: 0.95, hand: 0.6 }],
  },
  // --- Asleep on their feet ---------------------------------------------------
  // Folded over its own knees, knuckles near the floor, nodding off.
  idle_slump: {
    seconds: 9,
    feet: [
      { out: 0.12, ahead: 0.02, turn: 0.1 },
      { out: 0.11, ahead: -0.03, turn: 0.35 },
    ],
    weight: 0.55,
    sway: [0.036, 0.034],
    drop: 0.09,
    pose(u, [a, b, c]) {
      const sunk = nodding(u);
      return {
        hips: [0.46 + 0.14 * sunk, 0, 0.03],
        waist: [0.88 + 0.24 * sunk, 0.14 + 0.05 * b(u), 0.1 + 0.05 * a(u)],
        shoulderR: [0.12, 0, 0],
        neck: [0.42 + 0.3 * sunk, 0.12 * c(u), 0.16 + 0.1 * b(u - 0.05)],
      };
    },
    arms: [
      { flex: 0.06, out: 0.04 },
      { flex: 0.12, out: 0.06 },
    ],
  },
  // Wrung like a cloth, the face turned away, one arm locked in a spasm.
  idle_wrung: {
    seconds: 8,
    feet: [
      { out: 0.07, ahead: 0.04, turn: -0.3 },
      { out: 0.09, ahead: -0.05, turn: 0.1 },
    ],
    weight: 0.42,
    sway: [0.018, 0.014],
    drop: 0.01,
    jaw: 0.12,
    pose(u, [a, b, c]) {
      const shiver =
        tremor(u, 8, 0.12, 0.36) + 0.7 * tremor(u, 8, 0.66, 0.8, 11);
      return {
        hips: [0, -0.15, 0.04],
        waist: [0.05 + 0.03 * a(u), 0.5 + 0.04 * b(u), 0.16],
        chest: [0.1, 0.2, 0.06 + 0.012 * shiver],
        neck: [
          -0.12 + 0.05 * c(u),
          0.45 + 0.05 * a(u - 0.05) + 0.03 * shiver,
          0.42 + 0.06 * b(u - 0.05) + 0.03 * shiver,
        ],
        shoulderR: [0, 0, 0.22],
        armR: [0.35, 0, -0.1 + 0.02 * shiver],
        forearmR: [-1.75, 0.35, 0],
        handR: [0.9 + 0.08 * shiver, 0, 0],
      };
    },
    arms: [{ flex: 0.08 }, null],
  },
  // Head fallen back, mouth open to the ceiling.
  idle_bowed: {
    seconds: 8,
    feet: [
      { out: 0.1, ahead: 0.03, turn: 0.3 },
      { out: 0.1, ahead: -0.04, turn: 0.45 },
    ],
    weight: 0.5,
    sway: [0.036, 0.03],
    drop: 0.03,
    jaw: 0.42,
    pose: (u, [a, b, c]) => ({
      hips: [-0.06, 0, 0],
      waist: [-0.2 + 0.05 * a(u), 0.08 * b(u), 0.05 * c(u)],
      neck: [
        -0.72 + 0.12 * a(u - 0.05),
        0.2 + 0.12 * c(u),
        0.22 + 0.16 * b(u - 0.06),
      ],
      shoulderL: [0.05, 0, -0.08],
      shoulderR: [0.05, 0, 0.12],
    }),
    arms: [
      { flex: 0.1, out: 0.06 },
      { flex: 0.05, out: 0.06 },
    ],
  },
  // Rocks from heel to toe, as if its forehead met a wall every time.
  idle_rock: {
    seconds: 7,
    feet: [
      { out: 0.07, ahead: 0.01, turn: 0 },
      { out: 0.08, ahead: -0.01, turn: 0.12 },
    ],
    weight: 0.5,
    sway: [0.008, 0],
    drop: 0.015,
    // Three blows, a silence, one more.
    beat: [0.08, 0.25, 0.42, 0.76],
    pose: (u, [a, b], lean) => ({
      body: [0.03 + 0.08 * lean, 0, 0],
      waist: [0.1 + 0.13 * lean, 0.03 * a(u), 0.05],
      neck: [0.28 + 0.16 * lean, 0.03 * b(u), 0.07],
    }),
    arms: [{ flex: 0.12 }, { flex: 0.12 }],
  },
};

const copy = (f) => ({
  world: new Map([...f.world].map(([name, q]) => [name, q.clone()])),
  hips: f.hips.clone(),
  feet: f.feet,
});

export function buildStand(target, name, sources) {
  const recipe = STANDS[name],
    roll = dice(name);
  const [id, from, to] = REST;
  const file = path.join(sources, "cmu", `${id}.bvh`);
  const rest = take(target, file, CMU_MAP, standing(file, [from, to]), [
    from,
    to,
  ]).frames[0];
  const n = Math.round(recipe.seconds * FPS);
  const feet = recipe.feet.map((foot, side) => footprint(target, side, foot));
  // The game moves the body around the point that carries its weight.
  const [left, right] = feet.map((foot, side) => {
    const { heel, ball } = soleAt(target, foot, side);
    return heel.lerp(ball, 0.55).setY(0);
  });
  const under = left.lerp(right, 1 - recipe.weight);
  for (const foot of feet) foot.p.sub(under);
  const t = {
    fps: FPS,
    stride: 0,
    frames: Array.from({ length: n }, () => ({ ...copy(rest), feet })),
  };
  const waves = Array.from({ length: 5 }, () => drift(roll));
  posture(t, (_, u) =>
    recipe.pose(u, waves, recipe.beat && knocking(recipe.beat, u)),
  );
  // Leans from the ankles with the weight, then the hips go wherever the
  // posture needs them to keep that weight over the feet.
  const [aside, ahead] = [waves[3], waves[4]].map(
    (wave, i) => (u) => recipe.sway[i] * wave(u),
  );
  posture(t, (_, u) => ({
    body: [ahead(u) * 1.1, 0, -aside(u) * 1.1],
  }));
  for (let r = 0; r < 4; r++)
    t.frames.forEach((f, i) => {
      const c = centreOfMass(solve(target, f));
      const lean = recipe.beat ? 0.035 * knocking(recipe.beat, i / n) : 0;
      f.hips.x += aside(i / n) - c.x;
      f.hips.z += ahead(i / n) + lean - c.z;
    });
  settle(target, t, { drop: recipe.drop, knee: 6 });
  recipe.arms.forEach((arm, side) => arm && dangle(target, t, side, arm));
  return t;
}

/** Frames of a performance that stays where it is, as a clip. */
export function clipOf(target, t, { fps = 30, loop } = {}) {
  const n = t.frames.length - (loop ? 0 : 1),
    m = Math.round((n * fps) / t.fps);
  return {
    fps: (m * t.fps) / n,
    rootName: target.joints[0].name,
    frames: Array.from({ length: m + 1 }, (_, i) =>
      toFrame(
        target,
        solve(target, t.frames[Math.round((i * n) / m) % t.frames.length]),
      ),
    ),
    speed: 0,
  };
}
