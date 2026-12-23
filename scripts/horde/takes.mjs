// Locomotion takes for the horde: captures retargeted against the performer's
// own standing pose, with explicit foot goals. Working on foot goals (where
// the ankle is, how the foot is pitched) instead of joint angles is what keeps
// a planted foot planted through every later edit; the legs are solved last.
import fs from "node:fs";
import * as T from "three";
import { BVHLoader } from "three/addons/loaders/BVHLoader.js";

export const UP = new T.Vector3(0, 1, 0);
export const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
export const ease = (a, b, x) => {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};
/**
 * A smooth curve through [x, value] keys: flat at both ends and wherever it
 * turns back.
 */
export function through(keys, u) {
  if (u <= keys[0][0]) return keys[0][1];
  if (u >= keys.at(-1)[0]) return keys.at(-1)[1];
  const i = keys.findIndex(([at]) => at > u) - 1;
  const slope = (k) =>
    k <= 0 || k >= keys.length - 1
      ? 0
      : (keys[k + 1][1] - keys[k - 1][1]) / (keys[k + 1][0] - keys[k - 1][0]);
  const [u0, v0] = keys[i],
    [u1, v1] = keys[i + 1];
  const h = u1 - u0,
    t = (u - u0) / h,
    t2 = t * t,
    t3 = t2 * t;
  // A reversal stops dead at its turning points.
  const turnsAt = (k) =>
    k > 0 &&
    k < keys.length - 1 &&
    (keys[k][1] - keys[k - 1][1]) * (keys[k + 1][1] - keys[k][1]) <= 0;
  const m0 = turnsAt(i) ? 0 : slope(i),
    m1 = turnsAt(i + 1) ? 0 : slope(i + 1);
  return (
    (2 * t3 - 3 * t2 + 1) * v0 +
    (t3 - 2 * t2 + t) * h * m0 +
    (3 * t2 - 2 * t3) * v1 +
    (t3 - t2) * h * m1
  );
}
export const yawTurn = (a) => new T.Quaternion().setFromAxisAngle(UP, a);
export const SIDES = ["L", "R"];
export const B = (name) => `Bip01 ${name}`;

/** Body mass shares and where each segment's centre sits (Winter, 1990). */
const SEGMENTS = [
  ["Pelvis", "Spine1", 0.5, 0.281],
  ["Spine1", "Neck", 0.5, 0.216],
  ["Neck", "Head", 1.6, 0.081],
  ...SIDES.flatMap((s) => [
    [`${s} UpperArm`, `${s} Forearm`, 0.436, 0.028],
    [`${s} Forearm`, `${s} Hand`, 0.6, 0.022],
    [`${s} Thigh`, `${s} Calf`, 0.433, 0.1],
    [`${s} Calf`, `${s} Foot`, 0.433, 0.0465],
    [`${s} Foot`, `${s} Toe0`, 0.5, 0.0145],
  ]),
].map(([a, b, share, mass]) => [B(a), B(b), share, mass]);

// ---------------------------------------------------------------------------
// Capture

/** Raw BVH: joints and one local rotation per joint per captured frame. */
function parse(file) {
  const { skeleton, clip } = new BVHLoader().parse(
    fs.readFileSync(file, "utf8"),
  );
  const joints = [];
  (function visit(bone, parent) {
    const joint = {
      name: bone.name === "ENDSITE" ? `${parent.name}_end` : bone.name,
      offset: bone.position.clone(),
      parent,
    };
    joints.push(joint);
    for (const child of bone.children) if (child.isBone) visit(child, joint);
  })(skeleton.bones[0], null);
  for (const track of clip.tracks) {
    const dot = track.name.lastIndexOf(".");
    const joint = joints.find((j) => j.name === track.name.slice(0, dot));
    if (joint) joint[track.name.slice(dot + 1)] = track.values;
    joints.rate = (track.times.length - 1) / track.times.at(-1);
    joints.count = track.times.length;
  }
  return joints;
}

const cache = new Map();
function capture(file) {
  if (!cache.has(file)) cache.set(file, parse(file));
  return cache.get(file);
}

/** World rotations and positions of every joint at a time (seconds). */
function pose(joints, time) {
  // Frame 0 is the T-pose the conversion added.
  const at = clamp(1 + time * joints.rate, 1, joints.count - 1);
  const f = Math.floor(at),
    w = at - f,
    n = Math.min(joints.count - 1, f + 1);
  const out = new Map();
  for (const j of joints) {
    const q = new T.Quaternion();
    if (j.quaternion)
      q.fromArray(j.quaternion, f * 4)
        .normalize()
        .slerp(
          new T.Quaternion().fromArray(j.quaternion, n * 4).normalize(),
          w,
        );
    const p = j.offset.clone();
    if (!j.parent && j.position)
      p.fromArray(j.position, f * 3).lerp(
        new T.Vector3().fromArray(j.position, n * 3),
        w,
      );
    const parent = j.parent && out.get(j.parent.name);
    out.set(
      j.name,
      parent
        ? {
            q: parent.q.clone().multiply(q),
            p: p.applyQuaternion(parent.q).add(parent.p),
          }
        : { q, p },
    );
  }
  return out;
}

