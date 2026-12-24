import * as T from "three";
import { HORDE_BONES } from "./bones.js";

// Poses in plain numbers: 23 joint rotations (x, y, z, w) followed by the
// position of the pelvis. Reading and mixing the clips this way costs a
// fraction of an AnimationMixer, gives every joint its own weight, and lets
// the animator pose the whole body before touching a single bone.

/** Joint keys of HORDE_BONES; a parent always comes before its children. */
export const JOINTS = Object.keys(HORDE_BONES);
export const COUNT = JOINTS.length;
/** Index of a joint by key: J.pelvis, J.footL… */
export const J = Object.fromEntries(JOINTS.map((key, i) => [key, i]));
export const ROOT = COUNT * 4;
export const SIZE = ROOT + 3;
export const newPose = () => new Float32Array(SIZE);

// ---------------------------------------------------------------------------
// Clips

const tables = new WeakMap();
/** The keyframes of a clip as one table of whole poses. */
function clipTable(clip) {
  let table = tables.get(clip);
  if (table) return table;
  if (clip.twin) {
    table = { ...clipTable(clip.twin), flip: clip.flip };
    tables.set(clip, table);
    return table;
  }
  const track = (name) => clip.tracks.find((t) => t.name === name);
  const root = track(`${HORDE_BONES.pelvis}.position`);
  const frames = root.times.length;
  const values = new Float32Array(frames * SIZE);
  for (let i = 0; i < frames; i++)
    values.set(root.values.subarray(i * 3, i * 3 + 3), i * SIZE + ROOT);
  JOINTS.forEach((key, j) => {
    const { times, values: v } = track(`${HORDE_BONES[key]}.quaternion`);
    // Joints that never move only store their two ends.
    const still = times.length < frames;
    for (let i = 0; i < frames; i++)
      for (let k = 0; k < 4; k++)
        values[i * SIZE + j * 4 + k] = v[(still ? 0 : i * 4) + k];
  });
  table = { values, last: frames - 1, duration: clip.duration };
  tables.set(clip, table);
  return table;
}

/** Pose of a clip at a time; `ratio` is the leg length against the capture's. */
export function sample(out, clip, time, loop, ratio) {
  const { values, last, duration, flip } = clipTable(clip);
  let at = duration > 0 ? time / duration : 0;
  at = loop ? at - Math.floor(at) : Math.max(0, Math.min(1, at));
  const i = Math.min(last - 1, Math.floor(at * last)),
    share = at * last - i;
  const a = i * SIZE,
    b = a + SIZE;
  for (let k = 0; k < SIZE; k++)
    out[k] = values[a + k] + (values[b + k] - values[a + k]) * share;
  out[ROOT] *= ratio;
  out[ROOT + 1] *= ratio;
  out[ROOT + 2] *= ratio;
  if (flip) reflect(out, flip);
  return out;
}

/** The same joint on the other side of the body. */
const TWIN = JOINTS.map((key) =>
  JOINTS.indexOf(key.replace(/[LR]$/, (s) => (s === "L" ? "R" : "L"))),
);
/** Mirror image of a rotation, left for right. */
const across = ([x, y, z, w]) => new T.Quaternion(x, -y, -z, w);

/**
 * What turns a local rotation of one side into its mirror image on the other,
 * given the skeleton at rest that the clips were made for.
 */
export function mirrorOf(scene) {
  scene.updateMatrixWorld(true);
  const rest = JOINTS.map((key) => {
    const node = scene.getObjectByName(HORDE_BONES[key].replaceAll(" ", "_"));
    return {
      own: node.getWorldQuaternion(new T.Quaternion()),
      up: node.parent.getWorldQuaternion(new T.Quaternion()),
    };
  });
  const before = new Float32Array(COUNT * 4),
    after = new Float32Array(COUNT * 4);
  rest.forEach(({ own, up }, j) => {
    const twin = rest[TWIN[j]];
    up.clone()
      .invert()
      .multiply(across(twin.up))
      .toArray(before, j * 4);
    across(twin.own)
      .invert()
      .multiply(own)
      .toArray(after, j * 4);
  });
  return { before, after };
}

