// Blows. The body commits: the weight goes back, a foot steps in, the hips
// drive, the chest follows, the arm comes last, and then all of it has to be
// hauled upright again. Hands are described by where they go; the elbows and
// shoulders follow, and an arm that has nothing to do is thrown around.
import path from "node:path";
import * as T from "three";
import { CMU_MAP } from "./sources.mjs";
import {
  B,
  SIDES,
  centreOfMass,
  clamp,
  ease,
  solve,
  standing,
  take,
  through,
} from "./takes.mjs";
import { footprint, settle, soleAt } from "./stride.mjs";
import { dangle, dice, posture, wander } from "./impair.mjs";

const FPS = 60;
const L = 0,
  R = 1;
/** A performer standing at rest: what every blow starts from. */
const REST = ["104_53", 0, 0.45];

// All times are fractions of the clip. Curves are keyed: [time, …values].
// feet: where both start, see footprint(); steps: where one goes, and when;
// heels: how far each heel is off the floor while the foot stands;
// mass: where the weight is, sideways and forward (metres); drop: how low;
// turns: posture angles, see posture(); hands: [time, x, y, z (metres),
// palm turned down, wrist bent] on the right side of the body, `elbow` where
// it points; loose: an arm that hangs, see dangle().
export const BLOWS = {
  // A diagonal rake thrown from the back foot, the whole body behind it.
  attack_claw: {
    seconds: 1.15,
    contact: 0.42,
    feet: [
      { out: 0.11, ahead: 0.03, turn: 0.2 },
      { out: 0.13, ahead: -0.08, turn: 0.5 },
    ],
    steps: [
      { side: L, from: 0.19, to: 0.385, ahead: 0.4, out: 0.13, turn: 0.1 },
      { side: L, from: 0.68, to: 0.88, ahead: 0.03, out: 0.11, turn: 0.2 },
    ],
    heels: [
      [
        [0, 0],
        [1, 0],
      ],
      [
        [0, 0],
        [0.24, 0.1],
        [0.42, 0.8],
        [0.6, 0.65],
        [0.82, 0.05],
        [1, 0],
      ],
    ],
    mass: [
      [0, 0, 0],
      [0.17, -0.05, -0.07],
      [0.42, 0.02, 0.2],
      [0.55, 0.05, 0.29],
      [0.8, 0.01, 0.06],
      [1, 0, 0],
    ],
    drop: [
      [0, 0.03],
      [0.2, 0.075],
      [0.42, 0.06],
      [0.56, 0.12],
      [0.82, 0.05],
      [1, 0.03],
    ],
    turns: {
      hips: [
        [0, 0.05, 0, 0],
        [0.2, -0.04, -0.32, 0.05],
        [0.39, 0.14, 0.32, -0.03],
        [0.55, 0.3, 0.42, -0.06],
        [0.8, 0.12, 0.1, 0],
        [1, 0.05, 0, 0],
      ],
      waist: [
        [0, 0.22, 0, 0.04],
        [0.24, -0.06, -0.44, 0.18],
        [0.31, -0.16, -0.54, 0.16],
        [0.42, 0.34, 0.3, -0.1],
        [0.53, 0.72, 0.58, -0.24],
        [0.72, 0.6, 0.34, -0.14],
        [1, 0.22, 0, 0.04],
      ],
      neck: [
        [0, 0.05, 0, 0.08],
        [0.29, -0.2, 0.5, 0.16],
        [0.42, -0.12, -0.4, -0.05],
        [0.55, -0.42, -0.6, 0.16],
        [0.75, -0.3, -0.3, 0.24],
        [1, 0.05, 0, 0.08],
      ],
    },
    hands: [
      [0, -0.3, 0.83, 0.08, 0.3, 0.15],
      [0.12, -0.44, 0.98, -0.12, 0.4, 0.1],
      [0.24, -0.58, 1.52, -0.24, 0.7, -0.4],
      [0.31, -0.5, 1.8, -0.1, 0.9, -0.7],
      [0.42, -0.08, 1.5, 0.84, 1.4, 0.1],
      [0.48, 0.24, 1.24, 0.82, 1.5, 0.5],
      [0.57, 0.42, 0.86, 0.52, 1.2, 0.5],
      [0.72, 0.2, 0.74, 0.36, 0.8, 0.3],
      [0.88, -0.18, 0.8, 0.16, 0.4, 0.2],
      [1, -0.3, 0.83, 0.08, 0.3, 0.15],
    ],
    elbow: [
      [0, -0.5, -0.6, -0.6],
      [0.24, -0.8, -0.4, -0.5],
      [0.42, -0.8, -0.5, -0.1],
      [0.6, -0.4, -0.8, 0],
      [1, -0.5, -0.6, -0.6],
    ],
    loose: { flex: 0.45, damping: 3, jolt: 9, out: 0.12 },
  },
  // Both arms open wide, clamp shut on the prey and haul it into the teeth.
  attack_grab: {
    seconds: 1.25,
    contact: 0.46,
    feet: [
      { out: 0.13, ahead: -0.07, turn: 0.4 },
      { out: 0.12, ahead: 0.03, turn: 0.25 },
    ],
    steps: [
      { side: R, from: 0.2, to: 0.42, ahead: 0.38, out: 0.13, turn: 0.15 },
      { side: R, from: 0.74, to: 0.92, ahead: 0.03, out: 0.12, turn: 0.25 },
    ],
    heels: [
      [
        [0, 0],
        [0.28, 0.1],
        [0.46, 0.6],
        [0.6, 0.85],
        [0.72, 0.7],
        [0.88, 0],
        [1, 0],
      ],
      [
        [0, 0],
        [1, 0],
      ],
    ],
    mass: [
      [0, 0, 0],
      [0.18, 0.05, -0.08],
      [0.46, 0, 0.2],
      [0.6, -0.03, 0.32],
      [0.72, -0.02, 0.28],
      [0.88, 0, 0.04],
      [1, 0, 0],
    ],
    drop: [
      [0, 0.03],
      [0.22, 0.06],
      [0.46, 0.05],
      [0.62, 0.09],
      [0.88, 0.05],
      [1, 0.03],
    ],
    turns: {
      hips: [
        [0, 0.05, 0, 0],
        [0.24, -0.08, 0.1, 0.03],
        [0.46, 0.2, 0.08, 0],
        [0.62, 0.32, 0.12, 0],
        [1, 0.05, 0, 0],
      ],
      waist: [
        [0, 0.22, 0, 0.04],
        [0.28, -0.2, 0.2, 0.08],
        [0.46, 0.34, -0.1, 0.03],
        [0.57, 0.62, -0.12, 0.14],
        [0.64, 0.44, 0.12, -0.08],
        [0.71, 0.6, -0.1, 0.14],
        [0.85, 0.42, 0, 0],
        [1, 0.22, 0, 0.04],
      ],
      neck: [
        [0, 0.05, 0, 0.08],
        [0.3, -0.12, -0.24, -0.16],
        [0.47, -0.62, 0.06, 0.12],
        [0.57, -0.02, -0.14, 0.34],
        [0.64, -0.44, 0.2, -0.3],
        [0.71, -0.04, -0.16, 0.32],
        [0.85, -0.2, 0, 0],
        [1, 0.05, 0, 0.08],
      ],
    },
    hands: [
      [0, -0.3, 0.83, 0.08, 0.3, 0.15],
      [0.14, -0.46, 1.04, -0.04, 0.5, -0.2],
      [0.28, -0.5, 1.52, 0.12, 0.9, -0.7],
      [0.44, -0.17, 1.46, 0.9, 1.2, 0.2],
      [0.57, -0.15, 1.38, 0.7, 1, 0.8],
      [0.64, -0.19, 1.34, 0.8, 1, 0.6],
      [0.71, -0.15, 1.3, 0.66, 1, 0.8],
      [0.84, -0.28, 0.98, 0.42, 0.7, 0.4],
      [1, -0.3, 0.83, 0.08, 0.3, 0.15],
    ],
    other: [
      [0, -0.3, 0.83, 0.08, 0.3, 0.15],
      [0.2, -0.5, 0.94, 0.06, 0.4, -0.1],
      [0.35, -0.46, 1.28, 0.34, 0.8, -0.6],
      [0.48, -0.16, 1.32, 0.88, 1.3, 0.3],
      [0.58, -0.17, 1.24, 0.66, 1.1, 0.8],
      [0.65, -0.14, 1.28, 0.74, 1.1, 0.7],
      [0.72, -0.18, 1.2, 0.64, 1.1, 0.8],
      [0.87, -0.3, 0.9, 0.34, 0.6, 0.4],
      [1, -0.3, 0.83, 0.08, 0.3, 0.15],
    ],
    elbow: [
      [0, -0.5, -0.6, -0.6],
      [0.3, -0.6, -0.8, -0.2],
      [0.5, -0.8, -0.7, 0],
      [1, -0.5, -0.6, -0.6],
    ],
  },
  // A frenzy: one hand from below, then the other over it.
  attack_scratch: {
    seconds: 1.1,
    contact: 0.42,
    feet: [
      { out: 0.13, ahead: 0.05, turn: 0.25 },
      { out: 0.13, ahead: -0.08, turn: 0.45 },
    ],
    steps: [
      { side: R, from: 0.2, to: 0.38, ahead: 0.22, out: 0.14, turn: 0.3 },
      { side: R, from: 0.76, to: 0.93, ahead: -0.08, out: 0.13, turn: 0.45 },
    ],
    heels: [
      [
        [0, 0],
        [0.42, 0.45],
        [0.66, 0.15],
        [0.85, 0],
        [1, 0],
      ],
      [
        [0, 0],
        [0.5, 0],
        [0.64, 0.4],
        [0.74, 0.3],
        [1, 0],
      ],
    ],
    mass: [
      [0, 0, 0],
      [0.18, 0.05, -0.04],
      [0.42, -0.04, 0.12],
      [0.62, 0.03, 0.16],
      [0.84, 0, 0.04],
      [1, 0, 0],
    ],
    drop: [
      [0, 0.03],
      [0.24, 0.1],
      [0.42, 0.05],
      [0.62, 0.1],
      [0.85, 0.05],
      [1, 0.03],
    ],
    turns: {
      hips: [
        [0, 0.05, 0, 0],
        [0.22, 0.12, -0.2, 0],
        [0.4, 0.1, 0.24, 0],
        [0.52, 0.12, 0.22, 0],
        [0.63, 0.18, -0.24, 0],
        [0.85, 0.08, -0.05, 0],
        [1, 0.05, 0, 0],
      ],
      waist: [
        [0, 0.22, 0, 0.04],
        [0.24, 0.42, -0.42, 0.2],
        [0.42, 0.22, 0.3, -0.06],
        [0.51, 0.18, 0.48, -0.1],
        [0.62, 0.42, -0.24, 0.06],
        [0.72, 0.56, -0.44, 0.14],
        [0.86, 0.36, -0.12, 0.08],
        [1, 0.22, 0, 0.04],
      ],
      neck: [
        [0, 0.05, 0, 0.08],
        [0.26, -0.34, 0.45, -0.1],
        [0.42, -0.18, -0.4, 0.16],
        [0.52, -0.1, -0.55, 0.05],
        [0.63, -0.2, 0.36, -0.2],
        [0.76, -0.26, 0.44, 0],
        [1, 0.05, 0, 0.08],
      ],
    },
    hands: [
      [0, -0.3, 0.83, 0.08, 0.3, 0.15],
      [0.16, -0.46, 0.86, -0.26, 0.2, -0.2],
      [0.29, -0.6, 1.02, -0.18, 0.1, -0.5],
      [0.42, -0.1, 1.38, 0.8, 0.7, 0.3],
      [0.5, 0.24, 1.56, 0.6, 0.9, 0.5],
      [0.64, 0.06, 1.12, 0.42, 0.8, 0.4],
      [0.82, -0.24, 0.84, 0.14, 0.4, 0.2],
      [1, -0.3, 0.83, 0.08, 0.3, 0.15],
    ],
    other: [
      [0, -0.3, 0.83, 0.08, 0.3, 0.15],
      [0.3, -0.36, 0.98, 0.16, 0.5, 0],
      [0.44, -0.58, 1.42, -0.06, 0.8, -0.4],
      [0.51, -0.52, 1.66, 0.06, 1, -0.6],
      [0.62, -0.02, 1.4, 0.86, 1.4, 0.2],
      [0.7, 0.28, 1.06, 0.74, 1.4, 0.5],
      [0.82, 0.1, 0.82, 0.4, 0.8, 0.3],
      [1, -0.3, 0.83, 0.08, 0.3, 0.15],
    ],
    elbow: [
      [0, -0.5, -0.6, -0.6],
      [0.29, -0.7, -0.2, -0.7],
      [0.45, -0.8, -0.5, -0.1],
      [0.7, -0.5, -0.8, 0],
      [1, -0.5, -0.6, -0.6],
    ],
  },
  // Rears up to its full height, then brings everything down at once.
  attack_slam: {
    seconds: 1.5,
    contact: 0.5,
    feet: [
      { out: 0.17, ahead: 0.02, turn: 0.35 },
      { out: 0.18, ahead: -0.08, turn: 0.5 },
    ],
    steps: [
      { side: L, from: 0.27, to: 0.47, ahead: 0.36, out: 0.19, turn: 0.25 },
      { side: L, from: 0.76, to: 0.93, ahead: 0.02, out: 0.17, turn: 0.35 },
    ],
    heels: [
      [
        [0, 0],
        [1, 0],
      ],
      [
        [0, 0],
        [0.28, 0.12],
        [0.42, 0.5],
        [0.5, 0.75],
        [0.68, 0.6],
        [0.88, 0],
        [1, 0],
      ],
    ],
    mass: [
      [0, 0, 0],
      [0.24, -0.06, -0.1],
      [0.4, -0.02, 0.02],
      [0.5, 0.03, 0.18],
      [0.62, 0.05, 0.22],
      [0.86, 0.01, 0.05],
      [1, 0, 0],
    ],
    drop: [
      [0, 0.04],
      [0.14, 0.09],
      [0.34, 0.01],
      [0.42, 0.02],
      [0.52, 0.17],
      [0.66, 0.19],
      [0.88, 0.07],
      [1, 0.04],
    ],
    turns: {
      hips: [
        [0, 0.08, 0, 0],
        [0.36, -0.08, 0, 0.03],
        [0.51, 0.3, 0.05, 0],
        [0.68, 0.34, 0.05, 0],
        [1, 0.08, 0, 0],
      ],
      waist: [
        [0, 0.3, 0, 0.04],
        [0.14, 0.42, 0, 0.06],
        [0.38, -0.34, -0.06, 0.06],
        [0.42, -0.36, -0.06, 0.06],
        [0.51, 0.58, 0.06, -0.04],
        [0.6, 0.8, 0.08, -0.06],
        [0.72, 0.72, 0.05, 0],
        [1, 0.3, 0, 0.04],
      ],
      neck: [
        [0, 0, 0, 0.08],
        [0.38, 0.12, 0, -0.08],
        [0.5, -0.34, 0, 0.06],
        [0.6, -0.42, 0, 0.12],
        [0.8, -0.3, 0, 0.16],
        [1, 0, 0, 0.08],
      ],
    },
    both: true,
    hands: [
      [0, -0.36, 0.84, 0.12, 0.4, 0.2],
      [0.14, -0.4, 0.8, 0.26, 0.4, 0.2],
      [0.28, -0.42, 1.5, 0.36, 0.7, -0.1],
      [0.4, -0.2, 1.98, -0.02, 0.9, -0.5],
      [0.44, -0.18, 2, -0.02, 0.9, -0.5],
      [0.5, -0.13, 1.42, 0.82, 1.2, 0.2],
      [0.56, -0.16, 0.86, 0.8, 1.2, 0.5],
      [0.7, -0.24, 0.62, 0.62, 1, 0.4],
      [0.88, -0.34, 0.8, 0.26, 0.6, 0.3],
      [1, -0.36, 0.84, 0.12, 0.4, 0.2],
    ],
    elbow: [
      [0, -0.7, -0.5, -0.4],
      [0.4, -0.9, 0, 0.3],
      [0.5, -0.9, -0.4, 0],
      [1, -0.7, -0.5, -0.4],
    ],
  },
};