const mean = (list) =>
  list.reduce((s, v) => s.add(v), new T.Vector3()).divideScalar(list.length);
function meanTurn(list) {
  const sum = new T.Quaternion(0, 0, 0, 0);
  for (const q of list) {
    const k = sum.dot(q) < 0 ? -1 : 1;
    sum.set(sum.x + q.x * k, sum.y + q.y * k, sum.z + q.z * k, sum.w + q.w * k);
  }
  return sum.normalize();
}

/**
 * The performer standing still, averaged over [from, to] seconds: everything
 * is measured against it, so marker placement and skeleton fitting errors
 * (bent resting knees, hips ahead of the spine, raised toes) cancel out.
 */
export function standing(file, [from, to]) {
  const joints = capture(file);
  const poses = [];
  for (let t = from; t <= to; t += 1 / 30) poses.push(pose(joints, t));
  const q = new Map(),
    p = new Map();
  for (const j of joints) {
    q.set(j.name, meanTurn(poses.map((g) => g.get(j.name).q)));
    p.set(j.name, mean(poses.map((g) => g.get(j.name).p)));
  }
  const across = p.get("LeftUpLeg").clone().sub(p.get("RightUpLeg"));
  const yaw = Math.atan2(-across.z, across.x);
  const hips = p
    .get("LeftUpLeg")
    .clone()
    .add(p.get("RightUpLeg"))
    .divideScalar(2);
  const ankles = p
    .get("LeftFoot")
    .clone()
    .add(p.get("RightFoot"))
    .divideScalar(2);
  return { q, p, yaw, hips, leg: hips.y - ankles.y, floor: ankles.y };
}

/**
 * Retarget [from, to] seconds of a capture onto the horde skeleton. Returns a
 * take: per frame joint world rotations, pelvis position and foot goals.
 */
export function take(target, file, map, stand, [from, to], fps = 60) {
  const joints = capture(file);
  const back = yawTurn(-stand.yaw);
  const rest = new Map(target.joints.map((j) => [j.name, j]));
  // Limb segments whose rest direction matters (arms): turned onto the
  // performer's standing directions. Everything else maps standing to bind.
  const reference = new Map();
  for (const j of target.joints) {
    const m = map[j.name];
    let q = j.restWorldQ.clone();
    if (/Arm|Forearm/i.test(j.name) && m?.aim) {
      const now = rest
        .get(m.aim)
        .restWorldP.clone()
        .sub(j.restWorldP)
        .normalize();
      const wanted = stand.p
        .get(m.to)
        .clone()
        .sub(stand.p.get(m.from))
        .applyQuaternion(back)
        .normalize();
      q = new T.Quaternion().setFromUnitVectors(now, wanted).multiply(q);
    } else if (/Hand/.test(j.name))
      // Hands follow the forearm they hang from.
      q = reference
        .get(j.parent.name)
        .clone()
        .multiply(j.parent.restWorldQ.clone().invert())
        .multiply(q);
    reference.set(j.name, q);
  }
  const hipHeight =
    (rest.get(B("L Thigh")).restWorldP.y +
      rest.get(B("R Thigh")).restWorldP.y) /
    2;
  const ankleRest = SIDES.map((s) => rest.get(B(`${s} Foot`)).restWorldP);
  const scale = (hipHeight - ankleRest[0].y) / stand.leg;
  const n = Math.max(2, Math.round((to - from) * fps) + 1);
  const frames = [];
  for (let i = 0; i < n; i++) {
    const g = pose(joints, from + i / fps);
    const turn = (name) =>
      back
        .clone()
        .multiply(g.get(name).q)
        .multiply(stand.q.get(name).clone().invert())
        .multiply(yawTurn(stand.yaw));
    const world = new Map();
    for (const j of target.joints) {
      const m = map[j.name];
      world.set(
        j.name,
        m?.source
          ? turn(m.source).multiply(reference.get(j.name))
          : world.get(j.parent.name).clone().multiply(j.restQ),
      );
    }
    const place = (p) => p.clone().applyQuaternion(back).multiplyScalar(scale);
    const hips = place(
      g.get("LeftUpLeg").p.clone().add(g.get("RightUpLeg").p).divideScalar(2),
    );
    const standHips = place(stand.hips);
    // Heights are measured from the standing pose, not from the capture floor.
    hips.y = hipHeight + (hips.y - standHips.y);
    const feet = SIDES.map((s, k) => {
      const name = s === "L" ? "LeftFoot" : "RightFoot";
      const p = place(g.get(name).p);
      p.y = ankleRest[k].y + (p.y - place(stand.p.get(name)).y);
      return { p, q: world.get(B(`${s} Foot`)).clone() };
    });
    frames.push({ world, hips, feet, bias: null });
  }
  const out = { fps, frames };
  // The standing offset between hips and ankles belongs to the skeleton fit:
  // remove it along the path heading, which a planted foot shares with the
  // whole take (a pelvis-relative correction would make it slide).
  const lean = SIDES.map((s, k) =>
    place0(stand, back, scale, s).sub(ankleRest[k]).setY(0),
  );
  for (const f of frames)
    f.feet.forEach((foot, k) => foot.p.sub(new T.Vector3(0, 0, lean[k].z)));
  return out;
}
/** Standing ankle relative to the standing hips, in target metres. */
function place0(stand, back, scale, side) {
  const name = side === "L" ? "LeftFoot" : "RightFoot";
  return stand.p
    .get(name)
    .clone()
    .sub(stand.hips)
    .applyQuaternion(back)
    .multiplyScalar(scale);
}

