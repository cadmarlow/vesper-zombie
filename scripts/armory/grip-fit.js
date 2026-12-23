// Grip fitting for the armory lab: closes the gloved hands on a weapon the way
// a hand does. The wrist and every joint move together until the finger pads
// rest on the surface, nothing passes through it and the hand stays close to
// a natural pose. Offline: the results are baked into src/armory/catalog.js.
//   lab.fit.report()                  depth and contact of each segment
//   lab.fit.grasp("right", spec)      solve a rest grip (see grasp below)
import * as T from "three";

const CELL = 0.01;
const FINGERS = { index: 1, middle: 2, ring: 3, pinky: 4 };
const SEGMENTS = {
  1: ["1", "11", "12"],
  2: ["2", "21", "22"],
  3: ["3", "31", "32"],
  4: ["4", "41", "42"],
};
// Thumb: [opposition, abduction, MCP flexion, IP flexion] ranges.
const RANGE = {
  thumb: [
    [-0.6, 1.5],
    [-0.9, 0.9],
    [-0.25, 1.1],
    [-0.35, 1.3],
  ],
  finger: [
    [-0.25, 1.6],
    [0, 1.85],
    [-0.1, 1.2],
  ],
};
// Distances beyond this are not told apart.
const REACH = 0.02;
const DIGITS = ["index", "middle", "ring", "pinky", "thumb"];

const a = new T.Vector3(),
  b = new T.Vector3(),
  c = new T.Vector3(),
  p = new T.Vector3(),
  q = new T.Vector3();

/** Closest point on triangle abc to p (Ericson, Real-Time Collision Detection). */
const ab = new T.Vector3(),
  ac = new T.Vector3(),
  ap = new T.Vector3(),
  bp = new T.Vector3(),
  cp = new T.Vector3(),
  bc = new T.Vector3();
function closest(p, a, b, c, out) {
  ab.subVectors(b, a);
  ac.subVectors(c, a);
  ap.subVectors(p, a);
  const d1 = ab.dot(ap),
    d2 = ac.dot(ap);
  if (d1 <= 0 && d2 <= 0) return out.copy(a);
  bp.subVectors(p, b);
  const d3 = ab.dot(bp),
    d4 = ac.dot(bp);
  if (d3 >= 0 && d4 <= d3) return out.copy(b);
  const vc = d1 * d4 - d3 * d2;
  if (vc <= 0 && d1 >= 0 && d3 <= 0)
    return out.copy(a).addScaledVector(ab, d1 / (d1 - d3));
  cp.subVectors(p, c);
  const d5 = ab.dot(cp),
    d6 = ac.dot(cp);
  if (d6 >= 0 && d5 <= d6) return out.copy(c);
  const vb = d5 * d2 - d1 * d6;
  if (vb <= 0 && d2 >= 0 && d6 <= 0)
    return out.copy(a).addScaledVector(ac, d2 / (d2 - d6));
  const va = d3 * d6 - d5 * d4;
  if (va <= 0 && d4 - d3 >= 0 && d5 - d6 >= 0)
    return out
      .copy(b)
      .addScaledVector(bc.subVectors(c, b), (d4 - d3) / (d4 - d3 + (d5 - d6)));
  const denom = 1 / (va + vb + vc);
  return out
    .copy(a)
    .addScaledVector(ab, vb * denom)
    .addScaledVector(ac, vc * denom);
}

const cellKey = (x, y, z) => ((x + 512) * 1024 + (y + 512)) * 1024 + (z + 512);

