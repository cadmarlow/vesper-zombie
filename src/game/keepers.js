import * as T from "three";
import {
  animateZombie,
  releaseZombie,
  setZombieDetail,
  zombieModel,
} from "../creatures.js";
import { setSurfaceQuality } from "../surfaces.js";
import { SCENE, burst, ramp } from "./grave.js";

// The dead who keep an open grave. They are not enemies: nobody shoots them,
// no rule knows them. They come out of the earth around whoever fell in, at
// the times of SCENE, and pull. The one who fell and the teammates who watch
// from the edge see the same ones, from the same clock.

const { lerp } = T.MathUtils;
const eye = new T.Vector3(),
  point = new T.Vector3(),
  way = new T.Vector3();

/** From one place to another, `k` of the way. */
const blend = (a, b, k) => a.map((v, i) => lerp(v, b[i], k));
/**
 * Where a hand is: it breaks out of the earth at `from`, gropes `over` the
 * body, then closes at `grip` from the lens and does not let go.
 */
function hand(t, [out, grope, hold], from, over, grip, lens, seed) {
  const shake = 0.014 * ramp(t, hold - 0.1, hold),
    held = lens.map((v, i) => v + grip[i]);
  const place = blend(
    blend(from, over, burst(t, out, grope)),
    held,
    ramp(t, grope + 0.04, hold),
  );
  return place.map(
    (v, i) => v + shake * Math.sin(t * (27 + i * 5) + seed + i * 2.1),
  );
}
/** Jerks of a body that pulls with its whole weight, 0 to 1. */
const tug = (t, from, seed) =>
  ramp(t, from, from + 0.2) * Math.max(0, Math.sin(t * 13 + seed)) ** 2;

/**
 * Each of them: when it comes, where it is rooted, how it bends and where its
 * hands go. Places as in grave.js; `L` and `R` are its own hands.
 */
