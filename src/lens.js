// The wide lens of the body camera bends the picture. Both films apply it (a
// shader each); what the interface lays over the picture has to follow.

/** How far a point of the picture looks, by the square of its eccentricity. */
export const BARREL = {
  sensor: [0.897, 0.158, 0.058],
  film: [0.91, 0.139, 0.04],
};
/** Weight of each axis in that eccentricity. */
export const OVAL = [1.48, 1.12];

/**
 * Where the lens shows a point that a plain camera would put at `x`, `y`:
 * fractions of the picture, counted from its centre.
 */
export function throughLens(x, y, [a, b, c], out) {
  let u = x,
    v = y;
  for (let i = 0; i < 6; i++) {
    const r = (u * OVAL[0]) ** 2 + (v * OVAL[1]) ** 2,
      k = a + r * (b + c * r);
    u = x / k;
    v = y / k;
  }
  out.x = u;
  out.y = v;
  return out;
}
