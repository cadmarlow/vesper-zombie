// What a fight does to a place: rounds in its walls, a grenade in its rooms.
import { join, resolve } from "node:path";
import {
  RATE,
  air,
  body,
  droplet,
  grit,
  mix,
  ramp,
  read,
  strike,
  tape,
  wander,
} from "./synth.mjs";

const SHOTS = resolve(import.meta.dirname, "../../public/audio/armory");
const TAU = 2 * Math.PI;

/** Noise that dies `fall` times a second. */
function burst(out, random, at, level, fall, hz, band = 0) {
  air(out, random, {
    at,
    seconds: 7 / fall,
    ...(band && { kind: "band", q: band }),
    level: (t) => level * Math.exp(-t * fall),
    hz: typeof hz === "function" ? hz : () => hz,
  });
}
/** A round that leaves again, tumbling: its whistle falls as it goes away. */
function whine(out, random, at, level, seconds = random.range(0.36, 0.62)) {
  const high = random.range(2500, 3800),
    low = high * random.range(0.3, 0.46),
    spin = random.range(36, 60),
    start = Math.floor(at * RATE);
  let phase = 0;
  const pitch = (t) => low + (high - low) * Math.exp(-t * 5.5),
    swell = (t) =>
      level *
      Math.min(1, t / 0.02) *
      (1 - t / seconds) ** 1.6 *
      (0.6 + 0.4 * Math.sin(TAU * spin * t));
  for (let i = 0; i < seconds * RATE; i++) {
    const t = i / RATE;
    phase += (TAU * pitch(t)) / RATE;
    out[start + i] +=
      Math.sin(phase + 0.9 * Math.sin(TAU * spin * t)) * swell(t);
  }
  air(out, random, {
    at,
    seconds,
    kind: "band",
    q: 7,
    level: (t) => 1.6 * swell(t),
    hz: pitch,
  });
}
/** Small pieces that land one after the other. */
function shards(out, random, count, seconds, level, [low, high], fall = 0.05) {
  for (let i = 0; i < count; i++) {
    const at = 0.05 + random() ** 1.8 * seconds;
    strike(
      out,
      at,
      body(random, random.range(low, (low + high) / 2), high, 4, fall, 2.2),
      level * random.range(0.25, 1) * (1 - at / seconds / 1.5),
      random,
    );
  }
}
/** Something wet that gives way. */
function squelch(out, random, at, seconds, level) {
  const turn = wander(random, 26);
  air(out, random, {
    at,
    seconds,
    kind: "band",
    q: 3.6,
    level: (t) => level * Math.sin((Math.PI * t) / seconds) ** 1.4,
    hz: (t) => 380 + 1500 * turn(t),
  });
}
function wet(out, random, count, seconds, level) {
  for (let i = 0; i < count; i++)
    mix(out, droplet(random), {
      at: 0.03 + random() ** 1.6 * seconds,
      gain: level * random.range(0.3, 1),
      rate: random.range(0.8, 1.7),
    });
}

