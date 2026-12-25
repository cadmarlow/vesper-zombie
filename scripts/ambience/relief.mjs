// What hangs in the air and waits for somebody, and what a wounded one does
// at a first-aid post: glass, steel, rubber, skin.
import { air, body, grit, ramp, strike, tape, wander, RATE } from "./synth.mjs";

/** Glass that sings: pairs of partials that beat against each other. */
function halo(out, { at = 0, seconds, notes, gain, level, bend = null }) {
  const start = Math.floor(at * RATE),
    count = Math.min(out.length - start, Math.floor(seconds * RATE));
  for (const [hz, share, beat] of notes)
    for (const side of [-1, 1]) {
      let phase = side * hz;
      for (let i = 0; i < count; i++) {
        const t = i / RATE;
        phase +=
          (2 * Math.PI * (hz + (side * beat) / 2) * (bend ? bend(t) : 1)) /
          RATE;
        out[start + i] += Math.sin(phase) * gain * share * level(t);
      }
    }
  return out;
}
/** A small steel part that catches: two dry clicks, a hair apart. */
function click(out, random, at, gain, low = 1500) {
  strike(out, at, body(random, low, low * 5, 8, 0.03, 2.4), gain, random);
  strike(
    out,
    at + random.range(0.016, 0.03),
    body(random, low * 1.3, low * 6, 6, 0.02, 2.4),
    gain * 0.6,
    random,
  );
}

