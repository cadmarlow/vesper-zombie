// A body that lets go: rigid parts with the weight of a human's, held by
// joints that only bend the way joints do, muscles that fail one after the
// other, and a floor on which the real skin lands. Solved offline in tiny
// steps (position based dynamics, Müller et al. 2020) and baked into clips.
import * as T from "three";
import { B, SIDES, clamp } from "./takes.mjs";
import { copyPose, place } from "./floor.mjs";

const MASS = 78,
  GRAVITY = 9.81,
  STEPS = 40;
/** Frames per second of what comes out. */
export const RAG_FPS = 30;

// joints: what a part moves, hanging from the first one; `to`: the joint at
// its far end; on: what it hangs from; share: of the body's mass.
// cone: [middle of the range, half angle], in the axes of the part it hangs
// from; twist: about itself, either way; hinge: how far it bends.
// strength (Nm/rad) of the muscles at full tone, damping (Nms/rad) of what
// is left without them.
const PARTS = {
  hips: { joints: ["Pelvis", "Spine"], share: 0.142, wide: true },
  belly: {
    joints: ["Spine1"],
    on: "hips",
    to: "Spine2",
    share: 0.139,
    wide: true,
    cone: [[0, 1, 0.22], 0.5],
    twist: 0.3,
    strength: 420,
    damping: 11,
  },
  chest: {
    joints: ["Spine2", "Neck", "L Clavicle", "R Clavicle"],
    on: "belly",
    to: "Head",
    share: 0.216,
    wide: true,
    cone: [[0, 1, 0.22], 0.5],
    twist: 0.45,
    strength: 420,
    damping: 10,
  },
  head: {
    joints: ["Head", "MJaw"],
    on: "chest",
    share: 0.081,
    cone: [[0, 1, 0.1], 0.85],
    twist: 1.1,
    strength: 45,
    damping: 1.1,
  },
  ...Object.fromEntries(
    SIDES.flatMap((s) => {
      const x = s === "L" ? 1 : -1;
      return Object.entries({
        upper: {
          joints: [`${s} UpperArm`],
          on: "chest",
          to: `${s} Forearm`,
          share: 0.028,
          cone: [[x * 0.6, -0.35, 0.7], 2],
          twist: 1.2,
          strength: 40,
          damping: 1.1,
        },
        fore: {
          joints: [`${s} Forearm`],
          on: `${s} upper`,
          to: `${s} Hand`,
          share: 0.016,
          hinge: 2.5,
          strength: 25,
          damping: 0.4,
        },
        hand: {
          joints: [`${s} Hand`],
          on: `${s} fore`,
          share: 0.006,
          cone: [null, 1.1],
          twist: 1.4,
          strength: 4,
          damping: 0.08,
        },
        thigh: {
          joints: [`${s} Thigh`],
          on: "hips",
          to: `${s} Calf`,
          share: 0.1,
          cone: [[x * 0.17, -0.7, 0.69], 1.19],
          twist: 0.6,
          strength: 320,
          damping: 4.5,
        },
        calf: {
          joints: [`${s} Calf`],
          on: `${s} thigh`,
          to: `${s} Foot`,
          share: 0.0465,
          hinge: 2.6,
          strength: 320,
          damping: 1.8,
        },
        foot: {
          joints: [`${s} Foot`, `${s} Toe0`],
          on: `${s} calf`,
          to: `${s} Toe0`,
          share: 0.0145,
          cone: [[0, -0.62, 0.78], 0.62],
          twist: 0.35,
          strength: 160,
          damping: 0.9,
        },
      }).map(([name, part]) => [`${s} ${name}`, part]);
    }),
  ),
};
/** Parts that must not pass through each other. */
const PAIRS = [
  ...SIDES.flatMap((s) => {
    const o = s === "L" ? "R" : "L";
    return [
      ...["fore", "hand"].flatMap((arm) =>
        ["hips", "belly", "chest", "head", "L thigh", "R thigh"].map((b) => [
          `${s} ${arm}`,
          b,
        ]),
      ),
      [`${s} upper`, "belly"],
      [`${s} calf`, `${o} thigh`],
      [`${s} foot`, `${o} calf`],
      [`${s} calf`, "hips"],
    ];
  }),
  ["L thigh", "R thigh"],
  ["L calf", "R calf"],
  ["L foot", "R foot"],
  ["L fore", "R fore"],
  ["L hand", "R hand"],
];