export const COMBAT = {
  "hit-plaster": {
    takes: 3,
    peak: 0.8,
    make(random) {
      const out = tape(0.8);
      burst(out, random, 0, 1.2, 130, 2600);
      burst(out, random, 0.003, 0.6, 38, 640);
      strike(out, 0, body(random, 140, 1500, 12, 0.06), 0.5, random);
      grit(out, random, 36, 0.6, 0.17, [1700, 5200]);
      return out;
    },
  },
  "hit-ceramic": {
    takes: 3,
    peak: 0.8,
    make(random) {
      const out = tape(1);
      burst(out, random, 0, 1.1, 250, 7000);
      burst(out, random, 0.002, 0.5, 55, 900);
      strike(out, 0, body(random, 1300, 7400, 10, 0.07, 2), 0.5, random);
      shards(out, random, 11, 0.75, 0.16, [2300, 7600]);
      grit(out, random, 22, 0.55, 0.1, [2600, 6400]);
      return out;
    },
  },
  "hit-stone": {
    takes: 4,
    peak: 0.8,
    make(random) {
      const out = tape(0.95);
      burst(out, random, 0, 1.4, 230, 5200);
      burst(out, random, 0.002, 0.6, 44, 480);
      strike(out, 0, body(random, 300, 3600, 12, 0.035, 1.6), 0.55, random);
      grit(out, random, 24, 0.55, 0.13, [1400, 4600]);
      return out;
    },
  },
  "hit-metal": {
    takes: 4,
    peak: 0.8,
    make(random) {
      const out = tape(1.3),
        sheet = body(random, random.range(330, 520), 6800, 22, 0.42, 1.8);
      burst(out, random, 0, 1, 280, 8000);
      strike(out, 0, sheet, 0.42, random);
      strike(out, random.range(0.03, 0.06), sheet, 0.09, random);
      return out;
    },
  },
  "hit-wood": {
    takes: 3,
    peak: 0.8,
    make(random) {
      const out = tape(0.6);
      burst(out, random, 0, 1.1, 150, 1700);
      strike(out, 0, body(random, 160, 1500, 14, 0.075), 0.9, random);
      shards(out, random, 6, 0.4, 0.09, [900, 3000], 0.025);
      grit(out, random, 14, 0.3, 0.1, [900, 3200]);
      return out;
    },
  },
  "hit-cloth": {
    takes: 2,
    peak: 0.6,
    make(random) {
      const out = tape(0.35);
      burst(out, random, 0, 1, 62, 420);
      burst(out, random, 0, 0.35, 120, 1800);
      return out;
    },
  },
  "hit-earth": {
    takes: 3,
    peak: 0.8,
    make(random) {
      const out = tape(0.7);
      strike(
        out,
        0,
        [
          [random.range(62, 80), 0.13, 1],
          [random.range(105, 130), 0.09, 0.5],
        ],
        1,
        random,
      );
      burst(out, random, 0, 1.1, 52, 480);
      grit(out, random, 44, 0.45, 0.18, [500, 2400]);
      return out;
    },
  },
  "hit-water": {
    takes: 3,
    peak: 0.75,
    make(random) {
      const out = tape(0.9);
      strike(out, 0, [[104, 0.09, 1]], 0.5, random);
      burst(out, random, 0, 1, 15, (t) => 2700 - 3600 * t, 0.8);
      wet(out, random, 14, 0.6, 0.24);
      return out;
    },
  },
  "hit-flesh": {
    takes: 4,
    peak: 0.8,
    make(random) {
      const out = tape(0.5);
      strike(
        out,
        0,
        [
          [random.range(74, 96), 0.09, 1],
          [random.range(140, 180), 0.06, 0.6],
        ],
        0.8,
        random,
      );
      burst(out, random, 0, 1, 80, 950);
      burst(out, random, 0, 0.3, 190, 3800);
      squelch(out, random, 0.012, random.range(0.09, 0.15), 1.1);
      squelch(out, random, random.range(0.14, 0.2), 0.12, 0.28);
      return out;
    },
  },
  "hit-glass": {
    takes: 3,
    peak: 0.75,
    make(random) {
      const out = tape(1.1);
      burst(out, random, 0, 0.9, 260, 8000);
      strike(out, 0, body(random, 2400, 9000, 8, 0.16, 2), 0.4, random);
      shards(out, random, 18, 0.85, 0.2, [2600, 9400], 0.14);
      return out;
    },
  },
  // Acid thrown on a floor: it lands, runs, and eats.
  splat: {
    takes: 3,
    peak: 0.8,
    make(random) {
      const out = tape(1.9),
        boil = wander(random, 34);
      burst(out, random, 0, 1, 42, 620);
      squelch(out, random, 0.01, 0.24, 1.3);
      squelch(out, random, 0.17, 0.2, 0.6);
      wet(out, random, 7, 0.6, 0.09);
      air(out, random, {
        at: 0.08,
        seconds: 1.7,
        kind: "band",
        q: 1.3,
        level: (t) => 0.2 * ramp(t, 0, 0.12) * (1 - t / 1.7) * boil(t) ** 2,
        hz: () => 5400,
      });
      return out;
    },
  },
  // Pressure, then the room it filled. Under it, two of the game's own
  // recorded shots slowed down to the size of a grenade.
  blast: {
    takes: 2,
    peak: 0.86,
    make(random, take) {
      const out = tape(3.4);
      burst(out, random, 0, 2.6, 85, 9000);
      let phase = 0;
      for (let i = 0; i < 1.6 * RATE; i++) {
        const t = i / RATE;
        phase += (TAU * (27 + 78 * Math.exp(-t * 7.5))) / RATE;
        out[i] +=
          2.3 * Math.sin(phase) * Math.min(1, t / 0.003) * Math.exp(-t * 4);
      }
      air(out, random, {
        seconds: 2.4,
        level: (t) => 2.4 * ramp(t, 0, 0.003) * Math.exp(-t * 3.6),
        hz: (t) => 120 + 4200 * Math.exp(-t * 8),
      });
      const roll = wander(random, 7);
      air(out, random, {
        seconds: 3.3,
        level: (t) => 1.1 * ramp(t, 0.05, 0.4) * (1 - t / 3.3) ** 2 * roll(t),
        hz: (t) => 90 + 190 * Math.exp(-t * 1.4),
      });
      for (const [name, rate, gain] of [
        [`shot_requiem-${take + 1}`, 0.44, 1.5],
        [`shot_longinus-${take + 1}`, 0.35, 1.2],
      ]) {
        // Only the report: what follows on the recording is the weapon.
        const shot = read(join(SHOTS, name + ".mp3")).map(
          (v, i) => v * Math.exp((-7 * i) / RATE),
        );
        mix(out, shot, { rate, gain });
      }
      // Too loud for any microphone: it clips softly.
      for (let i = 0; i < out.length; i++) out[i] = Math.tanh(out[i] * 0.62);
      return out;
    },
  },
  // What the blast tore off comes down.
  rubble: {
    takes: 2,
    peak: 0.7,
    make(random) {
      const out = tape(2.8);
      for (let i = 0; i < 44; i++) {
        const at = 0.1 + random() ** 1.5 * 2.2;
        strike(
          out,
          at,
          body(random, random.range(240, 1300), 5200, 5, 0.045, 1.6),
          random.range(0.05, 0.34) * (1 - at / 2.9),
          random,
        );
      }
      grit(out, random, 110, 2.4, 0.16, [1200, 5200]);
      return out;
    },
  },
};

