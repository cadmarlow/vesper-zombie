// Bodies on the floor: whole poses (world rotation of every joint plus the
// pelvis) tested against the real skin, so that flesh rests on the ground
// instead of hovering over it or sinking through.
import * as T from "three";
import { B, SIDES, UP, clamp, ease, solve } from "./takes.mjs";
import { io } from "./retarget.mjs";

/**
 * Outermost skin points of every joint, in the joint's own space, from the
 * reference body: enough to know how low any pose really reaches.
 */
export async function readProbes(file, target) {
  const doc = await io.read(file);
  const clouds = new Map(target.joints.map((j) => [j.name, []]));
  for (const node of doc.getRoot().listNodes()) {
    const skin = node.getSkin(),
      mesh = node.getMesh();
    if (!skin || !mesh) continue;
    const names = skin.listJoints().map((j) => j.getName());
    for (const prim of mesh.listPrimitives()) {
      if (/hair/i.test(prim.getMaterial()?.getName() || "")) continue;
      const get = (key) => prim.getAttribute(key);
      const p = [],
        joints = [],
        weights = [];
      for (let i = 0; i < get("POSITION").getCount(); i++) {
        get("POSITION").getElement(i, p);
        get("JOINTS_0").getElement(i, joints);
        get("WEIGHTS_0").getElement(i, weights);
        const k = weights.indexOf(Math.max(...weights));
        const cloud = clouds.get(names[joints[k]]);
        if (cloud) cloud.push(new T.Vector3(...p));
      }
    }
  }
  const probes = new Map();
  for (const [name, cloud] of clouds) {
    const j = target.byName.get(name);
    const back = j.restWorldQ.clone().invert();
    const local = cloud.map((p) => p.sub(j.restWorldP).applyQuaternion(back));
    // The furthest point in each of 96 directions is all a floor can touch.
    const kept = new Set();
    for (let i = 0; i < 96 && local.length; i++) {
      const y = 1 - (2 * i + 1) / 96,
        r = Math.sqrt(1 - y * y),
        a = i * 2.39996;
      const d = new T.Vector3(r * Math.cos(a), y, r * Math.sin(a));
      kept.add(local.reduce((m, p) => (p.dot(d) > m.dot(d) ? p : m)));
    }
    probes.set(name, [...kept]);
  }
  return probes;
}

// ---------------------------------------------------------------------------
// Whole poses: { q: Map(joint, world rotation), root }

export function toPose(target, f) {
  const { q, p } = solve(target, f);
  return { q, root: p.get(target.joints[0].name).clone() };
}
export const copyPose = (pose) => ({
  q: new Map([...pose.q].map(([name, q]) => [name, q.clone()])),
  root: pose.root.clone(),
});

/** World position of every joint of a pose. */
export function place(target, pose) {
  const p = new Map();
  for (const j of target.joints)
    p.set(
      j.name,
      j.parent
        ? j.restP
            .clone()
            .applyQuaternion(pose.q.get(j.parent.name))
            .add(p.get(j.parent.name))
        : pose.root.clone(),
    );
  return p;
}

/** Local rotations of a pose (the clip format of retarget.mjs). */
export const poseFrame = (target, pose) => ({
  rotations: new Map(
    target.joints.map((j) => [
      j.name,
      j.parent
        ? pose.q
            .get(j.parent.name)
            .clone()
            .invert()
            .multiply(pose.q.get(j.name))
            .normalize()
        : pose.q.get(j.name).clone(),
    ]),
  ),
  root: pose.root.clone(),
});

const below = new Map();
/** A joint and everything it carries. */
function branch(target, name) {
  if (!below.has(name)) {
    const list = [target.byName.get(name)];
    for (const j of target.joints)
      if (j.parent && list.includes(j.parent)) list.push(j);
    below.set(
      name,
      list.map((j) => j.name),
    );
  }
  return below.get(name);
}
/** Turn a joint, and everything it carries, about a world axis. */
export function turn(target, pose, name, q) {
  for (const child of branch(target, name)) pose.q.get(child).premultiply(q);
  return pose;
}

/** Only the far end of every segment: elbow, wrist, fingertips and thumb. */
const far = new Map();
function tips(probes) {
  if (!far.has(probes))
    far.set(
      probes,
      new Map(
        [...probes].map(([name, list]) => {
          const reach = Math.max(0, ...list.map((p) => p.length()));
          return [name, list.filter((p) => p.length() > reach * 0.62)];
        }),
      ),
    );
  return far.get(probes);
}

/** Lowest skin point of some joints: { y, point }. */
export function lowest(target, pose, probes, names, p = place(target, pose)) {
  let best = { y: Infinity };
  const at = new T.Vector3();
  for (const name of names)
    for (const probe of probes.get(name)) {
      at.copy(probe).applyQuaternion(pose.q.get(name)).add(p.get(name));
      if (at.y < best.y) best = { y: at.y, point: at.clone(), name };
    }
  return best;
}

