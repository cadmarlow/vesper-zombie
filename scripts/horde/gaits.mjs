// The walks and runs of the horde. Each one starts from a captured
// performance, then gets its own injury: a leg that drags, a knee that no
// longer bends, an ankle rolled over, an arm that hangs dead. stride.mjs
// works out the plants and the balance such a body would need.
import path from "node:path";
import * as T from "three";
import { CMU_MAP } from "./sources.mjs";
import {
  solve,
  soundAnkles,
  standing,
  straighten,
  take,
  toFrame,
} from "./takes.mjs";
import {
  balance,
  clearSwings,
  cutLoop,
  easeLegs,
  evenSwings,
  findContacts,
  findLoop,
  loopContacts,
  massPath,
  plant,
  polish,
  settle,
  stiffen,
  swingLimits,
  touchDown,
} from "./stride.mjs";
import {
  armSwing,
  dangle,
  dice,
  leaning,
  limpRhythm,
  mirrorTake,
  posture,
  relax,
  repeat,
  rhythm,
  stagger,
  stretch,
  unhurry,
  wander,
} from "./impair.mjs";

const L = 0,
  R = 1;
const DEAD = {},
  STIFF = { flex: 0.12, hand: 0.25, damping: 3 };

/** Hips and trunk of a body that swings a leg it cannot bend. */
function lurch(t, bad, { hike = 0.12, fall = 0.14, nod = 0.1 } = {}) {
  const lean = leaning(t);
  const s = bad ? -1 : 1;
  return posture(t, (i) => {
    const swing = lean[1 - bad][i],
      stance = lean[bad][i];
    return {
      // The hip of the bad leg is pulled up to clear the floor…
      body: [0, 0, s * hike * swing],
      // …and the whole trunk drops over that leg when it has to stand.
      waist: [nod * stance, 0, s * (-fall * stance - hike * 0.6 * swing)],
      neck: [0, 0, s * fall * 0.5 * stance],
    };
  });
}
const wave = (u, turns = 1, phase = 0) =>
  Math.sin(2 * Math.PI * (u * turns + phase));