const V = () => new T.Vector3(),
  Q = () => new T.Quaternion();
const a1 = V(),
  a2 = V(),
  a3 = V(),
  a4 = V(),
  a5 = V(),
  q1 = Q(),
  q2 = Q();

/** The parts of a pose: where each is, and its shape in its own axes. */
function assemble(target, probes, pose) {
  const p = place(target, pose);
  const parts = new Map();
  for (const [name, def] of Object.entries(PARTS)) {
    const first = target.byName.get(B(def.joints[0]));
    // Turned from the bind pose: every part shares the axes of the body.
    const q = pose.q
      .get(first.name)
      .clone()
      .multiply(first.restWorldQ.clone().invert());
    const back = q.clone().invert();
    const skin = def.joints.flatMap((j) =>
      probes.get(B(j)).map((v) =>
        v
          .clone()
          .applyQuaternion(pose.q.get(B(j)))
          .add(p.get(B(j)))
          .applyQuaternion(back),
      ),
    );
    const box = new T.Box3().setFromPoints(skin);
    const middle = box.getCenter(V());
    const inside = (world) => world.clone().applyQuaternion(back).sub(middle);
    skin.forEach((v) => v.sub(middle));
    const joint = inside(p.get(first.name));
    const far = def.to
      ? inside(p.get(B(def.to)))
      : joint.clone().multiplyScalar(-1);
    parts.set(name, {
      name,
      def,
      x: middle.clone().applyQuaternion(q),
      q,
      skin,
      half: box.getSize(V()).multiplyScalar(0.5),
      joint,
      far,
      along: far.clone().sub(joint).normalize(),
      offsets: def.joints.map((j) => [
        B(j),
        back.clone().multiply(pose.q.get(B(j))),
      ]),
      root: def.on ? null : inside(pose.root),
    });
  }
  return parts;
}

/** Where a part points in the bind pose. */
function pointed(target, probes, def) {
  const from = target.byName.get(B(def.joints[0]));
  if (def.to)
    return target.byName
      .get(B(def.to))
      .restWorldP.clone()
      .sub(from.restWorldP)
      .normalize();
  const list = probes.get(from.name);
  return list
    .reduce((sum, v) => sum.add(v), V())
    .applyQuaternion(from.restWorldQ)
    .normalize();
}

/** What a floor or another part can touch: a few extreme points. */
function contactsOf(skin, count = 22) {
  const kept = new Set();
  for (let i = 0; i < count; i++) {
    const y = 1 - (2 * i + 1) / count,
      r = Math.sqrt(1 - y * y),
      a = i * 2.39996;
    a1.set(r * Math.cos(a), y, r * Math.sin(a));
    kept.add(skin.reduce((m, v) => (v.dot(a1) > m.dot(a1) ? v : m)));
  }
  return [...kept];
}

/**
 * Let a pose go. next: the pose a moment (dt) later, which gives the speed of
 * every part; options:
 *  seconds; tone(part, t): 0..1, what the muscles still do, towards the pose
 *  they hold or the one `hold(part)` returns (relative rotation);
 *  pushes: [{ at, part, impulse (Ns), where (metres from its middle) }];
 *  drift: speed added to the whole body; bare: parts that are not there.
 * Returns { poses, thud }: RAG_FPS poses per second until nothing moves, and
 * the second at which the trunk hits the floor.
 */