/** What follows a round: heard on top of the blow itself. */
export const AFTERMATH = {
  // It leaves again, flattened, and whistles past.
  ricochet: {
    takes: 5,
    peak: 0.7,
    make(random, take) {
      const seconds = random.range(0.5, 1.05),
        out = tape(seconds + 0.25);
      burst(out, random, 0, 0.5, 420, 8600);
      strike(out, 0, body(random, 1900, 7800, 7, 0.09, 2), 0.18, random);
      whine(out, random, 0.004, 0.55, seconds);
      // Some come apart: a second splinter follows, higher.
      if (take % 2) whine(out, random, 0.03, 0.2, seconds * 0.6);
      return out;
    },
  },
  // Crumbs that reach the floor at the foot of the wall.
  patter: {
    takes: 4,
    peak: 0.6,
    make(random) {
      const out = tape(1.1);
      shards(out, random, 13, 0.8, 0.22, [900, 4800], 0.022);
      shards(out, random, 4, 0.45, 0.4, [420, 2400], 0.035);
      grit(out, random, 40, 0.95, 0.12, [1800, 5600]);
      return out;
    },
  },
  // Dry and hollow: a skull is a box.
  "hit-bone": {
    takes: 3,
    peak: 0.8,
    make(random) {
      const out = tape(0.7);
      burst(out, random, 0, 1, 210, 4600);
      strike(out, 0, body(random, 420, 3400, 9, 0.05, 1.9), 0.95, random);
      strike(
        out,
        random.range(0.018, 0.034),
        body(random, 640, 4200, 6, 0.035, 2),
        0.4,
        random,
      );
      shards(out, random, 9, 0.5, 0.17, [1300, 5200], 0.03);
      grit(out, random, 16, 0.4, 0.1, [2100, 5400]);
      return out;
    },
  },
  // A slab lets go, slides down the wall and breaks on the floor.
  crumble: {
    takes: 3,
    peak: 0.82,
    make(random) {
      const out = tape(2.3),
        fall = random.range(0.36, 0.52),
        slide = wander(random, 30);
      burst(out, random, 0, 0.9, 60, 900);
      air(out, random, {
        seconds: fall + 0.15,
        kind: "band",
        q: 0.9,
        level: (t) => 0.34 * ramp(t, 0, 0.08) * (0.35 + slide(t)),
        hz: (t) => 2100 - 1500 * t,
      });
      strike(out, fall, body(random, 95, 900, 10, 0.09), 0.9, random);
      burst(out, random, fall, 1.3, 42, 1500);
      burst(out, random, fall + 0.05, 0.5, 24, 520);
      for (let i = 0; i < 24; i++) {
        const at = fall + random() ** 1.6 * 1.3;
        strike(
          out,
          at,
          body(random, random.range(320, 1500), 4600, 5, 0.035, 1.7),
          random.range(0.08, 0.36) * (1 - (at - fall) / 1.6),
          random,
        );
      }
      grit(out, random, 90, 1.9, 0.17, [1300, 5200]);
      return out;
    },
  },
};
