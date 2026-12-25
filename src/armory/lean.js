import * as T from "three";
import { handsPlace } from "./places.js";
import { clench, path } from "./gesture.js";

// The support hand on the obstacle that the body goes over. The stone does not
// move: the palm comes down on one point of the world and keeps to it, whatever
// the eyes do above, then pushes off and goes back to the weapon.

/** Knuckles above what the palm lies on: half a glove. */
const THICK = 0.021;
/** Shares of a vault: the palm leaves the stone, the weapon has it back. */
const OFF = 0.6,
  HOME = 1.12;

/** Flat on a slab, the fingers wide. */
const FLAT = {
  index: [0.02, 0.1, 0.06],
  middle: [0, 0.1, 0.06],
  ring: [0.02, 0.12, 0.06],
  pinky: [0.05, 0.16, 0.08],
  thumb: [0.05, 0.42, 0.02, 0.04],
  spread: 0.9,
};
/** Over the edge of a headstone. */
const HOOKED = {
  index: [0.62, 0.5, 0.24],
  middle: [0.7, 0.5, 0.24],
  ring: [0.7, 0.5, 0.24],
  pinky: [0.62, 0.5, 0.24],
  thumb: [0.2, 0.3, 0.2, 0.1],
  spread: 0.5,
};
/** On its way: open, a little raised. */
const OPEN = {
  index: [-0.08, 0.12, 0.08],
  middle: [-0.1, 0.12, 0.08],
  ring: [-0.08, 0.14, 0.08],
  pinky: [-0.05, 0.18, 0.1],
  thumb: [0.1, 0.38, 0.05, 0.05],
  spread: 0.8,
};

const f = new T.Vector3(),
  l = new T.Vector3(),
  n = new T.Vector3(),
  p = new T.Vector3(),
  turn = new T.Quaternion();

/** One vault, as a gesture of the support hand: see offhand.js. */
export class Lean {
  /** `vault`: see Footwork.startVault; `view`: its two cameras. */
  constructor(vault, view) {
    const { palm, duration } = vault;
    this.vault = vault;
    this.view = view;
    this.prop = null;
    this.taken = palm.time;
    this.back = OFF * duration;
    this.away = [OFF * duration, HOME * duration];
    this.length = HOME * duration;
    /** The hand of somebody who leans on it is square to the arm. */
    this.wrist = 1.35;
    this.fingers = clench(
      [0, OPEN],
      [0.7 * this.taken, OPEN],
      [1.05 * this.taken, palm.edge ? HOOKED : FLAT],
      [this.away[0], palm.edge ? HOOKED : FLAT],
      [this.length, OPEN],
    );
    this.shoulder = path([
      [0, 0, -0.05, 0.05],
      [this.taken, 0.04, -0.1, -0.1],
      [this.length, 0, -0.1, 0.05],
    ]);
    this.pole = path([
      [0, -0.8, -0.5, 0.3],
      [this.length, -0.8, -0.5, 0.3],
    ]);
    const { duration: d } = vault;
    // The other hand keeps the weapon up by itself, canted and out of the way.
    this.weapon = path([
      [0, 0, 0, 0, 0, 0, 0],
      [0.26 * d, 0.045, -0.005, 0.03, 0.1, -0.05, -0.55],
      [0.6 * d, 0.055, 0.01, 0.045, 0.16, -0.06, -0.62],
      [HOME * d, 0, 0, 0, 0, 0, 0],
    ]);
  }
  /** The camera already goes with the body: see PlayerMovement. */
  lean(_, out) {
    out[0] = out[1] = out[2] = 0;
    return out;
  }
  /** Knuckles, forward and lateral axes of the hand among the hands. */
  hand(t, out) {
    const { point, normal, heading } = this.vault.palm,
      { camera } = this.view;
    p.copy(point).addScaledVector(normal, THICK);
    // It comes down on the stone, it does not slide onto it.
    const up = 1 - Math.min(1, t / this.taken);
    p.addScaledVector(normal, 0.16 * up);
    handsPlace(p, this.view);
    turn.copy(camera.quaternion).invert();
    n.copy(normal).applyQuaternion(turn);
    f.copy(heading).applyQuaternion(turn);
    f.addScaledVector(n, -f.dot(n)).normalize();
    // Palm down, the thumb side of a left hand is on the right.
    l.crossVectors(f, n);
    out[0] = p.x;
    out[1] = p.y;
    out[2] = p.z;
    f.toArray(out, 3);
    l.toArray(out, 6);
    return out;
  }
}
