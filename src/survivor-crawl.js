import {
  J,
  blend,
  newPose,
  sample,
  shiftRoot,
  spin,
  swing,
  twist,
} from "./horde/pose.js";

// A teammate on the ground. The motion was captured for the dead: one who gets
// up from the earth rests a moment on the elbows, one knee drawn up. That
// moment and its mirror image, one after the other, make the wounded crawl.

/** Seconds into that clip at which the body rests on its elbows. */
const ELBOWS = 1.75;
/** How much faster than the dead the living get up. */
const HASTE = 1.4;
/** Seconds of the collapse, before the elbows are found. */
export const COLLAPSE = 0.62;
/** Metres that one pull of the elbows brings. */
const PULL = 0.86;
/**
 * The eyes of a player on the ground are where the player is, the body lies
 * behind: how far back each clip goes, in metres.
 */
const BEHIND = { Drop: 0.5, Prone: 1.22 };

const { PI, abs, cos, exp, floor, round, sin } = Math;
const other = newPose();

/** Seconds it takes to get up. */
export const riseTime = ({ clips }) => (clips.Prone.duration - ELBOWS) / HASTE;

const ACTS = {
  Prone: crawl,
  Drop(m, time) {
    sample(m.pose, m.clips.Drop.clip, time, false, m.ratio);
    shiftRoot(m.rig, m.pose, 0, -BEHIND.Drop * ease(time / COLLAPSE));
  },
  Rise(m, time) {
    const { clip } = m.clips.Prone;
    sample(m.pose, clip, ELBOWS + time * HASTE, false, m.ratio);
    const left = 1 - ease(time / riseTime(m));
    shiftRoot(m.rig, m.pose, 0, -BEHIND.Prone * left);
  },
  /** The face in the dirt. */
  Out(m) {
    sample(m.pose, m.clips.Prone.clip, 0, false, m.ratio);
    shiftRoot(m.rig, m.pose, 0, -BEHIND.Prone);
  },
  /** On their back, at the bottom of a grave. */
  Held({ pose, clips: { Fall } }) {
    sample(pose, Fall.clip, Fall.duration, false, 1);
  },
};
const ease = (k) => {
  const t = Math.min(1, k);
  return t * t * (3 - 2 * t);
};

/** The captured moment that an act on the ground shows; false for others. */
export function lie(m, dt) {
  const act = ACTS[m.act.name];
  act?.(m, m.act.time, dt);
  return !!act;
}

/** Half a turn is one pull; the knee of the other side comes up with it. */
function crawl(m, time, dt) {
  const { pose, clips, ratio, body } = m,
    speed = Math.hypot(body.vx, body.vz),
    moving = speed > 0.14,
    ahead = body.vx * sin(body.yaw) + body.vz * cos(body.yaw);
  const before = m.pull;
  if (moving) m.pull += ((ahead < -0.1 ? -speed : speed) * dt) / (2 * PULL);
  // Wherever it stops, a leg comes to rest.
  else m.pull += (round(m.pull * 2) / 2 - m.pull) * (1 - exp(-3.5 * dt));
  m.landed = moving && floor(m.pull * 2) !== floor(before * 2);
  m.haul += ((moving ? 1 : 0) - m.haul) * (1 - exp(-7 * dt));
  sample(pose, clips.Prone.clip, ELBOWS, false, ratio);
  sample(other, clips.Over.clip, ELBOWS, false, ratio);
  blend(pose, other, 0.5 - 0.5 * cos(2 * PI * m.pull));
  shiftRoot(m.rig, pose, 0, -BEHIND.Prone);
}

/**
 * Where the free hand is, from its shoulder: it goes to find the ground ahead
 * while the knee of its side comes up, then the body is pulled past it.
 */
export function gropeAhead({ pull, rig }, shoulder, out) {
  const back = pull >= 0.5,
    k = back ? 2 * pull - 1 : 2 * pull,
    along = back ? k : 1 - k * k * (3 - 2 * k);
  out.x = 0.15 - 0.05 * along;
  out.z = 0.5 - 0.62 * along;
  out.y = 0.05 + (back ? 0 : 0.11 * sin(PI * k)) - rig.p[shoulder * 3 + 1];
  return out;
}

/** Seconds a body fights whatever holds it, and how hard at a time. */
const FIGHT = 3.1;
const fight = (t) => Math.min(1, t * 4) * Math.max(0, 1 - t / FIGHT) ** 0.4;
/** Where a hand is, from its shoulder, that beats back what bends over it. */
export function fendOff({ act }, side, out) {
  const t = act.time,
    sign = side === "L" ? 1 : -1,
    beat = t * 11 + sign;
  out.x = sign * 0.06 + 0.13 * sin(beat);
  out.y = 0.36 + 0.1 * sin(beat * 1.31 + 2);
  out.z = 0.24 + 0.14 * sin(beat * 0.83 + 4);
  return fight(t);
}
/** The legs of the same body: they kick by turns, then hardly any more. */
export function kick({ act, rig }, joint, side) {
  const strength = fight(act.time),
    beat = act.time * 8.6 + (side === "L" ? 0 : 2.6),
    up = strength * Math.max(0, sin(beat));
  if (joint === "thigh")
    twist(rig.q, J[joint + side] * 4, -0.75 * up, 0.12 * sin(beat), 0);
  else if (joint === "calf")
    twist(rig.q, J[joint + side] * 4, up * (0.55 + 0.55 * cos(beat)), 0, 0);
}

const end = new Float32Array(3);
/**
 * Swings a bone up, and back, until its far end is at least that high. The
 * dead of these clips have no shins, and nobody's boots go under the ground.
 */
function raise({ q, p, offset }, joint, child, least) {
  const o = child * 3,
    from = p[joint * 3 + 1];
  spin(end, 0, q, joint * 4, offset[o], offset[o + 1], offset[o + 2]);
  if (from + end[1] >= least) return;
  const [x, y, z] = end,
    length = Math.hypot(x, y, z),
    up = Math.max(-1, Math.min(1, (least - from) / length)),
    back = z - 0.4 * length,
    flat = Math.sqrt(1 - up * up) / Math.hypot(x, back);
  const [a, b, c] = [x / length, y / length, z / length];
  swing(q, joint * 4, a, b, c, x * flat, up, back * flat);
}
/** Heights that the far end of each bone keeps, lying on the ground. */
const LEAST = {
  thigh: ["calf", 0.06],
  calf: ["foot", 0.08],
  foot: ["toe", 0.03],
};
export function keepAbove({ rig }, joint, side) {
  const [child, least] = LEAST[joint];
  raise(rig, J[joint + side], J[child + side], least);
}

/** Between the clip and the joints: how the hips roll from pull to pull. */
export function settle({ rig, prone, haul, pull, act }) {
  const { p, q } = rig,
    wave = sin(2 * PI * pull) * haul;
  twist(q, 0, 0, 0.1 * wave * prone, 0.13 * wave * prone);
  if (act?.name === "Prone")
    p[1] += 0.012 * sin(act.time * 2.7) + 0.02 * haul * abs(wave);
}
