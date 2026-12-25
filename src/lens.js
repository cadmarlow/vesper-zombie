import { Vector3 } from "three";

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

const seen = new Vector3();
/**
 * Where a point of the level shows on the picture: fractions counted from its
 * centre, mirrored when it lies behind the lens. Says whether it is ahead.
 */
export function onPicture(point, camera, gpu, out) {
  seen.copy(point).applyMatrix4(camera.matrixWorldInverse);
  const ahead = seen.z < -0.1,
    // Behind the camera a projection comes out mirrored.
    side = ahead ? 0.5 : -0.5;
  seen.applyMatrix4(camera.projectionMatrix);
  throughLens(
    seen.x * side,
    seen.y * side,
    BARREL[gpu ? "sensor" : "film"],
    out,
  );
  return ahead;
}