const seen = new Float32Array(ROOT);
function reflect(pose, { before, after }) {
  for (let i = 0; i < ROOT; i += 4) {
    seen[i] = pose[i];
    seen[i + 1] = -pose[i + 1];
    seen[i + 2] = -pose[i + 2];
    seen[i + 3] = pose[i + 3];
  }
  for (let j = 0; j < COUNT; j++) {
    mul(pose, j * 4, before, j * 4, seen, TWIN[j] * 4);
    mul(pose, j * 4, pose, j * 4, after, j * 4);
  }
  pose[ROOT] = -pose[ROOT];
}

/** Joints from the waist up, for a blow struck in full stride. */
export const UPPER = Float32Array.from(JOINTS, (key) =>
  /pelvis|thigh|calf|foot|toe/.test(key) ? 0 : 1,
);
export const LOWER = UPPER.map((w) => 1 - w);

/** Mix another pose in; `mask` weighs each joint. */
export function blend(out, other, weight, mask = null) {
  for (let j = 0; j < COUNT; j++) {
    const w = mask ? weight * mask[j] : weight;
    if (w <= 0) continue;
    const i = j * 4;
    const dot =
      out[i] * other[i] +
      out[i + 1] * other[i + 1] +
      out[i + 2] * other[i + 2] +
      out[i + 3] * other[i + 3];
    const s = dot < 0 ? -w : w;
    for (let k = i; k < i + 4; k++) out[k] = out[k] * (1 - w) + other[k] * s;
  }
  const w = mask ? weight * mask[0] : weight;
  for (let k = ROOT; k < SIZE; k++) out[k] += (other[k] - out[k]) * w;
  return out;
}

export function normalize(pose) {
  for (let i = 0; i < ROOT; i += 4) {
    const n =
      1 /
      Math.sqrt(
        pose[i] * pose[i] +
          pose[i + 1] * pose[i + 1] +
          pose[i + 2] * pose[i + 2] +
          pose[i + 3] * pose[i + 3],
      );
    pose[i] *= n;
    pose[i + 1] *= n;
    pose[i + 2] *= n;
    pose[i + 3] *= n;
  }
  return pose;
}

/** What still shows of the last pose when another one takes over. */
export function remember(out, shown, next) {
  for (let i = 0; i < ROOT; i += 4) {
    // shown * inverse(next), the short way round
    small[0] = -next[i];
    small[1] = -next[i + 1];
    small[2] = -next[i + 2];
    small[3] = next[i + 3];
    mul(out, i, shown, i, small, 0);
    if (out[i + 3] < 0) for (let k = i; k < i + 4; k++) out[k] = -out[k];
  }
  for (let k = ROOT; k < SIZE; k++) out[k] = shown[k] - next[k];
}
/** Lay a share of that difference over a pose. */
export function recall(pose, rest, share) {
  for (let i = 0; i < ROOT; i += 4) {
    const x = rest[i] * share,
      y = rest[i + 1] * share,
      z = rest[i + 2] * share,
      w = 1 - share + rest[i + 3] * share;
    const n = 1 / Math.sqrt(x * x + y * y + z * z + w * w);
    small[0] = x * n;
    small[1] = y * n;
    small[2] = z * n;
    small[3] = w * n;
    mul(pose, i, small, 0, pose, i);
  }
  for (let k = ROOT; k < SIZE; k++) pose[k] += rest[k] * share;
}

// ---------------------------------------------------------------------------
// Rotations and points inside flat arrays

const small = new Float32Array(4);

/** out[o] = a[i] * b[j] */
export function mul(out, o, a, i, b, j) {
  const ax = a[i],
    ay = a[i + 1],
    az = a[i + 2],
    aw = a[i + 3];
  const bx = b[j],
    by = b[j + 1],
    bz = b[j + 2],
    bw = b[j + 3];
  out[o] = ax * bw + aw * bx + ay * bz - az * by;
  out[o + 1] = ay * bw + aw * by + az * bx - ax * bz;
  out[o + 2] = az * bw + aw * bz + ax * by - ay * bx;
  out[o + 3] = aw * bw - ax * bx - ay * by - az * bz;
}