const DOWN = new T.Vector3(0, -1, 0),
  Z = new T.Vector3(0, 0, 1);

/** Values of a keyed curve at a time. */
const at = (keys, u) =>
  keys[0].slice(1).map((_, c) =>
    through(
      keys.map((key) => [key[0], key[c + 1]]),
      u,
    ),
  );

/** A frame whose first axis runs along a limb and second is its hinge. */
function frame(along, hinge) {
  const third = along.clone().cross(hinge).normalize();
  return new T.Quaternion().setFromRotationMatrix(
    new T.Matrix4().makeBasis(along, third.clone().cross(along), third),
  );
}

/**
 * Bring a hand to a point of the model, the elbow out towards `pole`. The
 * elbow is a hinge: upper arm and forearm turn with the plane it bends in,
 * the palm then rolls down by `palm` and the wrist bends by `wrist`.
 */
function handTo(target, f, side, goal, pole, palm, wrist) {
  const s = side ? -1 : 1;
  const [clavicle, upper, fore, hand] = [
    "Clavicle",
    "UpperArm",
    "Forearm",
    "Hand",
  ].map((n) => target.byName.get(B(`${SIDES[side]} ${n}`)));
  // The shoulder blade goes along with a fifth of what the arm does.
  const lift = solve(target, f).p.get(upper.name);
  const follow = new T.Quaternion().slerp(
    new T.Quaternion().setFromUnitVectors(
      DOWN,
      goal.clone().sub(lift).normalize(),
    ),
    0.17,
  );
  f.world.get(clavicle.name).premultiply(follow);
  const from = solve(target, f).p.get(upper.name);
  const a = fore.restP.length(),
    b = hand.restP.length();
  const dir = goal.clone().sub(from);
  const d = clamp(dir.length(), Math.abs(a - b) + 0.03, (a + b) * 0.985);
  dir.normalize();
  const out = pole.clone().addScaledVector(dir, -pole.dot(dir)).normalize();
  const along = (a * a - b * b + d * d) / (2 * d);
  const elbow = dir
    .clone()
    .multiplyScalar(along)
    .addScaledVector(out, Math.sqrt(Math.max(0, a * a - along * along)));
  const u = elbow.clone().normalize(),
    v = dir.clone().multiplyScalar(d).sub(elbow).normalize();
  const hinge = u.clone().cross(v).normalize();
  // Where all of this points in the bind pose, elbows bending forward.
  const rest = (a, b) => b.restWorldP.clone().sub(a.restWorldP).normalize();
  const u0 = rest(upper, fore),
    v0 = rest(fore, hand);
  const set = (joint, now, before, extra = new T.Quaternion()) =>
    f.world.set(
      joint.name,
      extra
        .clone()
        .multiply(frame(now, hinge))
        .multiply(frame(before, before.clone().cross(Z).normalize()).invert())
        .multiply(joint.restWorldQ),
    );
  const roll = (share) =>
    new T.Quaternion().setFromAxisAngle(v, s * palm * share);
  set(upper, u, u0);
  set(fore, v, v0, roll(0.45));
  set(hand, v, v0, roll(1));
  // Across the palm, which looked down in the bind pose.
  const flex = v0
    .clone()
    .cross(DOWN)
    .applyQuaternion(
      f.world.get(hand.name).clone().multiply(hand.restWorldQ.clone().invert()),
    )
    .normalize();
  f.world
    .get(hand.name)
    .premultiply(new T.Quaternion().setFromAxisAngle(flex, wrist));
}