export function letGo(
  target,
  probes,
  [pose, next, dt],
  {
    seconds,
    tone,
    hold,
    pushes = [],
    drift = [0, 0, 0],
    bare = [],
    friction = 0.75,
  },
) {
  const parts = assemble(target, probes, pose),
    after = assemble(target, probes, next);
  const list = [...parts.values()].filter((b) => !bare.includes(b.name));
  for (const b of list) {
    b.mass = MASS * b.def.share;
    b.v = after.get(b.name).x.clone().sub(b.x).divideScalar(dt);
    b.v.add(a1.fromArray(drift));
    b.w = spin(b.q, after.get(b.name).q, dt, V());
    // Skin points lie further out than the flesh they enclose.
    const c = [0, 0, 0, 0, 0, 0];
    for (const { x, y, z } of b.skin)
      [x * x, y * y, z * z, x * y, x * z, y * z].forEach(
        (v, i) => (c[i] += (0.45 * b.mass * v) / b.skin.length),
      );
    const [xx, yy, zz, xy, xz, yz] = c,
      least = 0.0015;
    b.inertia = new T.Matrix3()
      .set(
        yy + zz + least,
        -xy,
        -xz,
        -xy,
        xx + zz + least,
        -yz,
        -xz,
        -yz,
        xx + yy + least,
      )
      .invert();
    b.px = V();
    b.pq = Q();
    b.touch = contactsOf(b.skin);
    b.down = 0;
  }
  const joints = list
    .filter((b) => b.def.on)
    .map((b) => jointOf(target, probes, b, parts.get(b.def.on), hold));
  const pairs = PAIRS.filter((pair) =>
    pair.every((n) => !bare.includes(n)),
  ).map(([a, b]) => pairOf(parts.get(a), parts.get(b)));

  const h = 1 / (RAG_FPS * STEPS);
  const shared = {
    neck: between(parts.get("chest"), parts.get("head"), Q()).invert(),
    palms: joints
      .filter((j) => /hand/.test(j.b.name))
      .map((j) => ({ j, from: twistOf(j) })),
  };
  const missing = bare.map((name) => {
    const b = parts.get(name),
      a = parts.get(b.def.on);
    const back = a.q.clone().invert();
    const at = b.x.clone().sub(a.x).applyQuaternion(back);
    return { a, b, at, turn: back.multiply(b.q) };
  });
  const snap = () => {
    for (const { a, b, at, turn } of missing) {
      b.q.copy(a.q).multiply(turn);
      b.x.copy(at).applyQuaternion(a.q).add(a.x);
    }
    return bake(target, pose, parts, shared);
  };
  const poses = [snap()];
  let thud = 0;
  const due = [...pushes].sort((a, b) => a.at - b.at);
  const frames = Math.round(seconds * RAG_FPS);
  for (let i = 0; i < frames * STEPS; i++) {
    const t = i * h;
    while (due.length && due[0].at <= t) push(parts, due.shift());
    for (const j of joints) j.tone = clamp(tone(j.b.name, t), 0, 4);
    for (const b of list) {
      b.px.copy(b.x);
      b.pq.copy(b.q);
      b.v.y -= GRAVITY * h;
      b.x.addScaledVector(b.v, h);
      swing(b, a1.copy(b.w).multiplyScalar(h));
      b.down = 0;
    }
    for (const j of joints) flex(j, h);
    for (const j of joints) attach(j);
    for (const pair of pairs) part(pair);
    for (const b of list) land(b, friction);
    for (const b of list) {
      b.v.copy(b.x).sub(b.px).divideScalar(h);
      spin(b.pq, b.q, h, b.w);
      // Flesh on a floor does not roll freely.
      if (b.down) b.w.multiplyScalar(Math.exp(-3 * h));
    }
    for (const j of joints) damp(j, h);
    if (!thud && (parts.get("chest").down || parts.get("hips").down)) thud = t;
    if ((i + 1) % STEPS === 0) poses.push(snap());
  }
  // What follows the last visible movement is not worth storing.
  const rest = place(target, poses.at(-1));
  const moves = (p) => {
    const now = place(target, p);
    return [...rest].some(([name, at]) => at.distanceTo(now.get(name)) > 0.004);
  };
  const last = poses.findLastIndex(moves);
  poses.length = Math.min(poses.length, last + 4);
  return { poses, thud };
}