// from: capture, seconds; loop: shortest and longest cut, seconds;
// speed: m/s; reach: length of the steps against the capture;
// limp: [bad leg, rhythm]; steps, width: see plant(); arms: see dangle(),
// null keeps the performer's; turns: strides repeated within the loop, each
// one `uneven` in its own way.
export const GAITS = {
  // --- Slow: 0.6 to 1 m/s ---------------------------------------------------
  // Lurches from one step to the next, folding at the waist; a foot scrapes.
  walk_shamble: {
    from: ["120_22", 2, 10],
    loop: [2, 6],
    speed: 0.78,
    reach: 1.15,
    limp: [R, { hurry: 0.35, linger: 0.15 }],
    steps: [{}, { drag: 0.85, turn: 0.45, point: 0.3, ahead: -0.05 }],
    width: 0.16,
    arms: [{ weight: 0.75 }, { flex: 0.2 }],
  },
  // Bent double, short quick steps, head craned up to see.
  walk_shamble_reach: {
    from: ["137_33", 2, 14],
    loop: [3, 6],
    speed: 0.72,
    reach: 1.5,
    limp: [L, { hurry: 0.3, linger: 0.15 }],
    steps: [{ drag: 0.5, turn: 0.25 }, { turn: 0.1 }],
    width: 0.17,
    pose: (t) =>
      posture(t, () => ({
        waist: [0.05, 0.1, 0.1],
        neck: [0.02, -0.1, -0.24],
      })),
    arms: [{ weight: 0.9 }, { weight: 0.8, flex: 0.5 }],
  },
  // Slumped shuffle, chin on the chest, arms forgotten.
  walk_slouch: {
    from: ["142_07", 4, 26],
    loop: [3, 6],
    speed: 0.7,
    reach: 1.65,
    limp: [R, { hurry: 0.35, linger: 0.2 }],
    steps: [{ drag: 0.35 }, { drag: 0.8, turn: 0.3, ahead: -0.04 }],
    width: 0.15,
    pose: (t) =>
      posture(t, () => ({
        waist: [0.16, -0.12, -0.1],
        neck: [0.22, 0.1, 0.22],
        shoulderR: [0.05, 0, 0.12],
      })),
    arms: [DEAD, { flex: 0.15 }],
  },
  // Useless leg: turned out, hauled along by the trunk.
  walk_drag: {
    turns: 2,
    from: ["91_25", 2.5, 12.5],
    loop: [2.4, 6],
    speed: 0.74,
    reach: 1.12,
    limp: [R, { hurry: 0.7, linger: 0.25 }],
    steps: [{}, { drag: 1, turn: 0.75, point: 0.35, ahead: -0.13, out: 0.03 }],
    width: 0.18,
    trust: [1, 0.6],
    pose: (t) => lurch(t, R, { hike: 0.1, fall: 0.16, nod: 0.12 }),
    arms: [{ weight: 0.55 }, DEAD],
  },
  // One arm drawn up against the chest, staring ahead.
  walk_reach: {
    from: ["142_12", 3, 16],
    loop: [3, 6],
    speed: 0.82,
    reach: 1.3,
    limp: [L, { hurry: 0.35, linger: 0.15 }],
    steps: [{ drag: 0.5, turn: 0.2 }, {}],
    width: 0.15,
    pose: (t) =>
      posture(t, () => ({ waist: [0.1, 0, 0.08], neck: [0.05, 0.1, -0.2] })),
    arms: [null, DEAD],
  },
  // Rigor: both knees almost locked, the weight thrown from side to side.
  walk_mummy: {
    turns: 3,
    from: ["104_19", 1, 6.5],
    loop: [1, 4],
    speed: 0.86,
    reach: 0.8,
    limp: [L, { hurry: 0.2, linger: 0.1 }],
    steps: [{ arc: 0.03 }, { arc: 0.03, drag: 0.2, turn: 0.2 }],
    stiff: [20, 14],
    width: 0.25,
    pose(t, target) {
      const lean = leaning(t);
      relax(target, t, "waist", 0.4);
      posture(t, (i) => {
        const side = lean[R][i] - lean[L][i];
        return {
          body: [0, 0.08 * side, 0.17 * side],
          waist: [0.06, 0, 0.1 * side],
          neck: [0.1, 0.12, 0.26 - 0.12 * side],
        };
      });
    },
    arms: [STIFF, { ...STIFF, flex: 0.6 }],
  },
  // Low on bent knees, trunk level with the ground, watching.
  walk_stalk: {
    from: ["77_19", 0.8, 8.3],
    loop: [1.4, 5],
    speed: 1.05,
    reach: 1.25,
    limp: [R, { hurry: 0.3, linger: 0.1 }],
    steps: [{}, { turn: 0.2, drag: 0.1 }],
    width: 0.17,
    pose: (t) =>
      posture(t, () => ({ waist: [0.12, 0, 0.06], neck: [-0.1, 0, -0.22] })),
    arms: [
      { weight: 0.8, flex: 0.7 },
      { weight: 0.55, flex: 0.9 },
    ],
  },
  // Spine wrung round, one shoulder leading the way.
  walk_twist: {
    from: ["137_42", 2, 16.5],
    loop: [2, 6],
    speed: 0.98,
    reach: 1.35,
    limp: [L, { hurry: 0.35, linger: 0.15 }],
    steps: [{ turn: 0.35, drag: 0.6 }, {}],
    width: 0.15,
    pose: (t) =>
      posture(t, () => ({
        waist: [0.1, 0.38, 0.14],
        neck: [0.05, -0.42, -0.26],
        shoulderL: [0, 0, -0.1],
      })),
    arms: [DEAD, { weight: 0.8, flex: 0.6 }],
  },
  // A big body: slow, wide, the floor shaking under each step.
  walk_heavy: {
    from: ["104_19", 1, 6.5],
    loop: [1, 4],
    turns: 3,
    speed: 1.15,
    reach: 1.2,
    limp: [L, { hurry: 0.3, linger: 0.15 }],
    steps: [{ turn: 0.35, drag: 0.1, ahead: -0.07 }, { turn: 0.25 }],
    width: 0.34,
    drop: 0.04,
    pose(t) {
      const lean = leaning(t);
      posture(t, (i) => {
        const side = lean[R][i] - lean[L][i];
        return {
          body: [0, 0.05 * side, 0.08 * side],
          waist: [0.34 + 0.08 * lean[L][i], 0.1 * side, 0.13 * side],
          neck: [-0.05, 0, 0.1 - 0.08 * side],
          armL: [0, 0, -0.25],
          armR: [0, 0, 0.25],
        };
      });
    },
    arms: [
      { weight: 0.7, out: 0.3 },
      { weight: 0.85, out: 0.32, flex: 0.45 },
    ],
  },
  // --- Walks: 1 to 1.5 m/s ---------------------------------------------------
  // The knee no longer bends: the leg swings round and slams down.
  walk_limp: {
    turns: 3,
    from: ["104_19", 1, 6.5],
    loop: [1, 4],
    speed: 1.2,
    limp: [L, { hurry: 0.75, linger: 0.2 }],
    steps: [{ arc: 0.05, turn: 0.35, ahead: -0.1, drag: 0.15 }, {}],
    stiff: [16, 0],
    width: 0.17,
    pose(t) {
      lurch(t, L, { hike: 0.17, fall: 0.2, nod: 0.16 });
      posture(t, () => ({ waist: [0.16, 0, 0], neck: [0.1, 0.12, 0.1] }));
    },
    arms: [DEAD, { weight: 0.6, flex: 0.5 }],
  },
  // Doubled over a wound, arm held against it.
  walk_hurt: {
    from: ["91_26", 1.8, 9],
    loop: [1.8, 5],
    speed: 1.02,
    limp: [R, { hurry: 0.45, linger: 0.2 }],
    steps: [{}, { drag: 0.6, turn: 0.2, ahead: -0.06 }],
    width: 0.15,
    pose: (t) =>
      posture(t, () => ({
        waist: [0.3, 0.12, -0.12],
        neck: [-0.05, -0.1, -0.15],
      })),
    arms: [{ weight: 0.8 }, null],
  },
  // Always about to fall, legs catching up with the body.
  walk_drunk: {
    from: ["137_16", 1, 12],
    loop: [2.4, 6],
    speed: 1.2,
    limp: [L, { hurry: 0.3, linger: 0.1 }],
    steps: [{}, { turn: 0.25, drag: 0.1 }],
    width: 0.14,
    pose: (t) =>
      posture(t, () => ({ waist: [0.2, 0, 0], neck: [0.12, 0, -0.18] })),
    arms: [{ weight: 0.7 }, { weight: 0.85 }],
  },
  // --- Fast: 1.5 to 2.2 m/s --------------------------------------------------
  // Hurries on an ankle that folds under it.
  walk_fast: {
    turns: 2,
    from: ["91_17", 1.5, 6],
    loop: [0.9, 4],
    speed: 1.7,
    limp: [R, { hurry: 0.8, linger: 0.15 }],
    steps: [{}, { ankle: 0.42, turn: 0.5, drag: 0.35, ahead: -0.1 }],
    width: 0.15,
    pose(t) {
      lurch(t, R, { hike: 0.08, fall: 0.2, nod: 0.2 });
      posture(t, () => ({ waist: [0.28, 0, 0], neck: [-0.05, 0.1, -0.2] }));
      armSwing(t, L, 0.7);
    },
    arms: [null, DEAD],
  },
  // Leans into the chase, one arm already out for its prey.
  walk_fast_reach: {
    turns: 2,
    from: ["91_17", 1.5, 6],
    loop: [0.9, 4],
    speed: 1.65,
    limp: [L, { hurry: 0.6, linger: 0.15 }],
    steps: [{ arc: 0.05, turn: 0.3, drag: 0.4, ahead: -0.08 }, {}],
    stiff: [22, 0],
    width: 0.16,
    ahead: 0.03,
    pose(t) {
      lurch(t, L, { hike: 0.14, fall: 0.16, nod: 0.14 });
      posture(t, (i, u) => ({
        waist: [0.3, 0.18, 0.06],
        neck: [-0.12, -0.1, 0.16],
        armR: [-0.75 + 0.12 * wave(u), 0.15, 0],
        forearmR: [-0.35, 0.1, 0],
        handR: [0.45, 0, 0],
      }));
    },
    arms: [DEAD, null],
  },
  // Head down, shoulders rolled in, both arms loose: sheer momentum.
  walk_brisk: {
    turns: 4,
    from: ["132_18", 0.4, 3.6],
    loop: [0.8, 3],
    speed: 1.9,
    limp: [R, { hurry: 0.4, linger: 0.1 }],
    steps: [{ drag: 0.2 }, { turn: 0.2, drag: 0.5, ahead: -0.05 }],
    width: 0.14,
    ahead: 0.03,
    pose: (t) =>
      posture(t, () => ({
        waist: [0.38, -0.08, -0.08],
        neck: [0.1, 0.1, 0.24],
      })),
    arms: [{ damping: 1.4 }, { damping: 1.4, flex: 0.2 }],
  },
  // --- Runs: 2.5 to 5 m/s ----------------------------------------------------
  // Flat out on two uneven legs, one arm flying loose.
  run_crazed: {
    turns: 3,
    uneven: 0.6,
    from: ["09_01", 0, 1.24],
    loop: [0.5, 1],
    speed: 3.5,
    limp: [R, { hurry: 0.3, linger: 0.1 }],
    steps: [{}, { turn: 0.3, drag: 0.15, ahead: -0.06 }],
    width: 0.12,
    balance: 0,
    ahead: 0.05,
    pose(t) {
      armSwing(t, L, 1.25);
      posture(t, () => ({
        body: [0.06, 0, 0],
        waist: [0.3, 0.1, -0.08],
        neck: [-0.22, -0.08, 0.14],
        armL: [-0.4, 0, 0.15],
      }));
    },
    arms: [null, { damping: 2.6, flex: 0.35, jolt: 6 }],
  },
  // Both hands already on you, trunk pitched forward.
  run_reach: {
    turns: 3,
    uneven: 0.6,
    from: ["35_18", 0, 1.46],
    loop: [0.5, 1.1],
    speed: 3.2,
    limp: [L, { hurry: 0.35, linger: 0.1 }],
    steps: [{ turn: 0.25, drag: 0.1, ahead: -0.07 }, {}],
    width: 0.12,
    balance: 0,
    ahead: 0.05,
    pose(t) {
      armSwing(t, L, 0.45);
      armSwing(t, R, 0.6);
      posture(t, (i, u) => ({
        body: [0.05, 0, 0],
        waist: [0.32, -0.12, 0.05],
        neck: [-0.28, 0.1, -0.1],
        armL: [-0.95 + 0.1 * wave(u), -0.25, 0],
        forearmL: [0.35, 0, 0],
        armR: [-0.5 + 0.12 * wave(u, 1, 0.3), 0.1, 0],
        handL: [0.5, 0, 0],
        handR: [0.4, 0, 0],
      }));
    },
    arms: [null, null],
  },
  // A sprint thrown forward, head low.
  run_sprint: {
    turns: 4,
    uneven: 0.4,
    from: ["143_01", 0, 0.84],
    loop: [0.3, 0.8],
    contact: { least: 0.05 },
    speed: 4.9,
    limp: [L, { hurry: 0.2, linger: 0.05 }],
    steps: [{ turn: 0.15 }, {}],
    width: 0.11,
    balance: 0,
    ahead: 0.06,
    pose(t) {
      armSwing(t, R, 1.2);
      posture(t, () => ({
        body: [0.08, 0, 0],
        waist: [0.26, 0, 0.05],
        neck: [-0.2, 0.05, -0.12],
        armR: [-0.2, 0, -0.2],
      }));
    },
    arms: [{ weight: 0.6, damping: 3, jolt: 5 }, null],
  },
  // Loping on a bad ankle, dropping onto it at every stride.
  run_jog: {
    turns: 3,
    uneven: 0.6,
    from: ["16_35", 0, 1.35],
    loop: [0.5, 1.1],
    speed: 2.75,
    limp: [R, { hurry: 0.45, linger: 0.12 }],
    steps: [{}, { ankle: 0.3, turn: 0.45, drag: 0.25, ahead: -0.1 }],
    width: 0.13,
    balance: 0,
    ahead: 0.05,
    pose(t) {
      lurch(t, R, { hike: 0.05, fall: 0.2, nod: 0.18 });
      posture(t, () => ({
        body: [0.05, 0, 0],
        waist: [0.3, 0.05, 0],
        neck: [-0.15, 0, 0.2],
      }));
    },
    arms: [
      { weight: 0.7, damping: 3, flex: 0.5, jolt: 5 },
      { damping: 2.6, jolt: 6 },
    ],
  },
  // A stiff leg swung round at full speed.
  run_broken: {
    turns: 3,
    uneven: 0.6,
    from: ["104_37", 0, 1.25],
    loop: [0.5, 1.1],
    speed: 3.3,
    limp: [L, { hurry: 0.5, linger: 0.12 }],
    steps: [{ arc: 0.08, turn: 0.4, drag: 0.35, ahead: -0.1 }, {}],
    stiff: [30, 0],
    width: 0.13,
    balance: 0,
    ahead: 0.05,
    pose(t) {
      lurch(t, L, { hike: 0.16, fall: 0.18, nod: 0.16 });
      posture(t, () => ({
        body: [0.05, 0, 0],
        waist: [0.25, 0.1, 0],
        neck: [-0.2, -0.1, -0.16],
        armR: [-0.3, 0, -0.1],
      }));
    },
    arms: [{ damping: 2.6, flex: 0.25, jolt: 6 }, null],
  },
  // Heavy charge: wide stance, the shoulders rolling with every step.
  run_gorilla: {
    turns: 3,
    from: ["104_19", 1, 6.5],
    loop: [1, 4],
    speed: 1.6,
    reach: 1.3,
    limp: [R, { hurry: 0.25, linger: 0.1 }],
    steps: [{ turn: 0.3 }, { turn: 0.4, ahead: -0.05 }],
    width: 0.36,
    drop: 0.05,
    ahead: 0.03,
    pose(t) {
      const lean = leaning(t);
      posture(t, (i) => {
        const side = lean[R][i] - lean[L][i];
        return {
          body: [0.04, 0, 0.05 * side],
          waist: [0.42, 0.16 * side, 0.16 * side],
          neck: [-0.24, -0.12 * side, -0.08 * side],
          armL: [-0.15, 0, -0.32],
          armR: [-0.15, 0, 0.32],
        };
      });
      armSwing(t, L, 1.3);
      armSwing(t, R, 1.3);
    },
    arms: [
      { weight: 0.35, out: 0.35 },
      { weight: 0.35, out: 0.35 },
    ],
  },
};