/** Triangles of some meshes in the frame of `space`, hashed on a grid. */
export class Collider {
  constructor(meshes, space) {
    this.tris = [];
    this.grid = new Map();
    this.stamp = [];
    this.query = 0;
    const inv = new T.Matrix4().copy(space.matrixWorld).invert();
    for (const mesh of meshes) {
      const m = new T.Matrix4().multiplyMatrices(inv, mesh.matrixWorld);
      const g = mesh.geometry;
      const index = g.index;
      const count = index ? index.count : g.attributes.position.count;
      const v = (i) => {
        const k = index ? index.getX(i) : i;
        const out = new T.Vector3();
        if (mesh.isSkinnedMesh) mesh.getVertexPosition(k, out);
        else out.fromBufferAttribute(g.attributes.position, k);
        return out.applyMatrix4(m);
      };
      for (let i = 0; i < count; i += 3) this.add(v(i), v(i + 1), v(i + 2));
    }
  }
  add(a, b, c) {
    const n = b.clone().sub(a).cross(c.clone().sub(a));
    if (n.lengthSq() < 1e-14) return;
    const tri = { a, b, c, n: n.normalize() };
    const id = this.tris.push(tri) - 1;
    this.stamp.push(0);
    const min = a.clone().min(b).min(c),
      max = a.clone().max(b).max(c);
    for (let x = Math.floor(min.x / CELL); x <= Math.floor(max.x / CELL); x++)
      for (let y = Math.floor(min.y / CELL); y <= Math.floor(max.y / CELL); y++)
        for (
          let z = Math.floor(min.z / CELL);
          z <= Math.floor(max.z / CELL);
          z++
        ) {
          const key = cellKey(x, y, z);
          let list = this.grid.get(key);
          if (!list) this.grid.set(key, (list = []));
          list.push(id);
        }
  }
  /** Signed distance to the nearest surface within `reach` (negative inside). */
  distance(point, reach = 0.02) {
    const cx = Math.floor(point.x / CELL),
      cy = Math.floor(point.y / CELL),
      cz = Math.floor(point.z / CELL);
    const query = ++this.query;
    const found = { best: Infinity, sign: 1 };
    const scan = (r, shell) => {
      for (let x = cx - r; x <= cx + r; x++)
        for (let y = cy - r; y <= cy + r; y++)
          for (let z = cz - r; z <= cz + r; z++) {
            if (
              shell &&
              Math.max(Math.abs(x - cx), Math.abs(y - cy), Math.abs(z - cz)) < r
            )
              continue;
            const list = this.grid.get(cellKey(x, y, z));
            if (!list) continue;
            for (const id of list) {
              if (this.stamp[id] === query) continue;
              this.stamp[id] = query;
              const t = this.tris[id];
              closest(point, t.a, t.b, t.c, q);
              const d = q.distanceTo(point);
              // At an edge several faces tie: the one facing the point decides.
              const facing = p.copy(point).sub(q).dot(t.n);
              if (d < found.best - 1e-6) {
                found.best = d;
                found.sign = facing >= 0 ? 1 : -1;
              } else if (
                d < found.best + 1e-6 &&
                Math.abs(facing) > 1e-9 &&
                facing >= 0
              )
                found.sign = 1;
            }
          }
    };
    // Rings of cells outward: a face beyond ring r is at least r cells away.
    const rings = Math.ceil(reach / CELL);
    for (let r = 1; r <= rings; r++) {
      scan(r, r > 1);
      if (found.best <= (r - 0) * CELL * 0.999 && found.best <= reach) break;
    }
    // Farther than the reach, the nearest face in the cells says nothing.
    return found.best > reach ? Infinity : found.best * found.sign;
  }
}

/**
 * Distance to a solid on a grid, negative inside. Space that cannot be
 * reached from outside (magazine well, bore) counts as inside: a finger that
 * went through a wall would otherwise feel free behind it.
 */
