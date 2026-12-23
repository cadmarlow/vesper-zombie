import * as T from "three";
import { between, spread } from "./random.js";

// Current that jumps through the air: crooked threads with tendrils, drawn
// anew several times in a tenth of a second, as an arc really does.

const HOT = [9, 22, 20],
  GLOW = [0.08, 1.7, 1.4],
  EMBER = [7, 1.5, 0.22];
const axis = new T.Vector3(),
  across = new T.Vector3(),
  up = new T.Vector3();

/** Two directions square to `axis`. */
function frame() {
  if (Math.abs(axis.y) > 0.9) across.set(1, 0, 0);
  else across.set(0, 1, 0);
  across.cross(axis).normalize();
  up.crossVectors(axis, across);
}
/**
 * Joints of a thread from `a` to `b`. Steps grow from the first by `grow`.
 * `loose(at, step)`: how far a joint strays, `at` metres from the start.
 */
export function crooked(a, b, { step, grow = 1, loose }) {
  axis.subVectors(b, a);
  const reach = axis.length();
  if (!reach) return [a, b];
  axis.divideScalar(reach);
  frame();
  const joints = [a];
  const stray = (vector, by) => vector.multiplyScalar(spread(by));
  for (let at = step * between(0.5, 1.2); at < reach - step * 0.4;) {
    const by = loose(at, step) * Math.min(1, (reach - at) / step);
    joints.push(
      a
        .clone()
        .addScaledVector(axis, at)
        .add(stray(across.clone(), by))
        .add(stray(up.clone(), by)),
    );
    step *= grow;
    at += step * between(0.6, 1.3);
  }
  joints.push(b);
  return joints;
}

export class Discharge {
  /**
   * `after(seconds, act)`: the clock of the owner. `heat`: how much light the
   * film can take before a thread drowns in its own halo.
   */
  constructor(beams, after, { mobile = false, heat = 1 } = {}) {
    Object.assign(this, { beams, after, mobile, heat });
  }
  /** `fade`: what is left of it at the last joint. */
  thread(
    joints,
    { width, life, power = 1, fade = 1, glow = true, color = HOT },
  ) {
    const paint = (light, k) => light.map((v) => v * k);
    for (let i = 1; i < joints.length; i++) {
      const a = joints[i - 1],
        b = joints[i],
        left = 1 + (fade - 1) * ((i - 0.5) / (joints.length - 1)),
        k = this.heat * power * left * between(0.6, 1.3);
      if (glow)
        this.beams.add(a, b, {
          // Wider than long, it would show its square ends.
          width: Math.min(width * 9 * left, a.distanceTo(b) * 1.6),
          life: life * 1.4,
          color: paint(GLOW, k),
        });
      this.beams.add(a, b, {
        width: width * (0.4 + 0.6 * left) * between(0.75, 1.25),
        life,
        color: paint(color, k),
      });
    }
  }
  /**
   * From the barrel to what it burns. `from()`: the end of the barrel, which
   * recoils meanwhile. The eye is beside it and looks along the thread: what
   * strays from the way must stay small, or it would scribble on the target.
   */
  strike(from, to) {
    to = to.clone();
    const once = (life, power, tendrils) => {
      const start = from(),
        joints = crooked(start, to, {
          step: 0.05,
          grow: 1.24,
          loose: (at) => 0.008 + 0.009 * at,
        });
      this.thread(joints, { width: 0.0075, life, power });
      const toward = to.clone().sub(start).normalize();
      for (let i = 0; i < tendrils; i++) {
        const at = joints[1 + Math.floor(Math.random() * (joints.length - 2))];
        if (!at) continue;
        const long = at.distanceTo(start) * between(0.08, 0.3) + 0.04;
        const end = at
          .clone()
          .addScaledVector(toward, long * 1.5)
          .add(axis.set(spread(1), spread(1), spread(1)).multiplyScalar(long));
        this.tendril(at, end, life, power * 0.5);
      }
    };
    once(0.04, 1, this.mobile ? 1 : 5);
    this.after(0.03, () => once(0.04, 0.6, this.mobile ? 0 : 3));
    this.after(0.06, () => once(0.045, 0.34, this.mobile ? 0 : 1));
    this.after(0.095, () => once(0.08, 0.12, 0));
  }
  tendril(from, to, life, power, color) {
    const step = from.distanceTo(to) / 6;
    this.thread(crooked(from, to, { step, loose: () => step * 0.45 }), {
      width: 0.005,
      life,
      power,
      fade: 0.05,
      glow: false,
      color,
    });
  }
  /** One thread between two things that stand close. */
  leap(from, to) {
    [from, to] = [from.clone(), to.clone()];
    for (const [wait, power] of [
      [0.02, 0.8],
      [0.05, 0.5],
      [0.085, 0.2],
    ])
      this.after(wait, () =>
        this.thread(
          crooked(from, to, { step: 0.11, loose: (at, step) => step * 0.3 }),
          { width: 0.006, life: 0.045, power },
        ),
      );
  }
  /**
   * Threads that run over what was struck, looking for a way out. On a wall
   * (`sears`) the first ones leave their path red-hot for a moment.
   */
  crawl(point, normal, reach, sears) {
    const from = point.clone().addScaledVector(normal, 0.015),
      way = normal.clone();
    for (let i = 0; i < (this.mobile ? 4 : 9); i++)
      this.after(i * 0.024, () => {
        axis.copy(way);
        frame();
        const turn = Math.random() * 6.283,
          long = reach * between(0.35, 1) * (1 - i * 0.06);
        const end = from
          .clone()
          .addScaledVector(across, Math.cos(turn) * long)
          .addScaledVector(up, Math.sin(turn) * long);
        if (sears && i < 6)
          this.tendril(from, end, between(0.4, 0.9), 0.8, EMBER);
        end.addScaledVector(way, between(0, 0.12) * reach);
        this.tendril(from, end, 0.07, 0.9 - i * 0.08);
      });
  }
}