/** out[o] = inverse(a[i]) * b[j] */
export function unmul(out, o, a, i, b, j) {
  const ax = -a[i],
    ay = -a[i + 1],
    az = -a[i + 2],
    aw = a[i + 3];
  const bx = b[j],
    by = b[j + 1],
    bz = b[j + 2],
    bw = b[j + 3];
  out[o] = ax * bw + aw * bx + ay * bz - az * by;
  out[o + 1] = ay * bw + aw * by + az * bx - ax * bz;
  out[o + 2] = az * bw + aw * bz + ax * by - ay * bx;
  out[o + 3] = aw * bw - ax * bx - ay * by - az * bz;
}

/** out[o] = q[i] applied to (x, y, z), plus base[b] when given */
export function spin(out, o, q, i, x, y, z, base = null, b = 0) {
  const qx = q[i],
    qy = q[i + 1],
    qz = q[i + 2],
    qw = q[i + 3];
  const tx = 2 * (qy * z - qz * y),
    ty = 2 * (qz * x - qx * z),
    tz = 2 * (qx * y - qy * x);
  out[o] = x + qw * tx + qy * tz - qz * ty + (base ? base[b] : 0);
  out[o + 1] = y + qw * ty + qz * tx - qx * tz + (base ? base[b + 1] : 0);
  out[o + 2] = z + qw * tz + qx * ty - qy * tx + (base ? base[b + 2] : 0);
}

/** Turn q[i] by a rotation vector (pitch, yaw, roll) of the body's own axes. */
export function twist(q, i, x, y, z) {
  const angle = Math.sqrt(x * x + y * y + z * z);
  if (angle < 1e-5) return;
  const s = Math.sin(angle / 2) / angle;
  small[0] = x * s;
  small[1] = y * s;
  small[2] = z * s;
  small[3] = Math.cos(angle / 2);
  mul(q, i, small, 0, q, i);
}

/**
 * Turn q[i] by the shortest rotation from one direction to another
 * (both of unit length), or by a share of it.
 */
export function swing(q, i, ax, ay, az, bx, by, bz, share = 1) {
  const x = ay * bz - az * by,
    y = az * bx - ax * bz,
    z = ax * by - ay * bx;
  const sine = Math.sqrt(x * x + y * y + z * z);
  if (sine < 1e-6) return;
  const angle = Math.atan2(sine, ax * bx + ay * by + az * bz) * share;
  twist(q, i, (x / sine) * angle, (y / sine) * angle, (z / sine) * angle);
}

const held = new Float32Array(4);
/**
 * Bring a joint, by a share, to where the bind pose (upright, facing +Z) has
 * it once turned by these angles of the body's own axes.
 */
export function steady(rig, j, pitch, yaw, roll, share) {
  const { q, bind } = rig,
    i = j * 4;
  held[0] = held[1] = held[2] = 0;
  held[3] = 1;
  twist(held, 0, 0, 0, roll);
  twist(held, 0, pitch, 0, 0);
  twist(held, 0, 0, yaw, 0);
  mul(held, 0, held, 0, bind, i);
  mix(q, i, held, share);
}
/** Turn q[i] by a share of the way toward another rotation. */
export function mix(q, i, other, share, k = 0) {
  const dot =
    q[i] * other[k] +
    q[i + 1] * other[k + 1] +
    q[i + 2] * other[k + 2] +
    q[i + 3] * other[k + 3];
  const s = dot < 0 ? -share : share;
  let n = 0;
  for (let c = 0; c < 4; c++) {
    q[i + c] = q[i + c] * (1 - share) + other[k + c] * s;
    n += q[i + c] * q[i + c];
  }
  n = 1 / Math.sqrt(n);
  for (let c = 0; c < 4; c++) q[i + c] *= n;
}

// ---------------------------------------------------------------------------
// One body: its proportions, and its joints in the space of the model

