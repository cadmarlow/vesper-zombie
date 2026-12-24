/** Presentation cadence independent of the display's refresh rate. */
export class FrameClock {
  reset() {
    this.next = undefined;
  }
  accept(now, rate = 60) {
    const interval = 1000 / rate;
    if (this.rate !== rate || this.next === undefined) {
      this.rate = rate;
      this.next = now;
    }
    // Browser timestamps can land just below the deadline. Preserve the
    // fractional deadline instead of drifting to 48 FPS on a 144 Hz display.
    if (now + 0.5 < this.next) return false;
    this.next += interval;
    // A long interruption must not create a burst of catch-up renders.
    if (this.next <= now) this.next = now + interval;
    return true;
  }
}

/**
 * Seconds since the last frame. After a long load or a resume, the browser may
 * stamp the first frame before the run began: time never goes backwards.
 */
export const secondsSince = (last, now) => Math.max(0, (now - last) / 1000);

/** Longest step the rules are made for, and how many one image may take. */
const STEP = 0.05,
  STEPS = 3;
/**
 * The time to simulate before an image, cut in steps. A phone that shows eight
 * images a second still plays at normal speed; a real freeze is not caught up.
 */
export function stepsFor(elapsed) {
  const time = Math.min(elapsed, STEP * STEPS),
    count = Math.max(1, Math.ceil(time / STEP - 1e-6));
  return { time, count, step: time / count };
}