class Field {
  constructor(collider, centre, half, step = 0.0025, hollow = true) {
    this.step = step;
    this.low = centre.clone().subScalar(half);
    const n = (this.n = Math.ceil((2 * half) / step) + 1);
    const d = (this.d = new Float32Array(n * n * n).fill(REACH));
    const point = new T.Vector3();
    const busy = new Map();
    const cell = (v) => Math.floor(v / CELL);
    const near = (x, y, z) => {
      const key = cellKey(x, y, z);
      if (!busy.has(key)) {
        let found = false;
        for (let i = -1; i < 2 && !found; i++)
          for (let j = -1; j < 2 && !found; j++)
            for (let k = -1; k < 2 && !found; k++)
              found = collider.grid.has(cellKey(x + i, y + j, z + k));
        busy.set(key, found);
      }
      return busy.get(key);
    };
    for (let i = 0; i < n; i++)
      for (let j = 0; j < n; j++)
        for (let k = 0; k < n; k++) {
          point.set(i, j, k).multiplyScalar(step).add(this.low);
          if (!near(cell(point.x), cell(point.y), cell(point.z))) continue;
          const v = collider.distance(point, REACH);
          if (v !== Infinity) d[(i * n + j) * n + k] = v;
        }
    if (hollow) this.fill();
  }
  fill() {
    const { n, d, step } = this;
    const side = [n * n, n, 1];
    const open = new Uint8Array(d.length);
    const stack = [];
    const enter = (i) => {
      if (open[i] || d[i] <= step / 2) return;
      open[i] = 1;
      stack.push(i);
    };
    const edge = (i) => {
      const c = [Math.floor(i / side[0]), Math.floor(i / n) % n, i % n];
      return c;
    };
    for (let i = 0; i < d.length; i++)
      if (edge(i).some((v) => v === 0 || v === n - 1)) enter(i);
    while (stack.length) {
      const i = stack.pop(),
        c = edge(i);
      for (let a = 0; a < 3; a++) {
        if (c[a] > 0) enter(i - side[a]);
        if (c[a] < n - 1) enter(i + side[a]);
      }
    }
    // Nodes next to the open air keep their exact distance; depth grows from
    // them, in two sweeps.
    const deep = new Float32Array(d.length).fill(-1);
    for (let i = 0; i < d.length; i++) {
      if (open[i]) deep[i] = d[i];
      else {
        const c = edge(i);
        const shore = side.some(
          (s, a) => (c[a] > 0 && open[i - s]) || (c[a] < n - 1 && open[i + s]),
        );
        if (shore) deep[i] = d[i];
      }
    }
    const ways = [];
    for (let x = -1; x < 2; x++)
      for (let y = -1; y < 2; y++)
        for (let z = -1; z < 2; z++) {
          const o = x * side[0] + y * side[1] + z;
          if (o < 0) ways.push([o, x, y, z, Math.hypot(x, y, z) * step]);
        }
    for (const sweep of [1, -1])
      for (let t = 0; t < d.length; t++) {
        const i = sweep > 0 ? t : d.length - 1 - t;
        if (open[i]) continue;
        const c = edge(i);
        for (const [o, x, y, z, far] of ways) {
          const q = [c[0] + x * sweep, c[1] + y * sweep, c[2] + z * sweep];
          if (q.some((v) => v < 0 || v >= n)) continue;
          const v = deep[i + o * sweep];
          if (v > -1) deep[i] = Math.max(deep[i], v - far);
        }
      }
    this.d = deep;
  }
  at(v) {
    const { n, d, step, low } = this;
    const x = (v.x - low.x) / step,
      y = (v.y - low.y) / step,
      z = (v.z - low.z) / step;
    const i = Math.floor(x),
      j = Math.floor(y),
      k = Math.floor(z);
    if (i < 0 || j < 0 || k < 0 || i > n - 2 || j > n - 2 || k > n - 2)
      return REACH;
    const f = x - i,
      g = y - j,
      h = z - k,
      o = (i * n + j) * n + k;
    const line = (o) => d[o] + (d[o + 1] - d[o]) * h;
    const face = (o) => line(o) + (line(o + n) - line(o)) * g;
    return face(o) + (face(o + n * n) - face(o)) * f;
  }
}

/** Small seeded generator: a fit gives the same grip twice. */
function normal(seed) {
  const next = () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  return () =>
    Math.sqrt(-2 * Math.log(1 - next())) * Math.cos(2 * Math.PI * next());
}

