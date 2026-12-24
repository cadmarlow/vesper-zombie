import { MathUtils } from "three";

/** Hand of a meter: 0 and 1 are the ends of its scale, 270° apart. */
export function point(needle, reading, dt, quick = 14) {
  const angle = 2.32 - 4.64 * MathUtils.clamp(reading, 0, 1.04);
  needle.rotation.z = MathUtils.damp(needle.rotation.z, angle, quick, dt);
}

/** 0 → 1 → 0 between two moments, quick to come and slow to go. */
export const surge = (t, from, peak, to) =>
  t < from || t > to
    ? 0
    : t < peak
      ? (t - from) / (peak - from)
      : 1 - (t - peak) / (to - peak);
