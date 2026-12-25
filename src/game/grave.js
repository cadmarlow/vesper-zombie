import { clamp } from "../logic.js";

// An open grave as whoever fell into it knows it: on their back, their head at
// one end, a strip of sky above. A place in it is written r, y, f: metres to
// the right, above the bottom, and toward the feet.

/** Seconds since the fall at which each thing happens. */
export const SCENE = {
  /** The back meets the bottom. */
  impact: 0.4,
  /** They come out: of the right wall, the left one, the floor, the head end. */
  right: 1.3,
  left: 1.86,
  feet: 2.32,
  behind: 2.9,
  /** Two more lean over the edge, against the sky. */
  rim: 1.7,
  /** The earth comes down, covers the lens, and it is over. */
  earth: 3.75,
  dark: 4.7,
  end: 5.35,
};

/** Where the lens lies, and how far it looks up. */
export const LYING = { r: 0, y: 0.4, f: -0.64, pitch: 0.86 };

/** Smooth from 0 to 1 between two moments. */
export const ramp = (t, from, to) => {
  const k = clamp((t - from) / (to - from), 0, 1);
  return k * k * (3 - 2 * k);
};
/** Violent at first, then held back. */
export const burst = (t, from, to) =>
  1 - (1 - clamp((t - from) / (to - from), 0, 1)) ** 3;

export class Grave {
  /** The body keeps facing about where `yaw` looked when it fell. */
  constructor(pit, yaw) {
    this.pit = pit;
    this.c = Math.cos(pit.yaw);
    this.s = Math.sin(pit.yaw);
    this.end = Math.sin(yaw) * this.s + Math.cos(yaw) * this.c < 0 ? -1 : 1;
    /** Where a camera looks that faces the feet. */
    this.yaw = Math.atan2(this.end * this.s, this.end * this.c);
  }
  /** Writes in `out` where a place of the grave is in the world. */
  at(r, y, f, out) {
    const { pit, end, c, s } = this;
    out.x = pit.x + end * (r * c - f * s);
    out.y = y - pit.depth;
    out.z = pit.z - end * (r * s + f * c);
    return out;
  }
  /** Which place of the grave a point of the world is. */
  within({ x, y, z }) {
    const { pit, end, c, s } = this,
      dx = (x - pit.x) * end,
      dz = (z - pit.z) * end;
    return { r: dx * c - dz * s, y: y + pit.depth, f: -dx * s - dz * c };
  }
  /** Rotation of a model that faces along r and f. */
  facing(r, f) {
    const { end, c, s } = this;
    return Math.atan2(end * (r * c - f * s), -end * (r * s + f * c));
  }
  /** How far something goes from a point before the earth stops it. */
  clearance(origin, direction, most = 12) {
    const from = this.within(origin),
      { w, d, depth } = this.pit,
      along = this.within({
        x: this.pit.x + direction.x,
        y: direction.y - depth,
        z: this.pit.z + direction.z,
      });
    let far = most;
    if (along.y < 0) far = Math.min(far, -from.y / along.y);
    for (const [axis, half] of [
      ["r", w / 2],
      ["f", d / 2],
    ]) {
      if (Math.abs(along[axis]) < 1e-5) continue;
      const t = (Math.sign(along[axis]) * half - from[axis]) / along[axis];
      // Over the edge there is only the night.
      if (from.y + along.y * t < depth) far = Math.min(far, t);
    }
    return Math.max(0, far);
  }
}

/**
 * What tears at the body, one pull after the other: how far each drags the
 * lens (r, y, f) and turns it (yaw, pitch, roll), in radians.
 */
export const PULLS = [
  { at: SCENE.impact, y: -0.12, pitch: 0.3, roll: 0.12 },
  { at: 0.52, y: 0.015, pitch: 0.04, roll: -0.05 },
  { at: 0.75, roll: 0.03 },
  // A hand has found the shoulder.
  { at: 1.66, r: 0.09, y: 0.02, yaw: -0.42, pitch: -0.12, roll: -0.2 },
  { at: 1.9, r: 0.04, yaw: -0.3, pitch: -0.1, roll: -0.1 },
  { at: 2.14, r: -0.11, y: 0.03, yaw: 0.4, pitch: -0.1, roll: 0.24 },
  { at: 2.36, r: -0.05, yaw: 0.2, pitch: -0.2, roll: 0.1 },
  // Both legs.
  { at: 2.62, y: -0.05, f: 0.2, yaw: 0.02, pitch: -0.38, roll: -0.06 },
  { at: 2.85, y: -0.03, f: 0.12, pitch: -0.24, roll: 0.05 },
  // Fingers over the face: the head goes back.
  { at: 3.1, y: -0.06, f: 0.05, yaw: -0.08, pitch: 0.12, roll: -0.1 },
  { at: 3.32, r: 0.08, y: -0.09, f: 0.09, yaw: -0.2, pitch: -0.06, roll: -0.2 },
  { at: 3.52, r: -0.08, y: -0.12, f: 0.12, yaw: 0.2, pitch: -0.12, roll: 0.24 },
  { at: 3.76, r: 0.06, y: -0.16, f: 0.17, yaw: -0.14, roll: -0.16 },
  { at: 4, r: -0.04, y: -0.2, f: 0.2, yaw: 0.1, pitch: 0.06, roll: 0.12 },
  { at: 4.3, y: -0.24, f: 0.22, pitch: 0.02, roll: 0.04 },
];
const AXES = ["r", "y", "f", "yaw", "pitch", "roll"];

/** A body on springs: every pull throws it, then it hangs where it is held. */
export class Struggle {
  constructor() {
    this.next = 0;
    this.goal = [0, 0, 0, 0, 0, 0];
    this.now = [0, 0, 0, 0, 0, 0];
    this.speed = [0, 0, 0, 0, 0, 0];
  }
  /** Returns true when a new pull begins. */
  update(dt, t) {
    let pulled = false;
    while (this.next < PULLS.length && t >= PULLS[this.next].at) {
      const pull = PULLS[this.next++];
      AXES.forEach((axis, i) => (this.goal[i] = pull[axis] ?? 0));
      pulled = true;
    }
    const steps = Math.max(1, Math.ceil(dt * 120)),
      h = dt / steps;
    for (let n = 0; n < steps; n++)
      for (let i = 0; i < 6; i++) {
        this.speed[i] +=
          ((this.goal[i] - this.now[i]) * 420 - this.speed[i] * 19) * h;
        this.now[i] += this.speed[i] * h;
      }
    return pulled;
  }
}
