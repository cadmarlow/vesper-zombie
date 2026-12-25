import * as T from "three";
import { Grave, LYING, SCENE, Struggle, ramp } from "../game/grave.js";
import { Keepers } from "../game/keepers.js";
import { J } from "../horde/pose.js";

/**
 * What is heard from the edge, besides the dead: seconds since the fall, whose
 * sound it is, its name, how loud and how high.
 */
const CUES = [
  [SCENE.impact, "place", "thud", 1, 0.72],
  [SCENE.impact, "place", "rubble", 0.6, 1],
  [0.75, "place", "gasp", 1, 1.05],
  [1.66, "place", "cloth", 1, 0.9],
  [1.9, "place", "gasp", 1, 1.18],
  [2.14, "place", "cloth", 1, 0.86],
  [2.62, "place", "cloth", 1, 0.94],
  [2.8, "place", "gasp", 1, 0.94],
  [3.05, "horde", "flesh", 0.8, 0.86],
  [3.52, "horde", "flesh", 1, 0.8],
  [3.76, "horde", "flesh", 1, 0.74],
  [SCENE.earth, "place", "bury", 1, 1],
];
/** When clods come down from the edge, and how many. */
const FALLS = [
  [1.05, 5],
  [SCENE.earth, 14],
  [4.05, 18],
];
const UP = new T.Vector3(0, 1, 0);
const place = new T.Vector3();

/**
 * A teammate whom an open grave is taking, as seen from its edge. Nobody sends
 * anything about it: they are known to lie at the bottom of a pit, and the
 * scene has its own clock. The dead who hold them are those that they see.
 */
export class TeammateBurial {
  constructor(context, pit, yaw) {
    this.context = context;
    this.grave = new Grave(pit, yaw);
    this.keepers = new Keepers(context, this.grave);
    this.struggle = new Struggle();
    this.lens = new T.Vector3();
    this.time = SCENE.impact;
    this.cue = this.fall = 0;
  }
  /** Lays the body at the bottom, and lets what lies there have it. */
  update(dt, model) {
    const { grave, struggle, lens } = this,
      { sound, view } = this.context,
      { rig } = model.userData.motion;
    this.time += dt;
    const t = this.time;
    struggle.update(dt, t);
    const [r, y, f] = struggle.now;
    grave.at(LYING.r + r, Math.max(0.12, LYING.y + y), LYING.f + f, lens);
    // The head is where the lens would be; in the end the earth has it all.
    const head = rig.p[J.head * 3 + 2];
    grave.at(
      r,
      y * 0.6 - 0.6 * ramp(t, SCENE.earth, SCENE.end),
      LYING.f + f - head,
      model.position,
    );
    model.rotation.y = grave.yaw + Math.PI;
    this.keepers.update(dt, t, lens);
    while (this.cue < CUES.length && t >= CUES[this.cue][0]) {
      const [, whose, name, gain, rate] = CUES[this.cue++];
      sound?.[whose]?.play(name, {
        position: lens.clone(),
        gain,
        rate,
        echo: 0.12,
      });
    }
    while (this.fall < FALLS.length && t >= FALLS[this.fall][0]) {
      const [, count] = FALLS[this.fall++];
      grave.at(0, 2, -0.3, place);
      view.combatEffects?.pour(place.clone(), count, lens);
    }
  }
  /** The ground has spat them out, there. */
  release({ x, y, z }) {
    const { sound, view } = this.context;
    place.set(x, y + 0.1, z);
    view.combatEffects?.burst(place, UP, 1);
    sound?.place?.play("burst", {
      position: place.clone(),
      gain: 0.9,
      rate: 0.88,
      echo: 0.2,
    });
  }
  dispose() {
    this.keepers.dispose();
  }
}