/** Angular speed that brings one rotation to another in dt seconds. */
function spin(from, to, dt, out) {
  q1.copy(from).invert().premultiply(to);
  const s = (q1.w < 0 ? -2 : 2) / dt;
  return out.set(q1.x * s, q1.y * s, q1.z * s);
}
/** Turn a part by a small rotation vector. */
function swing(b, r) {
  q1.set(r.x, r.y, r.z, 0).multiply(b.q);
  b.q.set(
    b.q.x + q1.x * 0.5,
    b.q.y + q1.y * 0.5,
    b.q.z + q1.z * 0.5,
    b.q.w + q1.w * 0.5,
  );
  b.q.normalize();
}
/** What a turning push does to a part. */
const yields = (b, v) =>
  v
    .applyQuaternion(q2.copy(b.q).invert())
    .applyMatrix3(b.inertia)
    .applyQuaternion(b.q);

const ra = V(),
  rb = V(),
  gap = V(),
  n = V(),
  arm = V();
const lightness = (b, r, dir) => {
  arm.crossVectors(r, dir);
  a5.copy(arm);
  return 1 / b.mass + yields(b, a5).dot(arm);
};
function shift(b, r, dir, size) {
  b.x.addScaledVector(dir, size / b.mass);
  swing(b, yields(b, a5.crossVectors(r, dir).multiplyScalar(size)));
}

function push(parts, { part: name, impulse, where = [0, 0, 0] }) {
  const b = parts.get(name);
  a1.fromArray(impulse);
  b.v.addScaledVector(a1, 1 / b.mass);
  b.w.add(yields(b, a2.fromArray(where).cross(a1)));
}

/** Rotation of a part within the axes of the one it hangs from. */
const between = (a, b, out) => out.copy(a.q).invert().multiply(b.q);

function jointOf(target, probes, b, a, hold) {
  const { def } = b;
  const at = b.joint.clone().applyQuaternion(b.q).add(b.x);
  const j = {
    a,
    b,
    onA: at.clone().sub(a.x).applyQuaternion(a.q.clone().invert()),
    onB: b.joint,
  };
  j.held = hold?.(b.name) || between(a, b, Q());
  const d = b.along.clone().applyQuaternion(b.q);
  if (def.hinge) {
    // It bends in the plane it is already bent in, or the natural one.
    const u = a.along.clone().applyQuaternion(a.q);
    const natural = /calf/.test(b.name)
      ? new T.Vector3(1, 0, 0)
      : pointed(target, probes, a.def)
          .cross(new T.Vector3(0, 0, 1))
          .normalize();
    natural.applyQuaternion(a.q);
    const axis = u.clone().cross(d);
    const weight = clamp((axis.length() - 0.1) / 0.2, 0, 1);
    axis
      .normalize()
      .multiplyScalar(weight)
      .addScaledVector(natural, 1 - weight);
    axis.addScaledVector(u, -axis.dot(u)).normalize();
    j.axisA = axis.clone().applyQuaternion(a.q.clone().invert());
    j.axisB = axis.clone().applyQuaternion(b.q.clone().invert());
  } else {
    const rest = pointed(target, probes, def);
    const [middle, half] = def.cone;
    j.rest = rest;
    j.middle = middle ? new T.Vector3(...middle).normalize() : rest.clone();
    // Never tighter than the pose it starts from.
    j.half = Math.max(half, angleTo(j) + 0.02);
    j.twist = Math.max(def.twist, Math.abs(twistOf(j)) + 0.02);
  }
  return j;
}
const angleTo = (j) =>
  a1
    .copy(j.b.along)
    .applyQuaternion(j.b.q)
    .angleTo(a2.copy(j.middle).applyQuaternion(j.a.q));
/** How far a part is turned about its own length, from the bind pose. */
function twistOf(j) {
  const r = between(j.a, j.b, q1);
  a1.copy(j.b.along).applyQuaternion(r);
  q2.setFromUnitVectors(j.rest, a1).invert().multiply(r);
  const s = q2.x * j.rest.x + q2.y * j.rest.y + q2.z * j.rest.z;
  const angle = 2 * Math.atan2(s, q2.w);
  return angle > Math.PI
    ? angle - 2 * Math.PI
    : angle < -Math.PI
      ? angle + 2 * Math.PI
      : angle;
}