/** The body's weight, not its hips, sits on the spot the game moves around. */
function centre(target, t) {
  const n = t.frames.length;
  const off = massPath(target, t)
    .reduce(
      (s, c, i) => s.add(c.setZ(c.z - (t.stride * i) / n)),
      new T.Vector3(),
    )
    .divideScalar(n)
    .setY(0);
  for (const f of t.frames)
    for (const p of [f.hips, ...f.feet.map((s) => s.p)]) p.sub(off);
  return t;
}

/** Subjects without a moment at rest borrow this one. */
const REST = ["104_19", 0.2, 0.6];
const RESTLESS = /^(09|16|35|141|143)_|^104_(13|16|17|37|53)$/;

/** `recipe`: that of somebody else, in the same terms as those above. */
export function buildGait(target, name, sources, recipe = GAITS[name]) {
  const roll = dice(name),
    uneven = recipe.uneven ?? 1;
  const file = (id) => path.join(sources, "cmu", `${id}.bvh`);
  const [id, from, to] = recipe.from;
  const [rest, r0, r1] =
    recipe.rest || (RESTLESS.test(id) ? REST : [id, 0.2, 0.6]);
  const stand = standing(file(rest), [r0, r1]);
  let whole = straighten(take(target, file(id), CMU_MAP, stand, [from, to]));
  soundAnkles(target, whole);
  if (recipe.mirror) whole = mirrorTake(target, whole);
  const [min, max] = recipe.loop;
  const cut = findLoop(whole, findContacts(target, whole, recipe.contact), {
    min,
    max,
  });
  let t = cutLoop(whole, cut, { blend: Math.min(0.35, max * 0.2) });
  t.contacts = loopContacts(target, t, recipe.contact);
  const source = { id, at: from + cut.a / t.fps, score: cut.score };
  if (recipe.reach) stretch(t, recipe.reach);
  if (recipe.turns) t = repeat(t, recipe.turns);
  if (recipe.limp) t = limpRhythm(t, ...recipe.limp);
  t = stagger(t, roll, 0.16 * uneven);
  // The natural speed is then a matter of rhythm, within what legs can do.
  const pace = () => {
    const now = (t.stride * t.fps) / t.frames.length;
    t = rhythm(t, () => recipe.speed / now);
  };
  pace();
  for (let r = 0; r < 4; r++) {
    t = unhurry(t, recipe.swing);
    pace();
  }
  const strays = t.contacts.map((list) =>
    list.map(() => ({
      ahead: 0.035 * uneven * roll(),
      out: 0.014 * uneven * roll(),
      turn: 0.08 * uneven * roll(),
    })),
  );
  plant(target, t, {
    edits: recipe.steps,
    width: recipe.width,
    stray: (side, step) => strays[side][step],
  });
  evenSwings(t);
  recipe.pose?.(t, target);
  wander(t, roll, 0.07 * uneven);
  balance(target, t, {
    amount: recipe.balance ?? 0.85,
    ahead: recipe.ahead,
    trust: recipe.trust,
  });
  polish(t);
  settle(target, t, { drop: recipe.drop });
  swingLimits(target, t);
  recipe.stiff?.forEach((flex, side) => flex && stiffen(target, t, side, flex));
  easeLegs(target, t);
  touchDown(t);
  clearSwings(target, t, recipe.steps);
  recipe.arms?.forEach((arm, side) => arm && dangle(target, t, side, arm));
  return Object.assign(centre(target, t), { source });
}

