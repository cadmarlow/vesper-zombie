import * as T from "three";
import { Spring3 } from "./springs.js";

// What a weapon weighs in the hands. Poses and keyframed actions say where it
// should be, this says how it follows: the muzzle lags when the hands set off
// and swings past when they stop, sinks while only one of them holds it, and
// takes the knocks of the magazine and of the bolt.

/** The weight the figures below were set for, in kilograms. */
const RIFLE = 3.8;
/**
 * Muzzle left behind by a change of speed of the hands, in radians per metre:
 * its mass is ahead of the grip, and a little above.
 */
const LAG = 0.34,
  TIP = 0.15;
/** Part of a turn that the hands fail to pass on at once. */
const SLIP = 0.2;
/** The same for the place of the weapon. */
const DRAG = 0.24;

/**
 * Cues of an action that shake the weapon: pitch, yaw and roll (rad/s), then
 * how fast it is pushed up and back (m/s).
 */
const KNOCKS = {
  magout: [0.14, 0, 0.08, 0.02, 0],
  magin: [0.42, -0.06, -0.14, 0.07, 0],
  release: [-0.5, 0.06, 0.1, 0, -0.07],
  charge: [0.32, 0.12, 0.1, 0, 0.07],
  pumpback: [0.24, 0, 0.06, 0, 0.07],
  pumpforward: [-0.32, 0, -0.06, 0, -0.07],
  boltup: [0, 0, 0.34, 0.02, 0],
  boltback: [0.32, -0.06, 0, 0, 0.07],
  boltforward: [-0.32, 0.04, 0, 0, -0.07],
  boltdown: [0, 0, -0.36, -0.02, 0],
  shell: [0.22, 0, -0.1, 0.03, -0.02],
  // The quarter turn that locks or frees the vial of the eclipse.
  dryfire: [0.04, 0.16, 0.24, 0, 0],
};

const v = new T.Vector3(),
  w = new T.Vector3(),
  q = new T.Quaternion();

export class Heft {
  constructor() {
    /** Pitch, yaw and roll that the weapon is off by. */
    this.turn = new Spring3();
    /** How far it is from where the hands should have it. */
    this.shift = new Spring3(420, 25);
    /** Pitch, yaw and roll of the chest while an arm works. */
    this.lean = new Spring3(34, 10.5);
    this.place = new T.Vector3();
    this.facing = new T.Quaternion();
    this.speed = new T.Vector3();
    this.spin = new T.Vector3();
    this.known = false;
    this.force = 1;
  }

  /**
   * One frame. `place` and `facing`: where the hands carry the weapon. `free`:
   * how far the support hand has left it, 0 to 1. `calm`: little movement.
   */
  update(dt, place, facing, { mass = RIFLE, free = 0, time = 0, calm }) {
    const { turn, shift, lean, speed, spin } = this;
    const heavy = Math.sqrt(mass / RIFLE),
      h = Math.max(dt, 1e-3);
    this.force = calm ? 0.35 : 1;
    turn.k = 150 / heavy;
    turn.c = 0.76 * Math.sqrt(turn.k);
    // What changes the speed of the grip leaves the rest behind.
    v.subVectors(place, this.place).divideScalar(h).clampLength(0, 4);
    q.copy(this.facing).invert().multiply(facing);
    w.set(q.x, q.y, q.z)
      .multiplyScalar((q.w < 0 ? -2 : 2) / h)
      .clampLength(0, 9);
    if (!this.known) {
      v.set(0, 0, 0);
      w.set(0, 0, 0);
    }
    this.known = true;
    this.place.copy(place);
    this.facing.copy(facing);
    speed.subVectors(v, speed).multiplyScalar(this.force);
    spin.subVectors(w, spin).multiplyScalar(this.force * SLIP);
    const lag = LAG * heavy;
    turn.impulse(
      -speed.y * lag - speed.z * TIP * heavy - spin.x,
      speed.x * lag - spin.y,
      -speed.x * lag * 1.5 - spin.z,
    );
    shift.impulse(-speed.x * DRAG, -speed.y * DRAG, -speed.z * DRAG);
    speed.copy(v);
    spin.copy(w);
    // One arm alone: the muzzle sinks and never quite holds still.
    const alone = free * heavy,
      shiver = alone * this.force;
    turn.target.set(
      -0.024 * alone +
        shiver *
          (Math.sin(time * 5.3) * 0.007 + Math.sin(time * 16.7) * 0.0016),
      shiver *
        (Math.sin(time * 4.1 + 1) * 0.008 + Math.sin(time * 13.9) * 0.0014),
      0.012 * alone + shiver * Math.sin(time * 3.3 + 2) * 0.008,
    );
    lean.target.set(-0.007 * free, 0.005 * free, 0.01 * free);
    turn.update(dt);
    shift.update(dt);
    lean.update(dt);
  }

  /** The weapon is out of the hands or out of sight; the chest comes back. */
  rest(dt) {
    this.known = false;
    this.turn.reset();
    this.shift.reset();
    this.speed.set(0, 0, 0);
    this.spin.set(0, 0, 0);
    this.lean.target.set(0, 0, 0);
    return this.lean.update(dt);
  }

  /** Something hits the weapon, or the weapon hits something. */
  knock(cue, mass = RIFLE) {
    const blow = KNOCKS[cue];
    if (!blow) return;
    const [pitch, yaw, roll, up, back] = blow;
    const force = this.force / Math.sqrt(mass / RIFLE);
    this.turn.impulse(pitch * force, yaw * force, roll * force);
    this.shift.impulse(0, up * force, back * force);
    // The chest feels it a little.
    this.lean.impulse(pitch * 0.05, 0, roll * 0.05);
  }
}