/** Turn b against a by the rotation vector `e`, soft or not. */
function twistPair(a, b, e, compliance = 0) {
  const c = e.length();
  if (c < 1e-7) return;
  n.copy(e).divideScalar(c);
  const w = yields(a, a4.copy(n)).dot(n) + yields(b, a5.copy(n)).dot(n);
  const size = c / (w + compliance);
  swing(b, yields(b, a5.copy(n).multiplyScalar(size)));
  swing(a, yields(a, a5.copy(n).multiplyScalar(-size)));
}

/** Muscles, then the limits of the joint. */
function flex(j, h) {
  const { a, b } = j;
  const strength = b.def.strength * j.tone;
  if (strength > 0.01) {
    q2.copy(a.q).multiply(j.held);
    spin(b.q, q2, 1, a3);
    twistPair(a, b, a3, 1 / (strength * h * h));
  }
  if (j.axisA) {
    a1.copy(j.axisA).applyQuaternion(a.q);
    a2.copy(j.axisB).applyQuaternion(b.q);
    twistPair(a, b, a3.crossVectors(a2, a1));
    a1.copy(j.axisA).applyQuaternion(a.q);
    a2.copy(a.along).applyQuaternion(a.q);
    a3.copy(b.along).applyQuaternion(b.q);
    const bend = Math.atan2(a4.crossVectors(a2, a3).dot(a1), a2.dot(a3));
    const over =
      bend < 0.03 ? 0.03 - bend : bend > b.def.hinge ? b.def.hinge - bend : 0;
    if (over) twistPair(a, b, a3.copy(a1).multiplyScalar(over));
    return;
  }
  const open = angleTo(j);
  if (open > j.half)
    twistPair(
      a,
      b,
      a3
        .crossVectors(a1, a2)
        .normalize()
        .multiplyScalar(open - j.half),
    );
  const twist = twistOf(j);
  if (Math.abs(twist) > j.twist)
    twistPair(
      a,
      b,
      a3
        .copy(b.along)
        .applyQuaternion(b.q)
        .multiplyScalar(Math.sign(twist) * j.twist - twist),
    );
}

/** The two halves of a joint stay together. */
function attach({ a, b, onA, onB }) {
  ra.copy(onA).applyQuaternion(a.q);
  rb.copy(onB).applyQuaternion(b.q);
  gap.copy(a.x).add(ra).sub(b.x).sub(rb);
  const c = gap.length();
  if (c < 1e-8) return;
  n.copy(gap).divideScalar(c);
  const size = c / (lightness(a, ra, n) + lightness(b, rb, n));
  shift(b, rb, n, size);
  shift(a, ra, n, -size);
}

function damp({ a, b }, h) {
  a3.copy(b.w).sub(a.w);
  const c = a3.length();
  if (c < 1e-6) return;
  n.copy(a3).divideScalar(c);
  const w = yields(a, a4.copy(n)).dot(n) + yields(b, a5.copy(n)).dot(n);
  const size = (c * Math.min(1, b.def.damping * h * w)) / w;
  b.w.add(yields(b, a4.copy(n).multiplyScalar(-size)));
  a.w.add(yields(a, a4.copy(n).multiplyScalar(size)));
}

/** Skin under the floor comes back up, and drags while it presses. */
function land(b, friction) {
  if (b.x.y > 0.6) return;
  for (const point of b.touch) {
    ra.copy(point).applyQuaternion(b.q);
    const depth = -(b.x.y + ra.y);
    if (depth <= 0) continue;
    b.down++;
    n.set(0, 1, 0);
    const size = (0.8 * depth) / lightness(b, ra, n);
    shift(b, ra, n, size);
    ra.copy(point).applyQuaternion(b.q);
    gap.copy(point).applyQuaternion(b.pq).add(b.px).sub(b.x).sub(ra).setY(0);
    const slid = gap.length();
    if (slid < 1e-8) continue;
    n.copy(gap).divideScalar(slid);
    shift(b, ra, n, Math.min(slid / lightness(b, ra, n), friction * size));
  }
}