// ---------------------------------------------------------------------------
// Heading

/** Turn a whole take about the vertical axis. */
function turnFrame(f, angle, pivot) {
  const q = yawTurn(angle);
  const spin = (p) => p.sub(pivot).applyQuaternion(q).add(pivot);
  spin(f.hips);
  for (const foot of f.feet) {
    spin(foot.p);
    foot.q.premultiply(q);
  }
  for (const w of f.world.values()) w.premultiply(q);
}

/**
 * Walk straight along +Z from the origin: the slow drift of the path heading
 * is unwound step by step, whatever the captured room forced on the actor.
 */
export function straighten(t, { window = 1.2 } = {}) {
  const { frames, fps } = t;
  const n = frames.length,
    r = Math.round(window * fps);
  const heading = [];
  for (let i = 0; i < n; i++) {
    const a = frames[Math.max(0, i - r)].hips,
      b = frames[Math.min(n - 1, i + r)].hips;
    heading.push(Math.atan2(b.x - a.x, b.z - a.z));
  }
  for (let i = 1; i < n; i++)
    heading[i] =
      heading[i - 1] +
      Math.atan2(
        Math.sin(heading[i] - heading[i - 1]),
        Math.cos(heading[i] - heading[i - 1]),
      );
  const path = [new T.Vector3()];
  for (let i = 1; i < n; i++) {
    const step = frames[i].hips
      .clone()
      .sub(frames[i - 1].hips)
      .setY(0);
    path.push(step.applyQuaternion(yawTurn(-heading[i])).add(path[i - 1]));
  }
  frames.forEach((f, i) => {
    turnFrame(f, -heading[i], f.hips.clone());
    const move = path[i].clone().sub(f.hips).setY(0);
    f.hips.add(move);
    for (const foot of f.feet) foot.p.add(move);
  });
  t.turned = heading[n - 1] - heading[0];
  return t;
}

// ---------------------------------------------------------------------------
// Skeleton: from foot goals back to joint rotations

export const thighOf = SIDES.map((s) => B(`${s} Thigh`)),
  calfOf = SIDES.map((s) => B(`${s} Calf`)),
  footOf = SIDES.map((s) => B(`${s} Foot`)),
  toeOf = SIDES.map((s) => B(`${s} Toe0`));
const LEG_JOINTS = new Set([...thighOf, ...calfOf, ...footOf, ...toeOf]);

/** Pelvis position that puts the middle of both hip joints at `hips`. */
function pelvisAt(target, world, hips) {
  const spine = target.byName.get(B("Spine")),
    pelvis = target.joints[0].name;
  const middle = target.byName
    .get(thighOf[0])
    .restP.clone()
    .add(target.byName.get(thighOf[1]).restP)
    .divideScalar(2)
    .applyQuaternion(world.get(spine.name))
    .add(spine.restP.clone().applyQuaternion(world.get(pelvis)));
  return hips.clone().sub(middle);
}

/**
 * World rotations and positions of a take frame, legs bent to reach the foot
 * goals. `knee` keeps a minimum flexion (degrees) so no leg ever locks back.
 */