const CAST = [
  {
    // Out of the right wall: first an arm, then the shoulder and the face.
    type: "walker",
    from: SCENE.right,
    breaks: [
      [0.5, 0.86, 0.06],
      [-1, 0, 0],
    ],
    pose(t, lens) {
      const comes = burst(t, 1.5, 1.86),
        bites = ramp(t, 2.95, 3.5);
      return {
        root: [1.02 - 0.32 * comes - 0.05 * bites, -0.64, -0.1 - 0.1 * bites],
        face: [-1, -0.34],
        pitch: 0.12 + 0.44 * comes + 0.38 * bites + 0.1 * tug(t, 1.9, 0),
        roll: -0.12 * comes,
        jaw: 0.5 * comes,
        L: hand(
          t,
          [1.52, 1.68, 1.9],
          [0.62, 0.62, -0.3],
          [0.26, 0.74, -0.28],
          [0.17, -0.1, 0.17],
          lens,
          1,
        ),
        R: hand(
          t,
          [1.3, 1.44, 1.68],
          [0.64, 0.84, 0.06],
          [0.08, 0.92, 0.02],
          [0.08, -0.14, 0.34],
          lens,
          2,
        ),
      };
    },
  },
  {
    // The left wall answers.
    type: "walker",
    from: SCENE.left,
    breaks: [
      [-0.5, 0.74, 0.16],
      [1, 0, 0],
    ],
    pose(t, lens) {
      const comes = burst(t, 1.98, 2.34),
        bites = ramp(t, 3.15, 3.7);
      return {
        root: [-1.02 + 0.34 * comes + 0.04 * bites, -0.74, 0.08 - 0.16 * bites],
        face: [1, -0.42],
        pitch: 0.12 + 0.46 * comes + 0.34 * bites + 0.1 * tug(t, 2.3, 2),
        roll: 0.14 * comes,
        jaw: 0.46 * comes,
        L: hand(
          t,
          [2, 2.16, 2.4],
          [-0.62, 0.7, 0.34],
          [-0.12, 0.8, 0.22],
          [-0.03, -0.18, 0.4],
          lens,
          3,
        ),
        R: hand(
          t,
          [1.86, 1.98, 2.16],
          [-0.64, 0.72, 0.02],
          [-0.12, 0.72, -0.12],
          [-0.17, -0.1, 0.19],
          lens,
          4,
        ),
      };
    },
  },
  {
    // The floor opens at the feet: this one climbs along the body.
    type: "runner",
    from: SCENE.feet,
    breaks: [
      [0, 0.03, 0.66],
      [0, 1, -0.2],
    ],
    pose(t, lens) {
      const up = burst(t, 2.32, 2.78),
        over = ramp(t, 2.86, 3.6);
      return {
        root: [
          0.03 + 0.03 * Math.sin(t * 9),
          lerp(-1.9, -0.6, up) - 0.05 * over,
          lerp(0.82, 0.36, over),
        ],
        face: [-0.02, -1],
        pitch: 0.16 + 0.34 * up + 0.5 * over + 0.12 * tug(t, 2.9, 4),
        roll: 0.1 * Math.sin(t * 7.3) * over,
        jaw: 0.6 * up,
        L: hand(
          t,
          [2.36, 2.56, 2.86],
          [0.2, -0.1, 0.5],
          [0.3, 0.62, 0.3],
          [0.17, -0.17, 0.34],
          lens,
          5,
        ),
        R: hand(
          t,
          [2.42, 2.64, 3],
          [-0.18, -0.1, 0.5],
          [-0.26, 0.7, 0.26],
          [-0.13, -0.13, 0.36],
          lens,
          6,
        ),
      };
    },
  },
  {
    // Two hands from behind the head close over the face.
    type: "walker",
    from: SCENE.behind,
    breaks: [
      [0, 0.86, -1.04],
      [0, 0, 1],
    ],
    pose(t, lens) {
      const comes = burst(t, 2.92, 3.2),
        close = ramp(t, 3.35, 3.95);
      return {
        root: [0.02, -0.72, lerp(-1.5, -1.16, comes)],
        face: [0, 1],
        pitch: 0.2 + 0.32 * comes,
        jaw: 0.4,
        L: hand(
          t,
          [2.9, 3.06, 3.22],
          [-0.2, 0.9, -1.1],
          [-0.2, 0.86, -0.6],
          [lerp(-0.15, -0.075, close), lerp(0.2, 0.13, close), 0.14],
          lens,
          7,
        ),
        R: hand(
          t,
          [2.98, 3.14, 3.32],
          [0.2, 0.9, -1.1],
          [0.22, 0.9, -0.6],
          [lerp(0.16, 0.07, close), lerp(0.22, 0.12, close), 0.15],
          lens,
          8,
        ),
      };
    },
  },
  {
    // The others have heard. They lean over the edge, black against the sky.
    type: "walker",
    from: SCENE.rim,
    pose(t) {
      const comes = ramp(t, 1.7, 2.5);
      return {
        root: [0.27, 1.95, lerp(2.5, 1.5, comes)],
        face: [-0.1, -1],
        walks: t < 2.45,
        pitch: 0.3 + 0.5 * ramp(t, 2.3, 3),
        roll: 0.08 * Math.sin(t * 2.1),
        jaw: 0.3,
        L: [0.52, 1.78 + 0.1 * Math.sin(t * 4), 0.98],
        R: [0.02, 1.66 + 0.1 * Math.sin(t * 5 + 1), 0.92],
      };
    },
  },
  {
    type: "runner",
    from: SCENE.rim + 0.45,
    pose(t) {
      const comes = ramp(t, 2.15, 2.85);
      return {
        root: [lerp(-2.1, -1.02, comes), 1.95, 0.62],
        face: [1, -0.5],
        walks: t < 2.8,
        pitch: 0.26 + 0.6 * ramp(t, 2.6, 3.3),
        roll: -0.1 * Math.sin(t * 2.6),
        jaw: 0.4,
        L: [-0.36, 1.72 + 0.1 * Math.sin(t * 4.4), 0.78],
        R: [-0.42, 1.6 + 0.12 * Math.sin(t * 5.2), 0.24],
      };
    },
  },
];
/** Phones draw the four that touch the body. */
const NEAREST = 4;