/**
 * Let a segment fall (or be lifted) about its joint until its skin rests at
 * `height`, turning at most `most` radians. `only`: "up" just pushes it out;
 * `tip`: only its far end has to touch.
 */
export function drape(
  target,
  pose,
  probes,
  joint,
  segment,
  { most = 1, height = 0, only, tip, share = [joint] } = {},
) {
  if (tip) probes = tips(probes);
  const p = place(target, pose);
  const start = lowest(target, pose, probes, segment, p);
  if (Math.abs(start.y - height) < 1e-3) return 0;
  if (only === "up" && start.y > height) return 0;
  // Towards the middle of what falls, even when it points at the ceiling.
  const middle = new T.Vector3();
  let count = 0;
  for (const name of segment)
    for (const probe of probes.get(name)) {
      middle.add(
        probe.clone().applyQuaternion(pose.q.get(name)).add(p.get(name)),
      );
      count++;
    }
  const along = middle.divideScalar(count).sub(p.get(joint));
  const axis = along.setY(0).cross(UP).normalize();
  if (axis.lengthSq() < 0.5) return 0;
  const test = (angle) => {
    const next = copyPose(pose);
    for (const name of share)
      turn(
        target,
        next,
        name,
        new T.Quaternion().setFromAxisAngle(axis, angle / share.length),
      );
    return next;
  };
  let low = start.y > height ? -most : 0,
    high = start.y > height ? 0 : most;
  for (let i = 0; i < 14; i++) {
    const mid = (low + high) / 2;
    if (lowest(target, test(mid), probes, segment).y > height) high = mid;
    else low = mid;
  }
  pose.q = test(high).q;
  return high;
}

export const TRUNK = ["Pelvis", "Spine", "Spine1", "Spine2"].map(B);
export const limb = (s, names) => names.map((n) => B(`${s} ${n}`));
const SHOULDERS = ["Neck", "L Clavicle", "R Clavicle"].map(B);

/** Raise or lower the whole body onto its trunk. */
export function dropTrunk(target, pose, probes) {
  pose.root.y -= lowest(target, pose, probes, [...TRUNK, ...SHOULDERS]).y;
  return pose;
}

/**
 * The body gives up: every part, from the trunk outwards, sinks until its
 * own skin meets the floor. `keep` lists limbs that rest on the body instead.
 */
export function layDown(target, pose, probes, { keep = [] } = {}) {
  const chest = [TRUNK[3], ...SHOULDERS];
  for (let r = 0; r < 5; r++) {
    dropTrunk(target, pose, probes);
    drape(target, pose, probes, TRUNK[0], chest, { most: 0.6 });
    dropTrunk(target, pose, probes);
    drape(target, pose, probes, TRUNK[2], chest, { most: 0.2 });
  }
  dropTrunk(target, pose, probes);
  const fall = (joint, segment, options) =>
    drape(target, pose, probes, joint, segment, { most: 1.1, ...options });
  for (let r = 0; r < 3; r++)
    fall(B("Head"), [B("Head")], { share: [B("Neck"), B("Head")], most: 0.5 });
  for (const s of SIDES) {
    const [upper, fore, hand] = limb(s, ["UpperArm", "Forearm", "Hand"]);
    // An arm thrown across the body is held up by it, down to the wrist.
    if (!keep.includes(`${s} arm`)) fall(upper, [upper], { tip: true });
    fall(fore, [fore], { tip: true });
    fall(hand, [hand], { tip: true, most: 2.2 });
    const [thigh, calf, foot, toe] = limb(s, ["Thigh", "Calf", "Foot", "Toe0"]);
    if (!keep.includes(`${s} leg`)) {
      fall(thigh, [calf, foot, toe]);
      fall(calf, [foot, toe]);
    }
  }
  clearFloor(target, pose, probes);
  for (const s of SIDES) {
    const [calf, foot, toe] = limb(s, ["Calf", "Foot", "Toe0"]);
    fall(calf, [calf, foot, toe], { tip: true, most: 0.4 });
    fall(foot, [foot, toe], { most: 0.6 });
  }
  return pose;
}

