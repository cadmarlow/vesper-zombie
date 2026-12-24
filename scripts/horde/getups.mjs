// The dead that get up. Every clip starts from a corpse whose whole skin
// rests on the floor, twitches, lifts its head, and only then lets the
// captured performance raise the rest of the body.
import path from "node:path";
import * as T from "three";
import { CMU_MAP } from "./sources.mjs";
import {
  B,
  SIDES,
  clamp,
  ease,
  standing,
  take,
  through,
  yawTurn,
} from "./takes.mjs";
import {
  TRUNK,
  clearFloor,
  copyPose,
  layDown,
  limb,
  pinLimbs,
  place,
  poseFrame,
  toPose,
  turn,
} from "./floor.mjs";

const X = new T.Vector3(1, 0, 0),
  Z = new T.Vector3(0, 0, 1);
const about = (axis, angle) => new T.Quaternion().setFromAxisAngle(axis, angle);

/** Where each performer stands upright and still: [capture, from, to]. */
const SUBJECT_139 = ["139_02", 0.1, 0.8],
  SUBJECT_140 = ["140_06", 0.2, 1.1];

// play: [phase of the clip, second of the capture]; it may run backwards,
// when the arms give way before the second attempt. first: the side that
// moves first. dead: the second whose pose becomes the corpse. feet: how far
// each ankle points and falls outwards. rest: where the performer stands
// still, for calibration.
export const GETUPS = {
  // Flat on its back, sits up in one go, hangs there, then finds its feet.
  getup_back: {
    emergeFrom: 0.46,
    from: ["140_08", 0.4, 6.6],
    rest: SUBJECT_140,
    dead: 0.6,
    play: [
      [0.13, 1.42],
      [0.31, 2.45],
      [0.41, 2.62],
      [0.74, 4.7],
      [0.92, 5.75],
      [1, 6.1],
    ],
    first: "R",
    face: 0.95,
    feet: { L: [0.35, 0.8], R: [0.25, 0.55] },
  },
  // Face down with one knee drawn up; the arms fail once.
  getup_prone: {
    emergeFrom: 0.48,
    from: ["140_01", 0.4, 5.6],
    rest: SUBJECT_140,
    dead: 0.6,
    play: [
      [0.13, 1.15],
      [0.33, 2.45],
      [0.43, 2.1],
      [0.74, 3.75],
      [0.92, 4.75],
      [1, 5.1],
    ],
    first: "L",
    face: 0.25,
    feet: { L: [0.6, 0.2], R: [0.7, -1.1] },
  },
  // On its side, one arm thrown over the other.
  getup_side: {
    emergeFrom: 0.44,
    from: ["140_03", 0.4, 7],
    rest: SUBJECT_140,
    dead: 0.6,
    play: [
      [0.13, 1.2],
      [0.32, 3],
      [0.42, 3.3],
      [0.75, 5.3],
      [0.92, 6.15],
      [1, 6.5],
    ],
    first: "R",
    keep: ["L arm"],
    face: 0.2,
    feet: { L: [0.35, 0], R: [0.3, 0.3] },
  },
  // Curled up; rolls over its own arm onto hands and knees.
  getup_curl: {
    emergeFrom: 0.46,
    from: ["139_18", 0.2, 5.6],
    rest: SUBJECT_139,
    dead: 0.4,
    play: [
      [0.13, 1],
      [0.36, 2.6],
      [0.45, 2.75],
      [0.74, 4.15],
      [0.92, 4.85],
      [1, 5.2],
    ],
    first: "L",
    keep: ["R arm"],
    face: 0.15,
    feet: { L: [0.3, 0.2], R: [0.35, 0] },
  },
  // Full length on its face, hands by its head; drops once before it is up.
  getup_face: {
    emergeFrom: 0.5,
    from: ["139_17", 0.2, 5.8],
    rest: SUBJECT_139,
    dead: 0.4,
    play: [
      [0.13, 1.3],
      [0.35, 2.75],
      [0.44, 2.4],
      [0.75, 4.2],
      [0.92, 5],
      [1, 5.4],
    ],
    first: "L",
    face: 0.35,
    feet: { L: [0.7, -0.9], R: [0.6, 0.9] },
  },
  // Collapsed where it knelt, arms along the body.
  getup_fold: {
    emergeFrom: 0.46,
    from: ["140_02", 0.4, 6],
    rest: SUBJECT_140,
    dead: 0.6,
    play: [
      [0.13, 1.1],
      [0.34, 2.8],
      [0.42, 2.6],
      [0.74, 4.3],
      [0.92, 5.05],
      [1, 5.4],
    ],
    first: "R",
    face: 0.5,
    feet: { L: [0.7, 0.8], R: [0.7, -0.4] },
  },
};

const mix = (a, b, weight) => {
  const out = {
    q: new Map(),
    root: a.root.clone().lerp(b.root, weight("root")),
  };
  for (const [name, q] of a.q)
    out.q.set(name, q.clone().slerp(b.q.get(name), weight(name)));
  return out;
};

/** 0..1..0 jolts, each [phase, length], quick to rise and slower to fade. */
const jolt = (u, list) =>
  list.reduce((sum, [at, length]) => {
    const t = (u - at) / length;
    return t < 0 || t > 1
      ? sum
      : sum + (t < 0.25 ? ease(0, 0.25, t) : 1 - ease(0.25, 1, t));
  }, 0);

