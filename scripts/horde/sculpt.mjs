// What death does to the shape of a body: flesh sinks between the bones, lips
// draw back, eyes fall into their sockets; or gas swells everything. All
// offsets are functions of the bind position alone, so that seams, eyelids and
// every level of detail move together.
import { createNoise, smoothstep, clamp01, mix } from "./noise.mjs";
import {
  add,
  carryNormals,
  cross,
  distance,
  dot,
  normalize,
  smoothNormals,
  sub,
} from "./geometry.mjs";

export const BODY = 0,
  SKIN = 1,
  EYE_L = 2,
  EYE_R = 3,
  MOUTH = 4,
  // Several of each: helmets, belts; open wounds.
  GEAR = 8,
  FLESH = 32;
const MM = 0.001;

// Offsets from the nose of an average face, for avatars without a facial rig.
const FACE = {
  MUpperLip: [0, -0.0353, -0.0091],
  MMiddleEyebrow: [0, 0.0428, -0.0155],
  LMouthCorner: [0.0277, -0.0435, -0.0216],
  RMouthCorner: [-0.0277, -0.0435, -0.0216],
  LCheek: [0.0414, 0.0015, -0.0255],
  RCheek: [-0.0414, 0.0015, -0.0255],
  LMasseter: [0.0572, -0.034, -0.0504],
  RMasseter: [-0.0572, -0.034, -0.0504],
};

/** Named points of one body, metres, bind pose, +Z forward, +X its left. */
export function anatomy(landmarks, joints) {
  const l = { ...landmarks };
  for (const [name, offset] of Object.entries(FACE))
    l[name] ??= add(l.nose, offset);
  const side = (s) => {
    const k = s > 0 ? "L" : "R",
      eye = s > 0 ? l.eyeL : l.eyeR;
    const corner = l[`${k}MouthCorner`],
      cheek = l[`${k}Cheek`],
      masseter = l[`${k}Masseter`];
    return {
      s,
      eye,
      corner,
      cheek,
      masseter,
      hollow: [0, 1, 2].map(
        (i) => masseter[i] * 0.52 + corner[i] * 0.2 + cheek[i] * 0.28,
      ),
      temple: add(eye, [0.033 * s, 0.024, -0.034]),
      mastoid: add(eye, [0.026 * s, -0.056, -0.098]),
      hand: joints[`${k} Hand`],
      forearm: joints[`${k} Forearm`],
      arm: joints[`${k} UpperArm`],
      thigh: joints[`${k} Thigh`],
      calf: joints[`${k} Calf`],
      foot: joints[`${k} Foot`],
      toe: joints[`${k} Toe0`],
    };
  };
  return {
    left: side(1),
    right: side(-1),
    sides: [side(1), side(-1)],
    nose: l.nose,
    mouth: [0, (l.mouth[1] + l.MUpperLip[1]) / 2, l.mouth[2]],
    upperLip: l.MUpperLip,
    lowerLip: l.mouth,
    brow: l.MMiddleEyebrow,
    chin: [0, l.mouth[1] - 0.034, l.mouth[2] - 0.006],
    jaw: l.jaw,
    neck: joints.Neck,
    head: joints.Head,
    chest: joints.Spine2,
    waist: joints.Spine1,
    pelvis: joints.Pelvis,
    unit: distance(l.eyeL, l.eyeR) / 0.0638,
  };
}

/** Weight 1 at the centre of an ellipsoid, 0 on its surface. */
export function lobe(p, c, r) {
  const x = (p[0] - c[0]) / r[0],
    y = (p[1] - c[1]) / r[1],
    z = (p[2] - c[2]) / r[2];
  const d = 1 - (x * x + y * y + z * z);
  return d > 0 ? d * d : 0;
}

/** Nearest point of a segment: { t, d, foot }. */
export function onSegment(p, a, b) {
  const ab = sub(b, a);
  const t = clamp01(dot(sub(p, a), ab) / Math.max(dot(ab, ab), 1e-9));
  const foot = add(a, ab, t);
  return { t, foot, d: distance(p, foot) };
}

