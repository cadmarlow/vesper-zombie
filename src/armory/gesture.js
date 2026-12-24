import * as T from "three";
import { blendPose } from "./timeline.js";
import { clamp01, smooth } from "./springs.js";

// How the gestures of the bare hands are written: the knife and the grenade
// (offhand.js), the tonics (tonic.js). Times are in seconds, places in the
// view frame, in metres: the eyes at the origin, looking down -z.

/**
 * Smooth path through timed rows of numbers, [time, a, b, c, ...]: the speed
 * carries through every key, where eased spans would stop at each one.
 */
export function path(rows) {
  const last = rows.length - 1;
  const slopes = rows.map((row, i) => {
    if (i === 0 || i === last) return row.map(() => 0);
    const a = rows[i - 1],
      b = rows[i + 1],
      before = row[0] - a[0],
      after = b[0] - row[0];
    return row.map(
      (v, k) =>
        (((v - a[k]) / before) * after + ((b[k] - v) / after) * before) /
        (before + after),
    );
  });
  return (t, out = []) => {
    let i = 0;
    while (i < last - 1 && t > rows[i + 1][0]) i++;
    const a = rows[i],
      b = rows[i + 1],
      h = b[0] - a[0],
      u = clamp01((t - a[0]) / h),
      u2 = u * u,
      u3 = u2 * u;
    for (let k = 1; k < a.length; k++)
      out[k - 1] =
        a[k] * (2 * u3 - 3 * u2 + 1) +
        b[k] * (3 * u2 - 2 * u3) +
        slopes[i][k] * h * (u3 - 2 * u2 + u) +
        slopes[i + 1][k] * h * (u3 - u2);
    return out;
  };
}

/** One key of a hand: middle knuckle, wrist -> knuckles, pinky -> index. */
export const at = (t, knuckle, forward, lateral) => [
  t,
  ...knuckle,
  ...forward,
  ...lateral,
];

/** Shapes of the hand, [time, pose]: it eases from each to the next. */
export const clench =
  (...keys) =>
  (t, out) => {
    let i = 0;
    while (i < keys.length - 2 && t > keys[i + 1][0]) i++;
    const [from, a] = keys[i],
      [to, b] = keys[i + 1];
    return blendPose(a, b, smooth(clamp01((t - from) / (to - from))), out);
  };
export const RELAXED = {
  index: [0.45, 0.5, 0.25],
  middle: [0.55, 0.55, 0.3],
  ring: [0.6, 0.55, 0.3],
  pinky: [0.62, 0.55, 0.3],
  thumb: [0.3, 0.1, 0.2, 0.1],
};

/** Place of a piece in the hand frame: two of its axes and its origin. */
export function seat(origin, yAxis, zAxis) {
  const z = new T.Vector3(...zAxis).normalize(),
    y = new T.Vector3(...yAxis);
  y.addScaledVector(z, -y.dot(z)).normalize();
  return new T.Matrix4()
    .makeBasis(new T.Vector3().crossVectors(y, z), y, z)
    .setPosition(...origin);
}
