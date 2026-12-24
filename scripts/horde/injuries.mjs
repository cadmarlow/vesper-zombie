// The wounds a body can be given, as recipes that find their place on any
// anatomy: roster.mjs lists them, build-characters.mjs calls them with the
// named points of the avatar, wounds.mjs cuts them open.
// `s` is the side: 1 the body's left, -1 its right.
import { add, normalize } from "./geometry.mjs";
import { BODY, SKIN } from "./sculpt.mjs";

const sideOf = (at, s) => (s > 0 ? at.left : at.right);
const between = (a, b, t) => a.map((v, k) => v + (b[k] - v) * t);

/** Torn from the corner of the mouth to the ear: the back teeth show. */
export const cheek =
  (s, { length = 0.023, height = 0.0115, ...more } = {}) =>
  (at) => {
    const f = sideOf(at, s);
    return {
      part: SKIN,
      at: add(between(f.corner, f.masseter, 0.42), [0.002 * s, 0.001, 0.002]),
      normal: normalize([0.74 * s, 0, 0.68]),
      size: [length * at.unit, height * at.unit],
      roll: 0.24 * s,
      bend: 6,
      kind: "cheek",
      teeth: {
        line: (q) => q.c + q.a * 0.05,
        gap: 0.0013,
        size: [0.0094, 0.0082],
      },
      through: true,
      depth: 0.0085,
      wall: 0.24,
      reach: 0.02,
      detail: 3.6,
      ragged: 0.4,
      fat: 0.5,
      texels: [232, 128],
      bleed: 0.7,
      ...more,
    };
  };

/** The nose is gone down to the bone. */
export const nose =
  (more = {}) =>
  (at) => ({
    part: SKIN,
    at: add(at.nose, [0, 0.004 * at.unit, -0.013 * at.unit]),
    normal: normalize([0, 0.04, 1]),
    size: [0.0185 * at.unit, 0.026 * at.unit],
    flat: true,
    snap: false,
    kind: "nose",
    depth: 0.009,
    profile: (x) => 1 - 0.35 * Math.exp(-((x / 0.1) ** 2)),
    reach: 0.05,
    under: 0.03,
    detail: 4,
    ragged: 0.24,
    texels: [136, 176],
    bleed: 0.55,
    ...more,
  });

/** A mask or a balaclava torn from a mouth that has lost its lips. */
export const grin =
  (more = {}) =>
  (at) => ({
    part: SKIN,
    at: add(at.mouth, [0, -0.004, 0]),
    normal: [0, 0, 1],
    size: [0.041, 0.024],
    kind: "grin",
    // A mask is stiffer than lips.
    teeth: {
      line: (q) => q.b + q.a * q.a * 5,
      gap: 0.0024,
      size: [0.0078, 0.0115],
      jaw: 0.55,
    },
    depth: 0.007,
    wall: 0.16,
    ragged: 0.4,
    detail: 3.4,
    lift: 0.003,
    texels: [232, 152],
    bleed: 0.6,
    ...more,
  });

/** An ear torn off. */
export const ear =
  (s, more = {}) =>
  (at) => {
    const f = sideOf(at, s);
    return {
      part: SKIN,
      at: add(f.eye, [
        0.0375 * s * at.unit,
        -0.012 * at.unit,
        -0.092 * at.unit,
      ]),
      normal: normalize([s, 0, 0.05]),
      size: [0.022 * at.unit, 0.034 * at.unit],
      roll: -0.18 * s,
      flat: true,
      snap: false,
      kind: "ear",
      depth: 0.003,
      reach: 0.04,
      under: 0.012,
      detail: 4,
      ragged: 0.2,
      texels: [120, 168],
      bleed: 0.8,
      ...more,
    };
  };

/**
 * Skin torn from the skull; `up` 0 is the temple, 1 the top of the head, and
 * `front` moves it over the forehead.
 */
export const scalp =
  (
    s,
    up = 0.6,
    { width = 0.032, height = 0.026, front = 0.42 - up * 0.1, ...more } = {},
  ) =>
  (at) => {
    const u = at.unit,
      a = 0.25 + up * 0.95;
    const centre = [0, at.left.eye[1] + 0.022 * u, at.head[2] + 0.012];
    const dir = normalize([Math.cos(a) * s, Math.sin(a), front]);
    return {
      part: SKIN,
      at: add(centre, dir, 0.088 * u),
      normal: dir,
      size: [width * u, height * u],
      kind: "skull",
      depth: 0.0035,
      wall: 0.14,
      ragged: 0.45,
      detail: 3.5,
      lift: 0.0026,
      texels: [184, 152],
      ...more,
    };
  };

