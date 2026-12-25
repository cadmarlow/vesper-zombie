import * as T from "three";

// The hands are drawn by a camera of their own, whose lens is longer than the
// one the world is seen through. A thing can go from one to the other, a
// grenade that is thrown or a stone that a palm rests on, and stay at the same
// place on the screen.

const scale = new T.Vector3();

/**
 * How much closer a thing must be in the world to look as large as it does
 * among the hands.
 */
export const closer = ({ camera, viewCamera }) =>
  Math.tan((viewCamera.fov * Math.PI) / 360) /
  Math.tan((camera.fov * Math.PI) / 360);

/** Where in the world a thing of the hands is seen. */
export function worldPlace({ matrix }, view, position, quaternion) {
  matrix.decompose(position, quaternion, scale);
  position.z *= closer(view);
  position.applyMatrix4(view.camera.matrixWorld);
  quaternion.premultiply(view.camera.quaternion);
}

/** Where a point of the world is seen among the hands, written over it. */
export function handsPlace(point, view) {
  view.camera.updateMatrixWorld();
  view.camera.worldToLocal(point);
  point.z /= closer(view);
  return point;
}