/** One foot through the whole blow: it stands, or it is on its way. */
function footAt(target, side, { feet, steps, heels }, u) {
  let now = feet[side];
  const heel = through(heels[side], u);
  for (const step of steps.filter((s) => s.side === side)) {
    if (u < step.from)
      // The heel comes up before the foot does.
      return footprint(target, side, {
        ...now,
        heel: Math.max(heel, 0.5 * ease(step.from - 0.09, step.from, u)),
      });
    if (u < step.to) {
      const w = (u - step.from) / (step.to - step.from),
        forward = step.ahead > now.ahead;
      const a = footprint(target, side, { ...now, heel: Math.max(heel, 0.5) }),
        b = footprint(target, side, { ...step, heel: forward ? -0.22 : 0.35 });
      const e = ease(0, 1, w);
      return {
        p: a.p
          .lerp(b.p, e)
          .setY(a.p.y + (b.p.y - a.p.y) * e + 0.055 * Math.sin(Math.PI * w)),
        q: a.q.slerp(b.q, ease(0.1, 0.9, w)),
        toe: a.toe.slerp(b.toe, ease(0.1, 0.9, w)),
      };
    }
    // Heel first going in, toes first coming back.
    const landed = 1 - ease(step.to, step.to + 0.05, u);
    const extra = (step.ahead > now.ahead ? -0.22 : 0.35) * landed;
    now = step;
    if (landed > 0)
      return footprint(target, side, { ...now, heel: extra || heel });
  }
  return footprint(target, side, { ...now, heel });
}