/** The throat is torn out: windpipe and strings of muscle. */
export const throat =
  (more = {}) =>
  (at) => ({
    part: SKIN,
    at: [0.004, at.neck[1] + 0.012, at.neck[2] + 0.07],
    normal: normalize([0.05, 0.1, 1]),
    size: [0.034, 0.024],
    kind: "throat",
    depth: 0.013,
    ragged: 0.5,
    detail: 3.5,
    texels: [192, 144],
    fat: 0.6,
    ...more,
  });

const PLACES = {
  // From the base of the neck to the shoulder.
  shoulder: (at, s) => [
    [0.1 * s, at.neck[1] - 0.035, at.neck[2] + 0.02],
    [0.3 * s, 0.85, 0.42],
  ],
  chest: (at, s) => [
    [0.075 * s, at.neck[1] - 0.15, at.neck[2] + 0.13],
    [0.2 * s, 0.05, 1],
  ],
  flank: (at, s) => [
    [0.12 * s, at.neck[1] - 0.29, at.neck[2] + 0.1],
    [0.72 * s, 0, 0.7],
  ],
  belly: (at, s) => [
    [0.02 * s, at.pelvis[1] + 0.1, at.pelvis[2] + 0.14],
    [0.08 * s, 0.05, 1],
  ],
  back: (at, s) => [
    [0.07 * s, at.neck[1] - 0.16, at.neck[2] - 0.12],
    [0.15 * s, 0, -1],
  ],
  arm: (at, s) => {
    const f = sideOf(at, s);
    return [
      add(between(f.arm, f.forearm, 0.55), [0.02 * s, 0.03, 0.04]),
      [0.35 * s, 0.6, 0.7],
    ];
  },
  forearm: (at, s) => {
    const f = sideOf(at, s);
    return [
      add(between(f.forearm, f.hand, 0.42), [0.01 * s, 0.03, 0.03]),
      [0.3 * s, 0.75, 0.6],
    ];
  },
  thigh: (at, s) => {
    const f = sideOf(at, s);
    return [
      add(between(f.thigh, f.calf, 0.55), [0.01 * s, 0, 0.08]),
      [0.25 * s, 0, 1],
    ];
  },
  knee: (at, s) => {
    const f = sideOf(at, s);
    return [add(f.calf, [0, 0.015, 0.07]), [0.05 * s, 0.05, 1]];
  },
  calf: (at, s) => {
    const f = sideOf(at, s);
    return [
      add(between(f.calf, f.foot, 0.4), [0.03 * s, 0, 0.04]),
      [0.6 * s, 0, 0.8],
    ];
  },
};

/** A piece missing from the body, through the clothes. */
export const bite =
  (place, s, { width = 0.042, height = 0.032, ...more } = {}) =>
  (at) => {
    const [centre, normal] = PLACES[place](at, s);
    return {
      part: BODY,
      at: centre,
      normal: normalize(normal),
      size: [width, height],
      kind: "meat",
      depth: 0.013,
      ragged: 0.45,
      detail: 3.6,
      fat: 0.7,
      texels: [152, 128],
      ...more,
    };
  };

/** Cloth torn open over bruised skin. */
export const rip = (place, s, more = {}) =>
  bite(place, s, {
    width: 0.036,
    height: 0.052,
    kind: "skin",
    depth: 0.005,
    lift: 0.004,
    wall: 0.1,
    fat: 0,
    ragged: 0.6,
    bleed: 0.35,
    ...more,
  });

/** The side of the chest, eaten down to the ribs. */
export const ribs = (s, more = {}) =>
  bite("flank", s, {
    width: 0.062,
    height: 0.078,
    kind: "ribs",
    depth: 0.017,
    detail: 5,
    tilt: 0.3 * s,
    texels: [208, 256],
    ...more,
  });

/** An open belly. */
export const belly = (more = {}) =>
  bite("belly", 1, {
    width: 0.085,
    height: 0.062,
    kind: "guts",
    spill: {},
    depth: 0.024,
    detail: 5,
    texels: [272, 208],
    ...more,
  });