const EXPRESSIONS = {
  // Lips drawn back from the teeth, nose wrinkled.
  snarl: {
    MUPPERLIP: [0, 3.6, -0.6],
    UPPERLIP: [0.8, 4.2, -0.8],
    CANINUS: [0.6, 3, 0.6],
    MOUTHCORNER: [2.2, 1.2, -2.4],
    MBOTTOMLIP: [0, -4.2, -0.8],
    MOUTHBOTTOM: [0.6, -4.2, -0.9],
    CHEEK: [0.4, 1.6, 0.4],
    INNEREYEBROW: [-1, -2.2, 0.6],
    MMIDDLEEYEBROW: [0, -1.8, 0.6],
    OUTEREYEBROW: [0, 0.8, 0],
    EYEBLINKTOP: [0, -0.8, 0],
  },
  // The muscles have let go: everything hangs.
  slack: {
    MUPPERLIP: [0, 0.8, -0.8],
    UPPERLIP: [0, 0.4, -0.8],
    MOUTHCORNER: [-1, -3.6, -1],
    MBOTTOMLIP: [0, -5.2, 0.2],
    MOUTHBOTTOM: [0.4, -5, 0],
    CHEEK: [0, -2.4, -1.2],
    INNEREYEBROW: [0, 1.6, 0],
    OUTEREYEBROW: [0, -2.4, 0],
    EYEBLINKTOP: [0, -3, 0.2],
    EYEBLINKBOTTOM: [0, -1.2, 0],
  },
  // Frozen in the last scream.
  agony: {
    MUPPERLIP: [0, 2.6, -0.4],
    UPPERLIP: [1.4, 3, -0.6],
    CANINUS: [1, 2.2, 0.4],
    MOUTHCORNER: [3.4, -1.6, -2.2],
    MBOTTOMLIP: [0, -4.6, -0.4],
    MOUTHBOTTOM: [1.2, -4.8, -0.6],
    CHEEK: [0.6, 1.2, 0.2],
    INNEREYEBROW: [-1.2, 3, 0.8],
    MMIDDLEEYEBROW: [0, 1.6, 0.6],
    OUTEREYEBROW: [0, -1.6, 0],
    EYEBLINKTOP: [0, 0.8, -0.2],
    EYEBLINKBOTTOM: [0, 0.6, 0],
  },
  // Dried out: the lips have shrunk from the gums.
  mummified: {
    MUPPERLIP: [0, 5.6, -1.4],
    UPPERLIP: [1, 5.8, -1.6],
    CANINUS: [0.4, 2.6, -0.8],
    MOUTHCORNER: [3.6, 0.6, -4],
    MBOTTOMLIP: [0, -6, -1.6],
    MOUTHBOTTOM: [0.8, -6, -1.8],
    CHEEK: [-0.4, 0, -1.4],
    INNEREYEBROW: [0, 0.6, -0.6],
    EYEBLINKTOP: [0, 0.4, -0.6],
    EYEBLINKBOTTOM: [0, -0.6, -0.6],
  },
};

/** Move the face with the weights of the avatar's own facial rig. */
function express(mesh, style) {
  const spec = {};
  for (const [name, k] of Object.entries(style.expression)) {
    for (const [bone, offset] of Object.entries(EXPRESSIONS[name]))
      spec[bone] = add(spec[bone] || [0, 0, 0], offset, k);
  }
  // One half of a dead face never matches the other.
  const lazy = style.lopsided;
  const moves = [];
  for (const [bone, o] of Object.entries(spec)) {
    if (
      bone.startsWith("M") &&
      bone !== "MOUTHCORNER" &&
      bone !== "MOUTHBOTTOM"
    ) {
      if (mesh.face[bone]) moves.push([mesh.face[bone], o]);
      continue;
    }
    for (const [prefix, s] of [
      ["L", 1],
      ["R", -1],
    ]) {
      const weights = mesh.face[prefix + bone];
      if (!weights) continue;
      const k = 1 - Math.max(0, lazy * s) * 0.65;
      const droop =
        Math.max(0, lazy * s) *
        (/MOUTH|CHEEK|BLINKTOP|BROW/.test(bone) ? 2.6 : 0);
      moves.push([weights, [o[0] * s * k, o[1] * k - droop, o[2] * k]]);
    }
  }
  const p = mesh.positions;
  for (const [weights, o] of moves)
    for (let i = 0; i < weights.length; i++)
      if (weights[i] > 0)
        for (let k = 0; k < 3; k++) p[i * 3 + k] += o[k] * weights[i] * MM;
}

/**
 * Deform a body in place. `style`: gaunt, orbits, neck, wasted (limbs), bloat
 * (belly), puffy (face), lopsided (-1..1), lumps, expression {name: amount}.
 */