/** Nothing sinks below the floor: lift the trunk, bend the limbs. */
export function clearFloor(target, pose, probes) {
  const low = lowest(target, pose, probes, [...TRUNK, ...SHOULDERS]).y;
  if (low < 0) pose.root.y -= low;
  // Only its far end tells how a segment should turn: near its joint a
  // sunken segment is the fault of the one that carries it.
  const lift = (joint, segment, options) =>
    drape(target, pose, probes, joint, segment, {
      only: "up",
      tip: true,
      ...options,
    });
  lift(B("Head"), [B("Head")], { share: [B("Neck"), B("Head")] });
  for (const s of SIDES) {
    const [upper, fore, hand] = limb(s, ["UpperArm", "Forearm", "Hand"]);
    lift(upper, [upper]);
    lift(fore, [fore]);
    lift(hand, [hand], { most: 2 });
    const [thigh, calf, foot, toe] = limb(s, ["Thigh", "Calf", "Foot", "Toe0"]);
    lift(thigh, [thigh]);
    lift(calf, [calf, foot, toe]);
  }
  return pose;
}

/** Bend a two-bone limb so that its end joint sits at `goal`. */
export function reach(target, pose, [upper, lower, end], goal) {
  const p = place(target, pose);
  const from = p.get(upper);
  const a = target.byName.get(lower).restP.length(),
    b = target.byName.get(end).restP.length();
  const dir = goal.clone().sub(from);
  const d = clamp(dir.length(), Math.abs(a - b) + 0.01, (a + b) * 0.997);
  dir.normalize();
  const pole = p.get(lower).clone().sub(from);
  pole.addScaledVector(dir, -pole.dot(dir)).normalize();
  const along = (a * a - b * b + d * d) / (2 * d);
  const middle = from
    .clone()
    .addScaledVector(dir, along)
    .addScaledVector(pole, Math.sqrt(Math.max(0, a * a - along * along)));
  const tip = from.clone().addScaledVector(dir, d);
  const held = pose.q.get(end).clone();
  const aim = (name, now, want) =>
    turn(
      target,
      pose,
      name,
      new T.Quaternion().setFromUnitVectors(now.normalize(), want.normalize()),
    );
  aim(upper, p.get(lower).clone().sub(from), middle.clone().sub(from));
  const q = place(target, pose);
  aim(lower, q.get(end).clone().sub(q.get(lower)), tip.sub(q.get(lower)));
  turn(target, pose, end, held.multiply(pose.q.get(end).clone().invert()));
  return pose;
}

const LIMBS = SIDES.flatMap((s) => [
  {
    chain: limb(s, ["Thigh", "Calf", "Foot"]),
    sole: limb(s, ["Foot", "Toe0"]),
  },
  { chain: limb(s, ["UpperArm", "Forearm", "Hand"]), sole: limb(s, ["Hand"]) },
]);

/**
 * Hands and feet that press on the floor stay where they were put. Works on
 * a whole performance: contacts are found, pinned, and eased in and out.
 */
export function pinLimbs(
  target,
  poses,
  fps,
  probes,
  { high = 0.045, still = 0.32, least = 0.14, fade = 0.12 } = {},
) {
  const n = poses.length;
  for (const { chain, sole } of LIMBS) {
    // The ball of the foot, or the wrist: what does not move while it holds.
    const mark = sole.at(-1);
    const spots = poses.map((pose) => {
      const p = place(target, pose);
      return {
        at: p.get(mark).clone(),
        low: lowest(target, pose, probes, sole, p).y,
      };
    });
    const holds = spots.map(({ at, low }, i) => {
      const a = spots[Math.max(0, i - 1)].at,
        b = spots[Math.min(n - 1, i + 1)].at;
      const v =
        (Math.hypot(b.x - a.x, b.z - a.z) * fps) /
        (Math.min(n - 1, i + 1) - Math.max(0, i - 1));
      return low < high && v < still && at.y < 0.2;
    });
    const shift = Array.from({ length: n }, () => new T.Vector3());
    const weight = new Array(n).fill(0);
    for (let i = 0; i < n; i++) {
      if (!holds[i]) continue;
      let j = i;
      while (j + 1 < n && (holds[j + 1] || holds[j + 2] || holds[j + 3])) j++;
      if (j - i >= least * fps) {
        const middle = (axis) =>
          spots
            .slice(i, j + 1)
            .map((s) => s.at[axis])
            .sort((x, y) => x - y)[(j - i) >> 1];
        const anchor = new T.Vector3(middle("x"), 0, middle("z"));
        const f = Math.round(fade * fps);
        for (let k = Math.max(0, i - f); k <= Math.min(n - 1, j + f); k++) {
          const w =
            k < i ? ease(i - f, i, k) : k > j ? 1 - ease(j, j + f, k) : 1;
          if (w <= weight[k]) continue;
          const near = spots[clamp(k, i, j)];
          weight[k] = w;
          shift[k]
            .copy(anchor)
            .sub(near.at)
            .setY(-clamp(near.low, -0.08, high))
            .multiplyScalar(w);
        }
      }
      i = j;
    }
    poses.forEach((pose, i) => {
      if (!weight[i]) return;
      const goal = place(target, pose).get(chain[2]).clone().add(shift[i]);
      reach(target, pose, chain, goal);
    });
  }
  return poses;
}