export class Keepers {
  constructor({ run, view, sound }, grave) {
    Object.assign(this, { run, view, sound, grave });
    this.parts = run.touch ? CAST.slice(0, NEAREST) : CAST;
    this.bodies = [];
    /** Metres between the lens and the nearest face. */
    this.nearest = Infinity;
    /** The face that came out last, and how much it draws the lamp. */
    this.face = { position: new T.Vector3(), pull: 0 };
  }
  get detail() {
    return this.run.touch || this.run.settings.quality === "low"
      ? "lite"
      : "full";
  }
  /** One more of them, still under the earth. */
  dig() {
    const i = this.bodies.length,
      part = this.parts[i],
      // Each grave of a level has its own, the same for everybody.
      seed = 9100 + (this.grave.pit.index ?? 0) * 17 + i,
      model = zombieModel(part.type, this.detail, seed);
    setSurfaceQuality(
      model,
      this.view.surfaceQuality ?? this.run.settings.quality,
    );
    setZombieDetail(model, this.detail, true);
    model.visible = false;
    this.view.scene.add(model);
    const hands = { L: new T.Vector3(), R: new T.Vector3() };
    this.bodies.push({
      part,
      model,
      hands,
      motion: {
        action: "none",
        isGrounded: true,
        expectedSpeed: 1,
        viewer: new T.Vector3(),
        clutch: { share: 1, hands },
      },
    });
  }
  /** `t`: seconds since the fall. `lens`: where the one who fell sees from. */
  update(dt, t, lens) {
    // One a frame: they are all there long before the first is needed.
    if (this.bodies.length < this.parts.length) this.dig();
    const { r, y, f } = this.grave.within(lens),
      held = [r, y, f];
    this.nearest = Infinity;
    this.face.pull = 0;
    for (const body of this.bodies) {
      const { part, model, motion, hands } = body;
      if (t < part.from) continue;
      if (!model.visible) this.breakOut(body, t);
      const pose = part.pose(t, held),
        { clutch } = motion;
      this.grave.at(...pose.root, model.position);
      model.rotation.y = this.grave.facing(...pose.face);
      this.grave.at(...pose.L, hands.L);
      this.grave.at(...pose.R, hands.R);
      Object.assign(clutch, {
        pitch: pose.pitch,
        yaw: pose.yaw ?? 0,
        roll: pose.roll ?? 0,
        jaw: pose.jaw ?? 0,
      });
      motion.dt = dt;
      motion.clock = this.run.time;
      motion.viewer.copy(lens);
      motion.targetYaw = Math.atan2(
        lens.x - model.position.x,
        lens.z - model.position.z,
      );
      const walk = pose.walks ? 1.1 : 0;
      motion.velocityX = Math.sin(model.rotation.y) * walk;
      motion.velocityZ = Math.cos(model.rotation.y) * walk;
      animateZombie(model, this.run.time, walk, false, 0, motion);
      const head = model.userData.head;
      if (!head) continue;
      model.updateMatrixWorld(true);
      this.nearest = Math.min(
        this.nearest,
        head.getWorldPosition(eye).distanceTo(lens),
      );
      const pull = ramp(t, part.from + 0.1, part.from + 0.35);
      if (pull > 0) {
        this.face.position.copy(eye);
        this.face.pull = pull;
      }
    }
  }
  /** The earth gives way, and what was behind it is heard. */
  breakOut({ part, model }, t) {
    model.visible = true;
    // Somebody who joins late does not see all of it break at once.
    if (!part.breaks || t - part.from > 0.3) return;
    const [place, normal] = part.breaks;
    this.grave.at(...place, point);
    const origin = this.grave.at(0, 0, 0, new T.Vector3());
    way.copy(this.grave.at(...normal, new T.Vector3())).sub(origin);
    this.view.combatEffects?.burst(point, way, 1);
    this.sound.place?.play("burst", {
      position: point.clone(),
      gain: 1,
      rate: 0.95,
      echo: 0.15,
    });
    const voice = part.type === "runner" ? "scream" : "growl";
    this.sound.horde?.vocal(model, voice, 1, 0.12);
  }
  dispose() {
    for (const { model } of this.bodies) {
      this.view.scene.remove(model);
      releaseZombie(model);
    }
    this.bodies.length = 0;
    this.nearest = Infinity;
  }
}