export function buildGetup(target, probes, recipe, sources) {
  const file = (id) => path.join(sources, "cmu", `${id}.bvh`);
  const [id, from, to] = recipe.from,
    [rest, r0, r1] = recipe.rest;
  const t = take(target, file(id), CMU_MAP, standing(file(rest), [r0, r1]), [
    from,
    to,
  ]);
  const poses = t.frames.map((f) => toPose(target, f));
  const at = (second) => {
    const i = clamp((second - from) * t.fps, 0, poses.length - 1.001);
    const a = poses[Math.floor(i)],
      b = poses[Math.floor(i) + 1];
    return mix(a, b, () => i - Math.floor(i));
  };
  // Ends facing +Z with the feet at the origin.
  const last = at(recipe.play.at(-1)[1]);
  const pelvis = target.joints[0];
  const ahead = Z.clone().applyQuaternion(
    last.q
      .get(pelvis.name)
      .clone()
      .multiply(pelvis.restWorldQ.clone().invert()),
  );
  const straight = yawTurn(-Math.atan2(ahead.x, ahead.z));
  const feet = place(target, last);
  const origin = feet
    .get(B("L Foot"))
    .clone()
    .add(feet.get(B("R Foot")))
    .divideScalar(2)
    .setY(0);
  for (const pose of poses) {
    pose.root.sub(origin).applyQuaternion(straight);
    for (const q of pose.q.values()) q.premultiply(straight);
  }

  const corpse = laidOut(target, probes, at(recipe.dead), recipe);
  const { fps = 30, seconds = 4 } = recipe;
  const n = Math.round(seconds * fps);
  const second = recipe.first === "L" ? "R" : "L";
  const windows = new Map();
  const during = (names, a, b) =>
    names.forEach((name) => windows.set(name, [a, b]));
  during([...TRUNK, "root"], 0.13, 0.23);
  during([B("Neck"), B("Head"), B("MJaw")], 0.07, 0.15);
  during(
    limb(recipe.first, ["Clavicle", "UpperArm", "Forearm", "Hand"]),
    0.1,
    0.19,
  );
  during(limb(second, ["Clavicle", "UpperArm", "Forearm", "Hand"]), 0.14, 0.24);
  for (const s of SIDES)
    during(limb(s, ["Thigh", "Calf", "Foot", "Toe0"]), 0.15, 0.3);
  const out = [];
  for (let i = 0; i <= n; i++) {
    const u = i / n;
    const pose = mix(corpse, at(through(recipe.play, u)), (name) =>
      ease(...windows.get(name), u),
    );
    // The dead hand closes twice, the shoulder jerks, the head snaps round.
    const hand = jolt(u, [
        [0.015, 0.035],
        [0.055, 0.03],
      ]),
      shoulder = jolt(u, [[0.045, 0.05]]),
      head = jolt(u, [
        [0.075, 0.05],
        [0.135, 0.06],
      ]);
    const [, upper, , palm] = limb(recipe.first, [
      "Clavicle",
      "UpperArm",
      "Forearm",
      "Hand",
    ]);
    if (hand)
      turn(
        target,
        pose,
        palm,
        about(palmAxis(target, pose, palm), 0.55 * hand),
      );
    if (shoulder) turn(target, pose, upper, about(Z, 0.12 * shoulder));
    if (head) turn(target, pose, B("Head"), about(X, -0.16 * head));
    if (i) clearFloor(target, pose, probes);
    out.push(pose);
  }
  pinLimbs(target, out, fps, probes);
  out.slice(1).forEach((pose) => clearFloor(target, pose, probes));
  return {
    fps,
    frames: out.map((pose) => poseFrame(target, pose)),
    rootName: pelvis.name,
    poses: out,
  };
}

/** Axis that curls the fingers up from the floor. */
function palmAxis(target, pose, palm) {
  const p = place(target, pose);
  const fore = target.byName.get(palm).parent.name;
  return p
    .get(palm)
    .clone()
    .sub(p.get(fore))
    .setY(0)
    .cross(new T.Vector3(0, 1, 0))
    .normalize();
}

/** The corpse: the performer's pose, every muscle gone. */
function laidOut(target, probes, pose, { keep, face = 0, feet = {} }) {
  const dead = copyPose(pose);
  const p = place(target, dead);
  // The head rolls over to one side about the line of the neck…
  const neck = p.get(B("Head")).clone().sub(p.get(TRUNK[3])).normalize();
  turn(target, dead, B("Neck"), about(neck, face * 0.35));
  turn(target, dead, B("Head"), about(neck, face * 0.65));
  // …and the ankles let go: toes down, then round the shin.
  for (const s of SIDES) {
    const [calf, foot, toe] = limb(s, ["Calf", "Foot", "Toe0"]);
    const [point, roll] = feet[s] || [0, 0];
    const shin = p.get(foot).clone().sub(p.get(calf)).normalize();
    const forward = p.get(toe).clone().sub(p.get(foot)).normalize();
    turn(
      target,
      dead,
      foot,
      about(forward.clone().cross(shin).normalize(), point),
    );
    turn(target, dead, foot, about(shin, roll * (s === "L" ? -1 : 1)));
  }
  return layDown(target, dead, probes, { keep });
}