const matrix = new T.Matrix4(),
  inverse = new T.Matrix4(),
  at = new T.Vector3(),
  turn = new T.Quaternion(),
  size = new T.Vector3();

/** Fixed measures of a body, read once from its skeleton. */
export function createRig(model, { bones, skeleton, pack }) {
  const list = JOINTS.map((key) => bones[key]);
  model.updateMatrixWorld(true);
  // From the pelvis' parent (the armature) to the model.
  matrix
    .multiplyMatrices(
      inverse.copy(model.matrixWorld).invert(),
      list[0].parent.matrixWorld,
    )
    .decompose(at, turn, size);
  const rig = {
    bones: list,
    parent: Int8Array.from(list, (b) => list.indexOf(b.parent)),
    base: { q: Float32Array.of(...turn), p: at.toArray(), scale: size.x },
    /** Position of each joint in its parent, in metres of the model. */
    offset: new Float32Array(COUNT * 3),
    /** Rotation of each joint in the bind pose, which faces +Z. */
    bind: new Float32Array(COUNT * 4),
    soles: pack.soles,
    local: newPose(),
    /** Rotations and positions of the joints in model space. */
    q: new Float32Array(COUNT * 4),
    p: new Float32Array(COUNT * 3),
  };
  list.forEach((bone, j) => {
    if (j) at.copy(bone.position).multiplyScalar(size.x);
    else at.set(0, 0, 0);
    at.toArray(rig.offset, j * 3);
    matrix.copy(skeleton.boneInverses[skeleton.bones.indexOf(bone)]).invert();
    turn.setFromRotationMatrix(matrix.extractRotation(matrix));
    turn.toArray(rig.bind, j * 4);
  });
  const length = (j) => Math.hypot(...rig.offset.subarray(j * 3, j * 3 + 3));
  rig.leg = [length(J.calfL), length(J.footL)];
  return rig;
}

/** Place one joint of `q` and `p` from its parent and its local rotation. */
export function placeJoint(rig, pose, j, q = rig.q, p = rig.p) {
  const { base, offset } = rig;
  if (j === 0) {
    spin(
      p,
      0,
      base.q,
      0,
      pose[ROOT] * base.scale,
      pose[ROOT + 1] * base.scale,
      pose[ROOT + 2] * base.scale,
      base.p,
    );
    mul(q, 0, base.q, 0, pose, 0);
    return;
  }
  const up = rig.parent[j],
    k = j * 3;
  spin(p, k, q, up * 4, offset[k], offset[k + 1], offset[k + 2], p, up * 3);
  mul(q, j * 4, q, up * 4, pose, j * 4);
}

/** Hand the posed joints over to the bones. */
export function writeBones(rig) {
  const { bones, parent, q, p, base, local } = rig;
  unmul(local, 0, base.q, 0, q, 0);
  for (let j = 1; j < COUNT; j++)
    unmul(local, j * 4, q, parent[j] * 4, q, j * 4);
  const [x, y, z, w] = base.q;
  small[0] = -x;
  small[1] = -y;
  small[2] = -z;
  small[3] = w;
  spin(
    local,
    ROOT,
    small,
    0,
    p[0] - base.p[0],
    p[1] - base.p[1],
    p[2] - base.p[2],
  );
  for (let k = ROOT; k < SIZE; k++) local[k] /= base.scale;
  writePose(bones, local);
}

/** Hand a pose of local rotations straight to the bones. */
export function writePose(bones, pose) {
  for (let j = 0; j < COUNT; j++) bones[j].quaternion.fromArray(pose, j * 4);
  bones[0].position.fromArray(pose, ROOT);
}

const along = new Float32Array(3);
/** Move the whole pose over the floor, in metres of the model. */
export function shiftRoot({ base }, pose, x, z) {
  small[0] = -base.q[0];
  small[1] = -base.q[1];
  small[2] = -base.q[2];
  small[3] = base.q[3];
  spin(along, 0, small, 0, x / base.scale, 0, z / base.scale);
  for (let k = 0; k < 3; k++) pose[ROOT + k] += along[k];
}