/** Matrix adaptation evolution strategy (Beyer and Sendhoff 2017). */
function evolve(energy, start, { generations, seed, sigma = 1 }) {
  const N = start.length,
    random = normal(seed);
  const count = 2 * (4 + Math.floor(3 * Math.log(N))),
    parents = count / 2;
  let w = Array.from(
    { length: parents },
    (_, i) => Math.log(parents + 0.5) - Math.log(i + 1),
  );
  const total = w.reduce((s, v) => s + v);
  w = w.map((v) => v / total);
  const mass = 1 / w.reduce((s, v) => s + v * v, 0);
  const cs = (mass + 2) / (N + mass + 5),
    c1 = 2 / ((N + 1.3) ** 2 + mass),
    cm = Math.min(1 - c1, (2 * (mass - 2 + 1 / mass)) / ((N + 2) ** 2 + mass)),
    ds = 1 + cs + 2 * Math.max(0, Math.sqrt((mass - 1) / (N + 1)) - 1),
    norm = Math.sqrt(N) * (1 - 1 / (4 * N) + 1 / (21 * N * N));
  let y = start.slice(),
    path = new Array(N).fill(0),
    M = start.map((_, i) => start.map((_, j) => +(i === j)));
  const best = { x: start.slice(), value: energy(start) };
  const times = (v) => M.map((row) => row.reduce((s, m, j) => s + m * v[j], 0));
  for (let t = 0; t < generations; t++) {
    const brood = Array.from({ length: count }, () => {
      const z = start.map(random),
        d = times(z),
        x = y.map((v, i) => v + sigma * d[i]);
      return { z, d, x, value: energy(x) };
    }).sort((a, b) => a.value - b.value);
    if (brood[0].value < best.value)
      Object.assign(best, { x: brood[0].x, value: brood[0].value });
    const mean = (key) =>
      start.map((_, i) => w.reduce((s, v, k) => s + v * brood[k][key][i], 0));
    const md = mean("d"),
      mz = mean("z");
    y = y.map((v, i) => v + sigma * md[i]);
    path = path.map(
      (v, i) => (1 - cs) * v + Math.sqrt(mass * cs * (2 - cs)) * mz[i],
    );
    const ms = times(path);
    M = M.map((row, i) =>
      row.map(
        (m, j) =>
          m * (1 - c1 / 2 - cm / 2) +
          (c1 / 2) * ms[i] * path[j] +
          (cm / 2) *
            w.reduce((s, v, k) => s + v * brood[k].d[i] * brood[k].z[j], 0),
      ),
    );
    sigma *= Math.exp((cs / ds) * (Math.hypot(...path) / norm - 1));
  }
  return best;
}