export function sculpt(mesh, at, style) {
  const before = smoothNormals(mesh);
  const u = at.unit;
  const N = createNoise(style.seed + 900);
  const mm = MM * u;
  if (Object.keys(mesh.face).length) express(mesh, style);

  // Tendons run from behind the ear to the notch between the collar bones.
  const notch = [0, at.neck[1] - 0.05, at.neck[2] + 0.072];
  const front = (y) => at.neck[2] + 0.062 + (y - at.neck[1]) * 0.12;
  const move = (p, part, i) => {
    const q = [...p];
    const push = (dir, k) => {
      for (let c = 0; c < 3; c++) q[c] += dir[c] * k;
    };
    const head = part === SKIN || part === EYE_L || part === EYE_R;
    if (head || part === MOUTH) {
      for (const f of at.sides) {
        const s = f.s;
        if (p[0] * s < -0.012) continue;
        const uneven = 1 + style.lopsided * s * 0.28;
        if (part === SKIN) {
          const g = (style.gaunt - style.puffy * 1.1) * uneven;
          push(
            [-0.86 * s, 0.05, -0.42],
            lobe(p, f.hollow, [0.03 * u, 0.031 * u, 0.04 * u]) * g * 9.5 * mm,
          );
          push(
            [-s, 0, -0.1],
            lobe(p, f.temple, [0.026 * u, 0.034 * u, 0.034 * u]) * g * 6.5 * mm,
          );
          // The cheekbone and the brow keep their place and now stand out.
          push(
            [0.6 * s, 0.1, 0.55],
            lobe(p, add(f.cheek, [0.014 * s, 0.007, -0.012]), [
              0.021 * u,
              0.012 * u,
              0.026 * u,
            ]) *
              Math.max(0, g) *
              2.4 *
              mm,
          );
          push(
            [0, 0.1, 1],
            lobe(p, add(f.eye, [0.005 * s, 0.021, 0.018]), [
              0.026 * u,
              0.009 * u,
              0.02 * u,
            ]) *
              style.orbits *
              2 *
              mm,
          );
          // Fold above the lid and trough below the eye.
          push(
            [0, 0, -1],
            lobe(p, add(f.eye, [0.001 * s, 0.0125, 0.014]), [
              0.022 * u,
              0.008 * u,
              0.02 * u,
            ]) *
              style.orbits *
              3 *
              mm,
          );
          push(
            [0, 0, -1],
            lobe(p, add(f.eye, [-0.004 * s, -0.0175, 0.016]), [
              0.021 * u,
              0.0095 * u,
              0.022 * u,
            ]) *
              style.orbits *
              2.6 *
              mm,
          );
          // Below the jaw the floor of the mouth collapses.
          push(
            [-0.2 * s, 0.9, -0.4],
            lobe(
              p,
              [0.024 * s, at.chin[1] - 0.012, at.jaw[2] + 0.045],
              [0.034 * u, 0.022 * u, 0.045 * u],
            ) *
              Math.max(0, g) *
              7 *
              mm,
          );
        }
        // Lids and eyeball sink as one piece.
        const eyeball = part === EYE_L || part === EYE_R;
        const ref = eyeball ? f.eye : p;
        if (!eyeball || (part === EYE_L) === s > 0) {
          const x = (ref[0] - f.eye[0]) / (0.03 * u),
            y = (ref[1] - f.eye[1]) / (0.024 * u),
            z = (ref[2] - f.eye[2] - 0.006) / (0.05 * u);
          const d = Math.sqrt(x * x + y * y + z * z);
          push(
            [0, 0, -1],
            (1 - smoothstep(0.5, 1, d)) * style.orbits * 4.6 * mm,
          );
        }
      }
    }
    if (part === SKIN) {
      // Cartilage dries: the nose narrows and its ridge sharpens.
      const n = lobe(p, add(at.nose, [0, 0.004, -0.012]), [
        0.026 * u,
        0.026 * u,
        0.03 * u,
      ]);
      q[0] -= p[0] * n * 0.34 * Math.max(0, style.gaunt);
      // Neck.
      const y = p[1],
        inNeck =
          smoothstep(at.neck[1] - 0.085, at.neck[1] - 0.02, y) *
          (1 - smoothstep(at.head[1] - 0.008, at.head[1] + 0.03, y));
      if (inNeck > 0) {
        const t = (y - at.neck[1]) / (at.head[1] - at.neck[1]);
        const axis = [0, y, mix(at.neck[2], at.head[2], t)];
        // The skin below the collar stays where the clothes expect it.
        const thin =
          1 -
          inNeck *
            smoothstep(-0.045, 0.005, y - at.neck[1]) *
            0.17 *
            style.neck;
        q[0] = axis[0] + (q[0] - axis[0]) * thin;
        q[2] = axis[2] + (q[2] - axis[2]) * mix(1, thin, 0.8);
        const radial = normalize([p[0], 0, p[2] - axis[2]]);
        const strain = Math.max(0, style.neck) * inNeck;
        for (const f of at.sides) {
          const { d } = onSegment(p, f.mastoid, [
            0.011 * f.s,
            notch[1],
            notch[2],
          ]);
          push(
            radial,
            Math.exp(-((d / (0.0085 * u)) ** 2)) * strain * 5.2 * mm,
          );
          const back = onSegment(
            p,
            add(f.mastoid, [0.004 * f.s, -0.012, -0.018]),
            [0.05 * f.s, notch[1], notch[2] - 0.03],
          );
          push(
            radial,
            -Math.exp(-((back.d / (0.012 * u)) ** 2)) * strain * 3 * mm,
          );
        }
        // Windpipe, with the larynx standing out of it.
        const larynx = [0, at.neck[1] + 0.03, front(at.neck[1] + 0.03)];
        push([0, 0, 1], lobe(p, larynx, [0.016, 0.02, 0.05]) * strain * 4 * mm);
        push([0, 0, -1], lobe(p, notch, [0.018, 0.02, 0.04]) * strain * 6 * mm);
      }
      if (style.puffy > 0) {
        const c = [0, at.chin[1] + 0.02, at.jaw[2] + 0.03];
        const w = lobe(p, c, [0.13, 0.12, 0.13]);
        push(normalize(sub(p, c)), w * style.puffy * 9 * mm);
      }
      // Bone is never symmetric, and neither is what is left on it.
      const f = 21;
      push(
        [
          N.noise(p[0] * f, p[1] * f, p[2] * f + 3),
          N.noise(p[0] * f + 7, p[1] * f, p[2] * f),
          N.noise(p[0] * f, p[1] * f + 5, p[2] * f),
        ],
        style.lumps * 2.6 * mm * (1 - lobe(p, at.mouth, [0.04, 0.03, 0.05])),
      );
      // The whole face hangs to one side.
      const slip = style.lopsided * lobe(p, at.chin, [0.09, 0.1, 0.12]);
      q[0] += slip * 3.4 * mm;
    }
    if (part === BODY) {
      for (const f of at.sides) {
        if (p[0] * f.s < 0) continue;
        const fore = onSegment(p, f.forearm, f.hand);
        if (fore.d < 0.09 && p[0] * f.s > Math.abs(f.arm[0])) {
          const t = fore.t;
          const muscle = Math.sin(Math.PI * Math.min(1, t * 1.15 + 0.12));
          const thin =
            1 - style.wasted * (t < 1 ? 0.1 + 0.2 * Math.max(0, muscle) : 0.05);
          for (let c = 0; c < 3; c++)
            q[c] = fore.foot[c] + (q[c] - fore.foot[c]) * thin;
        }
        const upper = onSegment(p, f.arm, f.forearm);
        if (upper.d < 0.09 && upper.t > 0.12 && upper.t < 1) {
          const thin = 1 - style.wasted * 0.13 * smoothstep(0.12, 0.4, upper.t);
          for (let c = 0; c < 3; c++)
            q[c] = upper.foot[c] + (q[c] - upper.foot[c]) * thin;
        }
        const calf = onSegment(p, f.calf, f.foot);
        if (calf.d < 0.13 && p[1] < f.calf[1] && p[1] > f.foot[1] + 0.06) {
          const thin = 1 - style.wasted * 0.1;
          q[0] = calf.foot[0] + (q[0] - calf.foot[0]) * thin;
          q[2] = calf.foot[2] + (q[2] - calf.foot[2]) * thin;
        }
      }
      if (Math.abs(p[0]) < 0.24 && p[1] > at.pelvis[1] - 0.12) {
        const belly = [0, at.waist[1] - 0.05, 0.06];
        const w = lobe(p, belly, [0.27, 0.27, 0.3]);
        // Hollow or full of gas.
        q[0] += p[0] * w * (style.bloat * 0.42 - style.wasted * 0.07);
        q[2] +=
          (p[2] > 0 ? 1 : 0.25) *
          w *
          (style.bloat * 0.085 - style.wasted * 0.016) *
          smoothstep(-0.08, 0.1, Math.abs(p[2]));
      }
      const hand = Math.min(
        distance(p, at.left.hand),
        distance(p, at.right.hand),
      );
      // Soaked cloth sags and bunches; hands keep their shape.
      const calm = smoothstep(0.12, 0.2, hand) * smoothstep(0.1, 0.25, p[1]);
      const f = 8.5;
      push(
        [
          N.noise(p[0] * f + 11, p[1] * f * 0.6, p[2] * f),
          N.noise(p[0] * f, p[1] * f * 0.6 + 13, p[2] * f) * 0.6,
          N.noise(p[0] * f, p[1] * f * 0.6, p[2] * f + 17),
        ],
        style.lumps * 11 * MM * calm,
      );
    }
    return q;
  };
  const p = mesh.positions;
  const moved = new Float32Array(p.length);
  for (let i = 0; i < p.length; i += 3)
    moved.set(move([p[i], p[i + 1], p[i + 2]], mesh.part[i / 3], i / 3), i);
  p.set(moved);
  carryNormals(mesh, before);
  return mesh;
}

/** Orthonormal frame around a direction: [side, up, dir]. */
export function frame(dir, hint = [0, 1, 0]) {
  const z = normalize(dir);
  const x = normalize(
    cross(Math.abs(dot(hint, z)) > 0.95 ? [1, 0, 0] : hint, z),
  );
  return [x, cross(z, x), z];
}