export function solve(target, f, { knee = 3 } = {}) {
  const q = new Map(f.world),
    p = new Map();
  const place = (j) => {
    if (!j.parent) return p.set(j.name, pelvisAt(target, f.world, f.hips));
    p.set(
      j.name,
      j.restP
        .clone()
        .applyQuaternion(q.get(j.parent.name))
        .add(p.get(j.parent.name)),
    );
  };
  let short = 0;
  for (const j of target.joints) if (!LEG_JOINTS.has(j.name)) place(j);
  SIDES.forEach((s, k) => {
    const thigh = target.byName.get(thighOf[k]),
      calf = target.byName.get(calfOf[k]),
      foot = target.byName.get(footOf[k]),
      toe = target.byName.get(toeOf[k]);
    place(thigh);
    const hip = p.get(thigh.name),
      goal = f.feet[k].p;
    const a = calf.restP.length(),
      b = foot.restP.length();
    // Fully stretched up to the minimum knee flexion.
    const reach = Math.sqrt(
      a * a + b * b + 2 * a * b * Math.cos((knee * Math.PI) / 180),
    );
    const dir = goal.clone().sub(hip);
    const wanted = dir.length();
    const d = clamp(wanted, Math.abs(a - b) + 0.02, reach);
    short = Math.max(short, wanted - d);
    dir.normalize();
    // A knee is a hinge: it bends across the axis that the captured thigh
    // gives it, drawn a little towards where the foot points.
    const hinge = new T.Vector3();
    for (const [joint, turn, share] of [
      [thigh, q.get(thigh.name), 0.65],
      [foot, f.feet[k].q, 0.35],
    ])
      hinge.addScaledVector(
        new T.Vector3(1, 0, 0).applyQuaternion(
          turn.clone().multiply(joint.restWorldQ.clone().invert()),
        ),
        share,
      );
    const pole = dir.clone().cross(hinge).normalize();
    const along = (a * a - b * b + d * d) / (2 * d);
    const out = Math.sqrt(Math.max(0, a * a - along * along));
    const kneeAt = hip
      .clone()
      .addScaledVector(dir, along)
      .addScaledVector(pole, out);
    const ankle = hip.clone().addScaledVector(dir, d);
    const aim = (joint, child, from, to) => {
      const now = child.restP
        .clone()
        .applyQuaternion(q.get(joint.name))
        .normalize();
      const want = to.clone().sub(from).normalize();
      q.set(
        joint.name,
        new T.Quaternion()
          .setFromUnitVectors(now, want)
          .multiply(q.get(joint.name)),
      );
    };
    aim(thigh, calf, hip, kneeAt);
    // The shin follows the thigh's twist, then points at the ankle.
    q.set(calf.name, q.get(thigh.name).clone().multiply(calf.restQ));
    aim(calf, foot, kneeAt, ankle);
    q.set(foot.name, f.feet[k].q.clone());
    p.set(calf.name, kneeAt);
    p.set(foot.name, ankle);
    p.set(
      toe.name,
      toe.restP.clone().applyQuaternion(q.get(foot.name)).add(ankle),
    );
    if (f.feet[k].toe) q.set(toe.name, f.feet[k].toe.clone());
  });
  return { q, p, short };
}

/**
 * Some captures lose a foot in the air and turn it right over. An ankle gives
 * about sixty degrees from its rest; past that the foot hangs from the shin.
 */
export function soundAnkles(target, t, most = 1) {
  for (const f of t.frames)
    SIDES.forEach((_, k) => {
      const shin = target.byName.get(calfOf[k]),
        joint = target.byName.get(footOf[k]),
        foot = f.feet[k];
      // The knee follows the foot a little: a second round settles both.
      for (let r = 0; r < 2; r++) {
        const loose = solve(target, f)
          .q.get(shin.name)
          .clone()
          .multiply(shin.restWorldQ.clone().invert())
          .multiply(joint.restWorldQ);
        const angle = loose.angleTo(foot.q);
        if (angle <= most) break;
        const share = (most / angle) * (1 - ease(1.5, 2.4, angle));
        foot.q = loose.slerp(foot.q, share);
      }
    });
  return t;
}

/** Local rotations of a solved frame (the clip format of retarget.mjs). */
export function toFrame(target, solved) {
  const rotations = new Map();
  for (const j of target.joints)
    rotations.set(
      j.name,
      j.parent
        ? solved.q
            .get(j.parent.name)
            .clone()
            .invert()
            .multiply(solved.q.get(j.name))
            .normalize()
        : solved.q.get(j.name).clone(),
    );
  return { rotations, root: solved.p.get(target.joints[0].name).clone() };
}

/** Centre of mass of a solved frame. */
export function centreOfMass(solved) {
  const c = new T.Vector3();
  let total = 0;
  for (const [a, b, share, mass] of SEGMENTS) {
    c.addScaledVector(
      solved.p.get(a).clone().lerp(solved.p.get(b), share),
      mass,
    );
    total += mass;
  }
  return c.divideScalar(total);
}
