import * as T from "three";
import { BARREL, throughLens } from "../lens.js";

const { clamp, damp, smoothstep } = T.MathUtils;
/** The names keep off the borders of the picture, and off the rest of the HUD. */
const EDGE = { x: 0.42, y: 0.33 };
/** On a touch screen: the strip of each side that the thumbs leave free. */
const SIDE = { low: 0.1, high: 0.2 };
const head = new T.Vector3(),
  seen = { x: 0, y: 0 };

/**
 * Where the name of a teammate belongs on the picture. It is there for
 * whoever has them in sight; somebody on the ground is heard through walls.
 */
export class TeammateName {
  constructor({ id, name }, color) {
    this.plate = {
      id,
      name,
      color: `#${new T.Color(color).getHexString()}`,
      x: 0.5,
      y: 0.5,
      opacity: 0,
      distance: 0,
      call: null,
      turn: null,
    };
    this.lookAt = 0;
    this.sight = false;
  }
  /** `call`: seconds left to a player on the ground, or null. */
  update({ view, run, commands }, position, height, { call, dead }, dt) {
    const { plate } = this,
      { camera } = view;
    head.copy(position);
    head.y += height;
    plate.distance = camera.position.distanceTo(head);
    if (run.time >= this.lookAt || run.time < this.lookAt - 1) {
      this.lookAt = run.time + 0.15;
      const way = head.clone().sub(camera.position).normalize();
      this.sight =
        plate.distance < 42 &&
        commands.obstacleDistance(camera.position, way, plate.distance) >
          plate.distance - 0.5;
    }
    head.applyMatrix4(camera.matrixWorldInverse);
    const ahead = head.z < -0.1;
    head.applyMatrix4(camera.projectionMatrix);
    // Behind the camera a projection comes out mirrored.
    const side = ahead ? 0.5 : -0.5;
    throughLens(
      head.x * side,
      head.y * side,
      BARREL[view.gpu ? "sensor" : "film"],
      seen,
    );
    const off = Math.max(Math.abs(seen.x) / EDGE.x, Math.abs(seen.y) / EDGE.y);
    const away = !ahead || off > 1;
    plate.call = dead ? null : call;
    plate.turn = null;
    if (plate.call !== null && away) {
      const k = Math.max(off, 0.01);
      plate.turn = Math.atan2(-seen.y, seen.x);
      seen.x /= k;
      seen.y /= k;
      if (run.touch) {
        seen.x = seen.x < 0 ? -EDGE.x : EDGE.x;
        seen.y = clamp(seen.y, SIDE.low, SIDE.high);
      }
    }
    plate.x = 0.5 + seen.x;
    plate.y = 0.5 - seen.y;
    // Close by, or looked at.
    const centre = Math.hypot(seen.x, seen.y),
      wanted =
        plate.call !== null
          ? 1
          : away || dead || !this.sight
            ? 0
            : Math.max(
                1 - smoothstep(plate.distance, 9, 14),
                1 - smoothstep(centre, 0.09, 0.16),
              );
    plate.opacity = run.scoped
      ? 0
      : clamp(damp(plate.opacity, wanted, 9, dt), 0, 1);
    return plate;
  }
}