/**
 * A finished gait as an in-place clip: the planted feet run backwards at
 * exactly the speed of the walk. `feet` tells when each one is down, in
 * fractions of the loop (the end of a contact may pass 1).
 */
export function gaitClip(target, t, fps = 30) {
  const n = t.frames.length,
    m = Math.round((n * fps) / t.fps);
  const frames = t.frames.map((f, i) => {
    const { rotations, root } = toFrame(target, solve(target, f));
    root.z -= (t.stride * i) / n;
    return { rotations, root };
  });
  const at = (i) => {
    const whole = Math.floor(i),
      share = i - whole;
    const a = frames[whole % n],
      b = frames[(whole + 1) % n];
    return {
      rotations: new Map(
        [...a.rotations].map(([name, q]) => [
          name,
          q.clone().slerp(b.rotations.get(name), share),
        ]),
      ),
      root: a.root.clone().lerp(b.root, share),
    };
  };
  const share = (v) => +(v / n).toFixed(4);
  return {
    fps: (m * t.fps) / n,
    rootName: target.joints[0].name,
    frames: Array.from({ length: m + 1 }, (_, i) => at((i * n) / m)),
    speed: (t.stride * t.fps) / n,
    feet: t.contacts.map((list) =>
      list.map((c) => [share(c.from), share(c.to)]),
    ),
  };
}