export function createFitter(lab) {
  const vm = lab.vm;
  const arms = vm.arms;
  const S = { right: "R", left: "L" };
  // One skinned mesh per arm: vertices by bone, and the pad of each segment
  // (the side that touches what the hand holds).
  const skins = {};
  arms.body.traverse((o) => {
    if (!o.isSkinnedMesh) return;
    const side = o.name.endsWith("R") ? "right" : "left";
    const { position, normal, skinIndex, skinWeight } = o.geometry.attributes;
    const bones = o.skeleton.bones;
    const skin = (skins[side] = {
      mesh: o,
      bones,
      position,
      skinIndex,
      skinWeight,
      matrices: bones.map(() => new T.Matrix4()),
      parts: {},
      pads: {},
    });
    const inverse = o.skeleton.boneInverses;
    const n = new T.Vector3();
    for (let i = 0; i < position.count; i++) {
      let bone = -1,
        most = 0;
      for (let k = 0; k < 4; k++)
        if (skinWeight.getComponent(i, k) > most) {
          most = skinWeight.getComponent(i, k);
          bone = skinIndex.getComponent(i, k);
        }
      const name = bones[bone]?.name.replace(`Bip01_${S[side]}_`, "");
      if (name !== "Hand" && !name?.startsWith("Finger")) continue;
      (skin.parts[name] ||= []).push(i);
      const joint = arms.sides[side].fingers[name.slice(6)];
      const palm = joint?.palm || arms.sides[side].handFrame.n;
      n.fromBufferAttribute(normal, i)
        .transformDirection(o.bindMatrix)
        .transformDirection(inverse[bone]);
      if (n.dot(palm) > 0.72) (skin.pads[name] ||= []).push(i);
    }
    skin.all = Object.values(skin.parts).flat();
  });
  const bone = (part) => {
    if (part === "palm") return "Hand";
    const k = +part.slice(-1),
      digit = part.slice(0, -1);
    return (
      "Finger" +
      (digit === "thumb" ? ["0", "01", "02"] : SEGMENTS[FINGERS[digit]])[k]
    );
  };

  const inv = new T.Matrix4(),
    km = new T.Matrix4(),
    rest = new T.Vector3(),
    moved = new T.Vector3();
  /** Skinned vertices of one hand in the weapon frame. */
  function refresh(side) {
    vm.weapon.updateMatrixWorld(true);
    inv.copy(vm.weapon.matrixWorld).invert();
    const { mesh, bones, matrices } = skins[side];
    km.copy(inv).multiply(mesh.matrixWorld).multiply(mesh.bindMatrixInverse);
    bones.forEach((b, i) =>
      matrices[i]
        .copy(km)
        .multiply(b.matrixWorld)
        .multiply(mesh.skeleton.boneInverses[i])
        .multiply(mesh.bindMatrix),
    );
  }
  function vertex(side, i, out) {
    const { position, skinIndex, skinWeight, matrices } = skins[side];
    rest.fromBufferAttribute(position, i);
    out.set(0, 0, 0);
    for (let k = 0; k < 4; k++) {
      const w = skinWeight.getComponent(i, k);
      if (w)
        out.addScaledVector(
          moved.copy(rest).applyMatrix4(matrices[skinIndex.getComponent(i, k)]),
          w,
        );
    }
    return out;
  }
  function settle() {
    vm.update({ ...lab.state, dt: 1e-4, time: lab.time });
    arms.root.updateMatrixWorld(true);
  }

  let weaponMemo = {};
  function weaponCollider() {
    if (weaponMemo.weapon !== vm.weapon) {
      const meshes = [];
      vm.weapon.traverseVisible((o) => {
        if (!o.isMesh || o.isSprite) return;
        const m = Array.isArray(o.material) ? o.material[0] : o.material;
        if (m?.blending !== T.AdditiveBlending && !m?.transparent)
          meshes.push(o);
      });
      vm.weapon.updateMatrixWorld(true);
      weaponMemo = { weapon: vm.weapon, col: new Collider(meshes, vm.weapon) };
    }
    return weaponMemo.col;
  }
  /** The glove of one hand as a solid, in its current pose. */
  function handCollider(side) {
    refresh(side);
    const { mesh, all } = skins[side],
      keep = new Set(all),
      { index } = mesh.geometry,
      col = new Collider([], vm.weapon);
    for (let t = 0; t < index.count; t += 3) {
      const corners = [0, 1, 2].map((k) => index.getX(t + k));
      if (corners.every((i) => keep.has(i)))
        col.add(...corners.map((i) => vertex(side, i, new T.Vector3())));
    }
    return col;
  }
  /** What a hand can touch: the weapon and, for the support hand, the other. */
  function solid(side, others = side === "left") {
    settle();
    const centre = new T.Vector3().fromArray(vm.rig.grips[side].knuckle);
    const space = vm.rig.grips[side].space;
    const part = space && vm.weapon.userData.armory.parts[space];
    if (part) {
      vm.weapon.updateMatrixWorld(true);
      vm.weapon.worldToLocal(part.localToWorld(centre));
    }
    const fields = [new Field(weaponCollider(), centre, 0.1)];
    if (others)
      fields.push(
        new Field(
          handCollider(side === "left" ? "right" : "left"),
          centre,
          0.1,
          0.0025,
          false,
        ),
      );
    return (v) => Math.min(...fields.map((f) => f.at(v)));
  }

  const p0 = new T.Vector3(),
    p1 = new T.Vector3();
  /** Joints of a digit in the weapon frame, the finger tip included. */
  function chain(side, digit) {
    const joints = [0, 1, 2].map((k) =>
      arms.bones[`Bip01_${S[side]}_${bone(digit + k)}`]
        .getWorldPosition(new T.Vector3())
        .applyMatrix4(inv),
    );
    joints.push(
      joints[2].clone().multiplyScalar(1.8).addScaledVector(joints[1], -0.8),
    );
    return joints;
  }
  /** Shortest distance between two segments. */
  function between(a, b, c, d) {
    let best = Infinity;
    for (let i = 0; i <= 4; i++)
      for (let j = 0; j <= 4; j++) {
        p0.lerpVectors(a, b, i / 4);
        p1.lerpVectors(c, d, j / 4);
        best = Math.min(best, p0.distanceTo(p1));
      }
    return best;
  }

  return {
    /** [deepest point (mm, negative inside), vertices in contact] by segment. */
    report() {
      const out = {};
      for (const side of ["right", "left"]) {
        const far = solid(side);
        refresh(side);
        const { parts } = skins[side];
        for (const name of [
          "palm",
          ...DIGITS.flatMap((d) => [0, 1, 2].map((k) => d + k)),
        ]) {
          const d = parts[bone(name)].map((i) => far(vertex(side, i, p0)));
          out[`${side}.${name}`] = [
            +(Math.min(...d) * 1000).toFixed(1),
            d.filter((v) => v < 0.002).length,
          ];
        }
      }
      return out;
    },
    /**
     * Solve the rest grip of one hand. The spec holds
     *   start: { knuckle, forward, lateral } (default: the catalogue)
     *   pose: the natural pose, where the joints would like to stay
     *   contacts: { segment: weight }, pads that must rest on something
     *   anchors: [{ pad | joint, at: [x, y, z], weight }] in the weapon frame,
     *     the weight being a number or one per axis
     *   hold: list of digits that do not move
     *   loose: how far the hand may move and turn, 1 is about 1 cm and 10°
     *   stiff: how much it resists turning
     */
    grasp(
      side,
      {
        start = {},
        pose,
        contacts = {},
        anchors = [],
        hold = [],
        loose = 1,
        stiff = 2.5,
        skin = 0.001,
        generations = 260,
        seeds = [1, 2],
      },
    ) {
      const grip = vm.rig.grips[side];
      Object.assign(grip, start);
      const natural = JSON.parse(JSON.stringify(pose || grip.pose));
      const f0 = new T.Vector3().fromArray(grip.forward).normalize();
      const l0 = new T.Vector3().fromArray(grip.lateral);
      l0.addScaledVector(f0, -l0.dot(f0)).normalize();
      const k0 = grip.knuckle.slice();
      const far = solid(side);
      const { all, parts, pads } = skins[side];
      const digits = DIGITS.filter((d) => !hold.includes(d));
      const slots = digits.flatMap((d) => natural[d].map((_, j) => [d, j]));
      const e = new T.Euler(),
        q = new T.Quaternion();
      const MOVE = 0.004 * loose,
        TURN = 0.07 * loose,
        BEND = 0.12;
      const read = (x) => {
        q.setFromEuler(e.set(x[3] * TURN, x[4] * TURN, x[5] * TURN));
        const out = JSON.parse(JSON.stringify(natural));
        let over = 0;
        slots.forEach(([d, j], i) => {
          const [lo, hi] = RANGE[d === "thumb" ? d : "finger"][j];
          const v = natural[d][j] + x[6 + i] * BEND;
          out[d][j] = Math.max(lo, Math.min(hi, v));
          over += ((v - out[d][j]) / BEND) ** 2;
        });
        return {
          over,
          knuckle: k0.map((v, i) => v + x[i] * MOVE),
          forward: f0.clone().applyQuaternion(q).toArray(),
          lateral: l0.clone().applyQuaternion(q).toArray(),
          pose: out,
        };
      };
      const near = new Float32Array(skins[side].position.count);
      const terms = {};
      const energy = (x) => {
        const { over, ...grasp } = read(x);
        Object.assign(grip, grasp);
        settle();
        refresh(side);
        let push = 0;
        for (const i of all) {
          const d = (near[i] = far(vertex(side, i, p0)));
          if (d < -skin) push += ((d + skin) * 1000) ** 2;
        }
        let gap = 0;
        for (const [name, weight] of Object.entries(contacts)) {
          const list = (pads[bone(name)] || parts[bone(name)])
            .map((i) => near[i])
            .sort((a, b) => a - b)
            .slice(0, 6);
          const mean = list.reduce((s, v) => s + v, 0) / list.length;
          gap += weight * (Math.max(0, mean) * 1000) ** 2;
        }
        let pull = 0;
        for (const { pad, joint, at, weight = 1 } of anchors) {
          const c = new T.Vector3();
          if (pad) {
            const list = pads[bone(pad)];
            for (const i of list) c.add(vertex(side, i, p0));
            c.divideScalar(list.length);
          } else
            arms.bones[`Bip01_${S[side]}_${bone(joint)}`]
              .getWorldPosition(c)
              .applyMatrix4(inv);
          at.forEach((v, i) => {
            const w = Array.isArray(weight) ? weight[i] : weight;
            pull += w * ((c.getComponent(i) - v) * 1000) ** 2;
          });
        }
        // Digits do not pass through each other.
        let cross = 0;
        const chains = DIGITS.map((d) => chain(side, d));
        for (let a = 0; a < 5; a++)
          for (let b = a + 1; b < 5; b++) {
            if (b < 4 && b > a + 1) continue;
            const least = b === 4 ? 0.0165 : 0.0145;
            for (let i = 1; i < 3; i++)
              for (let j = 1; j < 3; j++) {
                const d = between(
                  chains[a][i],
                  chains[a][i + 1],
                  chains[b][j],
                  chains[b][j + 1],
                );
                if (d < least) cross += ((least - d) * 1000) ** 2;
              }
          }
        let strain = 0;
        for (let i = 0; i < x.length; i++)
          strain += x[i] * x[i] * (i < 3 ? 0.35 : i < 6 ? stiff : 1);
        // Neighbours bend alike.
        const bends = ["middle", "ring", "pinky"].map((d) => grasp.pose[d]);
        for (let i = 0; i < 2; i++)
          for (let j = 0; j < 3; j++)
            strain += ((bends[i][j] - bends[i + 1][j]) / 0.3) ** 2;
        Object.assign(terms, { push, gap, pull, cross, strain, over });
        return 2 * push + 2 * gap + pull + 3 * cross + strain + 20 * over;
      };
      let best = null;
      const zero = new Array(6 + slots.length).fill(0);
      for (const seed of seeds) {
        const found = evolve(energy, zero, { generations, seed });
        if (!best || found.value < best.value) best = found;
      }
      const value = energy(best.x);
      const round = (v, n) => v.map((c) => +c.toFixed(n));
      return {
        knuckle: round(grip.knuckle, 4),
        forward: round(grip.forward, 4),
        lateral: round(grip.lateral, 4),
        pose: Object.fromEntries(
          Object.entries(grip.pose).map(([d, v]) => [
            d,
            Array.isArray(v) ? round(v, 2) : v,
          ]),
        ),
        energy: +value.toFixed(1),
        terms: Object.fromEntries(
          Object.entries(terms).map(([k, v]) => [k, +v.toFixed(1)]),
        ),
      };
    },
  };
}