/** When each foot is down, in fractions of the clip. */
export const standsOf = ({ steps }) =>
  SIDES.map((_, side) => {
    const spans = [[0, 1]];
    for (const { from, to } of steps.filter((s) => s.side === side)) {
      spans.at(-1)[1] = from;
      spans.push([to, 1]);
    }
    return spans;
  });

export function buildBlow(target, name, sources) {
  const recipe = BLOWS[name];
  const [id, from, to] = REST;
  const file = path.join(sources, "cmu", `${id}.bvh`);
  const rest = take(target, file, CMU_MAP, standing(file, [from, to]), [
    from,
    to,
  ]).frames[0];
  const n = Math.round(recipe.seconds * FPS);
  // The weight starts over the middle of both feet, on the origin.
  const start = SIDES.map((_, side) => footAt(target, side, recipe, 0));
  const under = start
    .map((foot, side) => {
      const { heel, ball } = soleAt(target, foot, side);
      return heel.lerp(ball, 0.55);
    })
    .reduce((a, b) => a.lerp(b, 0.5))
    .setY(0);
  const t = {
    fps: FPS,
    stride: 0,
    frames: Array.from({ length: n + 1 }, (_, i) => ({
      world: new Map([...rest.world].map(([joint, q]) => [joint, q.clone()])),
      hips: rest.hips.clone(),
      feet: SIDES.map((_, side) => {
        const foot = footAt(target, side, recipe, i / n);
        foot.p.sub(under);
        return foot;
      }),
    })),
  };
  posture(t, (i) =>
    Object.fromEntries(
      Object.entries(recipe.turns).map(([group, keys]) => [
        group,
        at(keys, i / n),
      ]),
    ),
  );
  wander(t, dice(name), 0.035);
  for (let r = 0; r < 4; r++)
    t.frames.forEach((f, i) => {
      const [x, z] = at(recipe.mass, i / n);
      const c = centreOfMass(solve(target, f));
      f.hips.x += x - c.x;
      f.hips.z += z - c.z;
    });
  t.frames.forEach((f, i) => (f.hips.y -= at(recipe.drop, i / n)[0]));
  settle(target, t, { knee: 6, reach: 0.06 });
  if (recipe.loose) dangle(target, t, L, recipe.loose);
  const mirror = new T.Vector3(-1, 1, 1);
  t.frames.forEach((f, i) => {
    const u = i / n;
    const place = (side, keys) => {
      const [x, y, z, palm, wrist] = at(keys, u);
      const goal = new T.Vector3(x, y, z),
        pole = new T.Vector3(...at(recipe.elbow, u));
      if (side === L) [goal, pole].forEach((v) => v.multiply(mirror));
      handTo(target, f, side, goal, pole, palm, wrist);
    };
    place(R, recipe.hands);
    if (recipe.both || recipe.other) place(L, recipe.other || recipe.hands);
  });
  return t;
}