export const RELIEF = {
  // Something wakes and leaves the ground: a breath drawn in by glass.
  rise: {
    takes: 2,
    peak: 0.7,
    make(random) {
      const out = tape(2.3),
        push = wander(random, 9);
      halo(out, {
        seconds: 2.2,
        gain: 0.3,
        // prettier-ignore
        notes: [[196, 0.9, 0.7], [294, 0.55, 1.1], [441, 0.42, 1.7], [662, 0.24, 2.3], [1176, 0.1, 3.1]],
        level: (t) =>
          ramp(t, 0, 0.75) ** 1.6 * Math.exp(-Math.max(0, t - 0.75) * 2.4),
        bend: (t) => 0.84 + 0.16 * ramp(t, 0, 0.8) ** 0.6,
      });
      air(out, random, {
        seconds: 1.5,
        kind: "band",
        q: 1.5,
        level: (t) =>
          0.5 *
          ramp(t, 0, 0.7) ** 2 *
          (1 - ramp(t, 0.7, 1.45)) *
          (0.6 + 0.5 * push(t)),
        hz: (t) => 320 + 1900 * ramp(t, 0, 0.8) ** 2,
      });
      strike(out, 0.72, body(random, 2100, 9000, 11, 0.5, 2.6), 0.08, random);
      return out;
    },
  },
  // It hangs there: a slow beat, for whoever listens.
  hover: {
    takes: 2,
    peak: 0.5,
    make(random) {
      const out = tape(3.3),
        breath = wander(random, 5);
      const swell = (t) =>
        Math.sin(Math.PI * ramp(t, 0, 3.2)) ** 1.7 * (0.8 + 0.3 * breath(t));
      halo(out, {
        seconds: 3.2,
        gain: 0.26,
        // prettier-ignore
        notes: [[196, 0.9, 0.6], [293, 0.6, 0.9], [440, 0.3, 1.3], [880, 0.08, 2.1]],
        level: swell,
      });
      air(out, random, {
        seconds: 3.2,
        kind: "band",
        q: 2.2,
        level: (t) => 0.13 * swell(t),
        hz: (t) => 760 + 260 * breath(t * 0.5),
      });
      return out;
    },
  },
  // Taken: it rushes in, then is felt in the chest.
  gather: {
    takes: 2,
    peak: 0.86,
    make(random) {
      const out = tape(1.7);
      air(out, random, {
        seconds: 0.34,
        kind: "band",
        q: 1.1,
        level: (t) => 0.9 * ramp(t, 0, 0.27) ** 2.2 * (1 - ramp(t, 0.29, 0.34)),
        hz: (t) => 500 + 5200 * ramp(t, 0, 0.3) ** 2,
      });
      strike(
        out,
        0.29,
        [
          [52, 0.55, 1],
          [78, 0.4, 0.6],
          [117, 0.25, 0.3],
        ],
        0.95,
        random,
      );
      halo(out, {
        at: 0.28,
        seconds: 1.4,
        gain: 0.2,
        // prettier-ignore
        notes: [[392, 0.8, 1.2], [588, 0.6, 1.9], [882, 0.4, 2.6], [1323, 0.22, 3.4]],
        level: (t) => ramp(t, 0, 0.012) * Math.exp(-t * 3.6),
      });
      strike(out, 0.3, body(random, 2600, 9800, 12, 0.6, 2.8), 0.12, random);
      return out;
    },
  },
  // The syringe leaves the clips of the rack: spring steel, then glass.
  unclip: {
    takes: 2,
    peak: 0.7,
    make(random) {
      const out = tape(0.75);
      click(out, random, 0, 0.8, 1700);
      strike(out, 0.06, body(random, 2300, 9000, 9, 0.22, 2.6), 0.4, random);
      click(out, random, 0.11, 0.35, 2300);
      grit(out, random, 10, 0.3, 0.05, [2600, 7000]);
      return out;
    },
  },
  // The cap of the needle, pulled off with the teeth.
  uncap: {
    takes: 1,
    peak: 0.6,
    make(random) {
      const out = tape(0.5);
      air(out, random, {
        seconds: 0.09,
        kind: "band",
        q: 2.4,
        level: (t) => 0.35 * ramp(t, 0, 0.07) ** 2,
        hz: (t) => 900 + 5200 * t,
      });
      strike(out, 0.09, body(random, 850, 5200, 9, 0.035, 2.2), 0.9, random);
      strike(out, 0.24, body(random, 1900, 7600, 6, 0.05, 2.2), 0.14, random);
      return out;
    },
  },
  // Cloth, then skin: a short dull punch, and what gives way under it.
  prick: {
    takes: 2,
    peak: 0.85,
    make(random) {
      const out = tape(0.6);
      strike(
        out,
        0,
        [
          [92, 0.09, 1],
          [148, 0.07, 0.6],
          [240, 0.04, 0.3],
        ],
        0.9,
        random,
      );
      air(out, random, {
        seconds: 0.07,
        level: (t) => 0.8 * Math.exp(-t * 60),
        hz: () => 900,
      });
      air(out, random, {
        at: 0.018,
        seconds: 0.09,
        kind: "band",
        q: 3,
        level: (t) => 0.32 * Math.exp(-t * 42),
        hz: (t) => 3600 - 14000 * t,
      });
      strike(out, 0.03, body(random, 2900, 8800, 6, 0.1, 2.6), 0.1, random);
      return out;
    },
  },
  // Rubber along wet glass, and what it drives in.
  plunge: {
    takes: 2,
    peak: 0.6,
    make(random) {
      const out = tape(1.35),
        slip = wander(random, 46),
        slow = wander(random, 7);
      const push = (t) => ramp(t, 0, 0.1) * (1 - ramp(t, 0.92, 1.12));
      air(out, random, {
        seconds: 1.15,
        kind: "band",
        q: 5,
        level: (t) => 0.3 * push(t) * slip(t) ** 1.6,
        hz: (t) => 1350 + 900 * ramp(t, 0, 1.1) + 300 * slow(t),
      });
      air(out, random, {
        seconds: 1.15,
        kind: "band",
        q: 1.6,
        level: (t) => 0.34 * push(t) * (0.5 + 0.5 * slow(t)),
        hz: (t) => 420 + 160 * slow(t * 1.7),
      });
      // It touches the bottom.
      strike(out, 1.08, body(random, 1300, 6200, 8, 0.05, 2.4), 0.42, random);
      return out;
    },
  },
};
