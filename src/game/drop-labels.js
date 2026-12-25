import * as T from "three";
import { DROPS } from "../content/drops.js";
import { onPicture } from "../lens.js";

const { clamp, damp, smoothstep } = T.MathUtils;
/** Metres over the middle of an object: where its name is written. */
const OVER = 0.42;
const point = new T.Vector3(),
  way = new T.Vector3(),
  seen = { x: 0, y: 0 };

/**
 * The names of the things that hang in the air, for whoever comes close or
 * looks at one. Same rules as the names of the teammates.
 */
export class DropLabels {
  constructor({ run, view, emit }, { obstacleDistance }) {
    Object.assign(this, { run, view, emit, obstacleDistance });
    this.plates = [];
  }
  update(models, dt) {
    const { plates } = this;
    if (!models.length && !plates.length) return;
    plates.length = 0;
    for (const model of models) {
      const plate = this.place(model, dt);
      if (plate) plates.push(plate);
    }
    this.emit("drops", plates);
  }
  place({ position, userData: { pickup } }, dt) {
    const { run, view } = this,
      { camera } = view,
      { id, type, body } = pickup;
    const plate = (pickup.label ??= {
      id,
      type,
      x: 0.5,
      y: 0.5,
      opacity: 0,
      near: 0,
      sight: false,
      lookAt: 0,
    });
    point.copy(position);
    point.y += body.position.y;
    const far = camera.position.distanceTo(point);
    if (run.time >= plate.lookAt || run.time < plate.lookAt - 1) {
      plate.lookAt = run.time + 0.15;
      way.copy(point).sub(camera.position).normalize();
      plate.sight =
        far < 30 &&
        this.obstacleDistance(camera.position, way, far) > far - 0.6;
    }
    point.y += OVER;
    const ahead = onPicture(point, camera, view.gpu, seen),
      inside = Math.abs(seen.x) < 0.44 && Math.abs(seen.y) < 0.42;
    plate.x = 0.5 + seen.x;
    plate.y = 0.5 - seen.y;
    // Close by, or looked at; never before it hangs there.
    const wanted =
      ahead && inside && plate.sight && !run.scoped
        ? Math.min(1, pickup.power * 1.6) *
          Math.max(
            1 - smoothstep(far, 5.5, 8),
            1 - smoothstep(Math.hypot(seen.x, seen.y), 0.1, 0.17),
          )
        : 0;
    plate.opacity = clamp(damp(plate.opacity, wanted, 9, dt), 0, 1);
    plate.near = 1 - smoothstep(far, 3, 14);
    return DROPS[type] ? plate : null;
  }
}