/** A part as a fat line, for the ones that rub against each other. */
function capsule(b) {
  if (!b.def.wide) {
    const from = b.joint,
      to =
        b.name === "head" || /hand/.test(b.name)
          ? b.far.clone().multiplyScalar(0.5)
          : b.far;
    const line = new T.Line3(from, to);
    const gaps = b.skin
      .map((v) => {
        const t = line.closestPointToPointParameter(v, false);
        return t > 0.15 && t < 0.85 ? line.at(t, a1).distanceTo(v) : 0;
      })
      .filter(Boolean)
      .sort((x, y) => x - y);
    return { from, to, r: (gaps[gaps.length >> 1] || 0.045) * 0.92 };
  }
  const r = Math.min(b.half.y, b.half.z) * 0.92,
    w = Math.max(0.02, b.half.x - r);
  return { from: new T.Vector3(-w, 0, 0), to: new T.Vector3(w, 0, 0), r };
}
function pairOf(a, b) {
  const pair = { a, b, ca: capsule(a), cb: capsule(b) };
  const start = nearest(pair);
  pair.least = Math.min(pair.ca.r + pair.cb.r, start - 0.002);
  return pair;
}
const s1 = V(),
  s2 = V(),
  e1 = V(),
  e2 = V();
/** Closest points of two parts, left in ra and rb; returns their distance. */
function nearest({ a, b, ca, cb }) {
  const put = (out, v, part) => out.copy(v).applyQuaternion(part.q).add(part.x);
  put(s1, ca.from, a);
  put(e1, ca.to, a).sub(s1);
  put(s2, cb.from, b);
  put(e2, cb.to, b).sub(s2);
  const r = a1.copy(s1).sub(s2);
  const aa = e1.dot(e1),
    ee = e2.dot(e2),
    f = e2.dot(r),
    c = e1.dot(r),
    bb = e1.dot(e2);
  const d = aa * ee - bb * bb;
  let s = d > 1e-9 ? clamp((bb * f - c * ee) / d, 0, 1) : 0.5;
  let t = (bb * s + f) / ee;
  if (t < 0 || t > 1) {
    t = clamp(t, 0, 1);
    s = clamp((bb * t - c) / aa, 0, 1);
  }
  ra.copy(s1).addScaledVector(e1, s);
  rb.copy(s2).addScaledVector(e2, t);
  return ra.distanceTo(rb);
}
function part(pair) {
  const { a, b, least } = pair;
  // Far apart, the common case.
  if (a.x.distanceToSquared(b.x) > 0.5) return;
  const c = nearest(pair);
  if (c >= least || c < 1e-5) return;
  n.copy(ra).sub(rb).divideScalar(c);
  ra.sub(a.x);
  rb.sub(b.x);
  const size =
    (0.3 * (least - c)) / (lightness(a, ra, n) + lightness(b, rb, n));
  shift(a, ra, n, size);
  shift(b, rb, n, -size);
}

/** The skeleton back from its parts. */
function bake(target, start, parts, { neck, palms }) {
  const pose = copyPose(start);
  for (const b of parts.values()) {
    for (const [name, offset] of b.offsets)
      pose.q.get(name).copy(b.q).multiply(offset);
    if (b.root) pose.root.copy(b.root).applyQuaternion(b.q).add(b.x);
  }
  // The neck bends with the head, the forearm rolls with the palm.
  const chest = parts.get("chest");
  const nod = between(chest, parts.get("head"), Q()).multiply(neck);
  if (nod.w < 0) nod.set(-nod.x, -nod.y, -nod.z, -nod.w);
  pose.q
    .get(B("Neck"))
    .premultiply(
      chest.q
        .clone()
        .multiply(Q().slerp(nod, 0.35))
        .multiply(chest.q.clone().invert()),
    );
  for (const { j, from } of palms) {
    const fore = j.a;
    const roll = 0.45 * (twistOf(j) - from);
    pose.q
      .get(fore.offsets[0][0])
      .premultiply(
        Q().setFromAxisAngle(fore.along.clone().applyQuaternion(fore.q), roll),
      );
  }
  return pose;
}
