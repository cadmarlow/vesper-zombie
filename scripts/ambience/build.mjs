// Renders public/audio/place (what a building does on its own: bell, thunder,
// doors, metal, lamps; what a fight does to it) and the abbey's bed. No
// recording is involved except the horde's own moans, slowed down, far behind
// the wind, and two of the armory's shots under the blast.
//   node scripts/ambience/build.mjs [name …]
import { mkdirSync, readdirSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { AFTERMATH, COMBAT } from "./combat.mjs";
import { RELIEF } from "./relief.mjs";
import {
  RATE,
  air,
  body,
  creak,
  dice,
  droplet,
  finish,
  grit,
  mix,
  ramp,
  read,
  room,
  strike,
  tape,
  wander,
  write,
} from "./synth.mjs";

const root = resolve(import.meta.dirname, "../..");
const target = join(root, "public/audio/place");
const only = process.argv.slice(2);
const bump = (t, at, width) => Math.exp(-(((t - at) / width) ** 2));

function lungs(random, draw, release, rest) {
  draw *= random.range(0.88, 1.14);
  release *= random.range(0.88, 1.14);
  const out = tape(draw + rest + release + 0.12),
    flutter = wander(random, 14);
  const pass = (at, seconds, mouth, gain, level) => {
    mouth.forEach(([hz, q, share], k) =>
      air(out, random, {
        at,
        seconds,
        kind: "band",
        q,
        level: (t) =>
          gain * share * level(t / seconds) * (0.72 + 0.4 * flutter(t + k)),
        // The throat opens on the way in and closes on the way out.
        hz: (t) =>
          hz * (at ? 1.1 - (0.22 * t) / seconds : 0.88 + (0.24 * t) / seconds),
      }),
    );
  };
  // prettier-ignore
  pass(0, draw, [[790, 2.6, 0.6], [1720, 4.4, 0.75], [2850, 5, 0.42]], 1,
    (x) => Math.sin(Math.PI * x ** 1.35) ** 1.3);
  if (release) {
    // prettier-ignore
    pass(draw + rest, release, [[470, 2, 0.85], [1130, 3.4, 0.5], [2300, 4, 0.2]], 1.15,
      (x) => ramp(x, 0, 0.13) * (1 - x) ** 1.7);
    air(out, random, {
      at: draw + rest,
      seconds: release,
      level: (t) => 0.3 * ramp(t, 0, 0.09) * Math.exp((-4 * t) / release),
      hz: () => 210,
    });
  }
  return out;
}

const SOUNDS = {
  // A great bell, cracked: every partial is doubled and beats.
  bell: {
    takes: 1,
    peak: 0.92,
    make(random) {
      const out = tape(10.5),
        prime = 98;
      for (const [ratio, fall, gain] of [
        [0.5, 10, 0.62],
        [1, 8.5, 0.55],
        [1.183, 7, 0.8],
        [1.506, 4, 0.3],
        [2, 5.2, 0.85],
        [2.514, 2.5, 0.35],
        [2.662, 2.1, 0.3],
        [3.011, 2.5, 0.42],
        [4.166, 1.6, 0.3],
        [5.433, 1, 0.2],
        [6.796, 0.7, 0.12],
        [8.215, 0.5, 0.08],
      ])
        strike(
          out,
          0,
          [
            [prime * ratio, fall, gain],
            [prime * ratio + random.range(0.35, 0.9), fall * 0.9, gain * 0.7],
          ],
          0.3,
          random,
        );
      air(out, random, {
        seconds: 0.25,
        level: (t) => 0.5 * Math.exp(-t * 38),
        hz: () => 2100,
      });
      return out;
    },
  },
  thunder: {
    takes: 3,
    peak: 0.95,
    make(random, take) {
      const seconds = 8.5,
        out = tape(seconds),
        near = take === 0;
      const rolls = Array.from({ length: 9 }, () => [
        random.range(0.15, 5.2),
        random.range(0.16, 0.7),
        random.range(0.3, 1),
      ]);
      const roll = (t) =>
        rolls.reduce((sum, [at, w, g]) => sum + g * bump(t, at, w), 0) *
        Math.exp(-t * 0.42);
      air(out, random, {
        seconds,
        level: (t) => roll(t) * 2.2 * ramp(t, 0, near ? 0.01 : 0.25),
        hz: (t) => 62 + 260 * Math.exp(-t * 0.75),
        q: 0.9,
      });
      air(out, random, {
        seconds,
        level: (t) => roll(t) * 0.5 * Math.exp(-t * 0.8),
        hz: (t) => 170 + 900 * Math.exp(-t * 1.6),
      });
      // Close by, the air tears before it rolls.
      if (near)
        for (let i = 0; i < 26; i++)
          air(out, random, {
            at: random() ** 2 * 0.5,
            seconds: 0.12,
            level: (t) => random.range(0.4, 1) * Math.exp(-t * 46),
            hz: () => 3400,
          });
      return out;
    },
  },
  // Sheet steel thrown shut at the end of a corridor.
  slam: {
    takes: 3,
    make(random) {
      const out = tape(3),
        modes = body(random, random.range(54, 72), 2700, 44, 1.5);
      strike(out, 0, modes, 0.4, random);
      strike(out, random.range(0.07, 0.11), modes, 0.17, random);
      strike(out, random.range(0.19, 0.26), modes, 0.07, random);
      for (const [at, level] of [
        [0, 1.4],
        [0.09, 0.5],
      ])
        air(out, random, {
          at,
          seconds: 0.4,
          level: (t) => level * Math.exp(-t * 17),
          hz: (t) => 240 + 2200 * Math.exp(-t * 26),
        });
      return out;
    },
  },
  // Something heavy and wooden gives way.
  thud: {
    takes: 3,
    make(random) {
      const out = tape(1.7),
        modes = body(random, random.range(46, 60), 950, 22, 0.42);
      strike(out, 0, modes, 0.6, random);
      strike(out, random.range(0.16, 0.3), modes, 0.18, random);
      air(out, random, {
        seconds: 0.5,
        level: (t) => 1.5 * Math.exp(-t * 15),
        hz: (t) => 110 + 700 * Math.exp(-t * 32),
      });
      return out;
    },
  },
  knock: {
    takes: 3,
    make(random, take) {
      const out = tape(2.3),
        metal = take === 1;
      const modes = metal
        ? body(random, 118, 2500, 30, 0.6)
        : body(random, 82, 1500, 24, 0.2);
      let t = 0;
      for (let i = 0; i < 3 + (take === 2); i++) {
        const force = 0.4 + 0.24 * i;
        strike(out, t, modes, force * 0.5, random);
        air(out, random, {
          at: t,
          seconds: 0.2,
          level: (s) => force * 1.2 * Math.exp(-s * 34),
          hz: () => (metal ? 1500 : 620),
        });
        t += random.range(0.34, 0.5);
      }
      return out;
    },
  },
  // A leaf that moves although nobody pushes it.
  creak: {
    takes: 4,
    peak: 0.7,
    make(random, take) {
      const seconds = random.range(1.9, 3.4),
        out = tape(seconds + 0.4),
        drift = wander(random, 2.3),
        press = wander(random, 1.4),
        iron = take % 2 === 1;
      return creak(out, random, {
        seconds,
        pace: (t) =>
          (iron ? 46 : 21) +
          (iron ? 120 : 44) * drift(t) * Math.sin((Math.PI * t) / seconds),
        level: (t) => Math.sin((Math.PI * t) / seconds) * (0.3 + press(t)),
        modes: body(
          random,
          iron ? 620 : 210,
          iron ? 4300 : 2500,
          12,
          iron ? 0.05 : 0.035,
          1.6,
        ),
      });
    },
  },
  // The frame of the building settling.
  groan: {
    takes: 3,
    make(random) {
      const seconds = random.range(4, 5.4),
        out = tape(seconds + 1.6),
        drift = wander(random, 1.1),
        press = wander(random, 0.9);
      creak(out, random, {
        seconds,
        pace: (t) => 8 + 17 * drift(t),
        level: (t) => Math.sin((Math.PI * t) / seconds) ** 0.7 * press(t),
        modes: body(random, random.range(41, 53), 780, 20, 1.1),
      });
      return out;
    },
  },
  chain: {
    takes: 3,
    peak: 0.7,
    make(random) {
      const out = tape(2.8),
        links = Array.from({ length: 5 }, () =>
          body(random, random.range(1500, 2300), 8200, 9, 0.13, 2.2),
        );
      for (let i = 0; i < 44; i++) {
        const t = 2.3 * (0.5 + 0.5 * (random() + random() - 1));
        strike(
          out,
          t,
          links[i % 5],
          random.range(0.05, 0.24) * Math.exp(-Math.abs(t - 0.9)),
          random,
        );
      }
      return out;
    },
  },
  // The small bell over a grave, pulled from below: weak, then frantic.
  tinkle: {
    takes: 3,
    peak: 0.6,
    make(random, take) {
      const out = tape(3.6),
        prime = random.range(1780, 1980),
        shell = [
          [1, 1.5, 0.8],
          [1.0045, 1.35, 0.55],
          [2.09, 0.85, 0.42],
          [2.74, 0.6, 0.3],
          [3.9, 0.34, 0.24],
          [5.35, 0.2, 0.16],
        ].map(([ratio, fall, gain]) => [prime * ratio, fall, gain]);
      const pulls = [3, 5, 8][take % 3];
      let t = 0.05;
      for (let i = 0; i < pulls; i++) {
        const force = random.range(0.4, 1) * (take === 2 ? 1 : 0.8);
        strike(out, t, shell, force * 0.4, random);
        // The clapper bounces back on the other lip.
        strike(out, t + random.range(0.05, 0.11), shell, force * 0.16, random);
        air(out, random, {
          at: t,
          seconds: 0.09,
          level: (at) => 0.05 * force * Math.exp(-at * 60),
          hz: () => 5200,
        });
        t += random.range(0.16, 0.34) + (random() < 0.3 ? 0.3 : 0);
        if (t > 2.3) break;
      }
      return out;
    },
  },
  drip: { takes: 6, peak: 0.6, make: droplet },
  gust: {
    takes: 3,
    make(random) {
      const seconds = random.range(5, 6.4),
        out = tape(seconds),
        push = wander(random, 2.1),
        turn = wander(random, 1.2);
      const swell = (t) =>
        ramp(t, 0, seconds * 0.4) ** 1.6 *
        (1 - ramp(t, seconds * 0.5, seconds)) ** 1.4 *
        (0.45 + 0.75 * push(t));
      air(out, random, {
        seconds,
        level: (t) => swell(t) * 1.4,
        hz: (t) => 130 + 520 * swell(t),
      });
      for (const [hz, gain] of [
        [430, 0.34],
        [610, 0.2],
      ])
        air(out, random, {
          seconds,
          kind: "band",
          q: 13,
          level: (t) => gain * swell(t) ** 2,
          hz: (t) => hz * (0.86 + 0.3 * turn(t)),
        });
      return out;
    },
  },
  // A tube losing its arc: hum, ticks of hot glass, a relay that drops.
  arc: {
    takes: 3,
    peak: 0.7,
    make(random) {
      const seconds = random.range(1.1, 2),
        out = tape(seconds),
        gate = wander(random, 19);
      let last = 0;
      for (let i = 0; i < out.length; i++) {
        const t = i / RATE,
          on = gate(t) > 0.46 ? 1 : 0.05;
        const hum =
          Math.abs(Math.sin(2 * Math.PI * 50 * t)) ** 7 *
          (random() * 2 - 1) *
          0.7;
        last += (hum - last) * 0.45;
        out[i] +=
          (last + 0.2 * Math.sign(Math.sin(2 * Math.PI * 100 * t)) * 0.4) *
          on *
          0.5 *
          (1 - ramp(t, seconds - 0.2, seconds));
      }
      const glass = body(random, 2600, 7400, 7, 0.05, 2);
      for (let i = 0; i < 9; i++)
        strike(out, random() * (seconds - 0.2), glass, 0.12, random);
      strike(
        out,
        seconds - 0.24,
        body(random, 190, 2600, 14, 0.1),
        0.5,
        random,
      );
      return out;
    },
  },
  // Breath shaped like words that are not words.
  whisper: {
    takes: 4,
    peak: 0.75,
    make(random) {
      const seconds = random.range(2.2, 3.6),
        out = tape(seconds),
        VOWELS = [
          [310, 870, 2250],
          [660, 1700, 2400],
          [730, 1090, 2440],
          [300, 2200, 2950],
          [450, 1030, 2380],
        ];
      const syllables = [];
      for (let t = 0.08; t < seconds - 0.3;) {
        const width = random.range(0.07, 0.17);
        syllables.push({
          at: t + width,
          width: width * 0.62,
          vowel: VOWELS[Math.floor(random() * 5)],
          gain: random.range(0.4, 1),
        });
        t += width * 2 + (random() < 0.24 ? 0.26 : 0.02);
      }
      const near = (t) =>
        syllables.reduce((a, b) =>
          Math.abs(a.at - t) < Math.abs(b.at - t) ? a : b,
        );
      const voice = (t) =>
        syllables.reduce((s, x) => s + x.gain * bump(t, x.at, x.width), 0);
      for (let k = 0; k < 3; k++) {
        let hz = 700;
        air(out, random, {
          seconds,
          kind: "band",
          q: [5, 9, 12][k],
          level: (t) => voice(t) * [0.5, 0.42, 0.3][k],
          hz: (t) => (hz += (near(t).vowel[k] - hz) * 0.0011),
        });
      }
      for (const x of syllables)
        if (random() < 0.5)
          air(out, random, {
            at: Math.max(0, x.at - x.width * 2.1),
            seconds: 0.13,
            kind: "band",
            q: 2.2,
            level: (t) => 0.2 * x.gain * Math.sin((Math.PI * t) / 0.13),
            hz: () => random.range(5200, 6000),
          });
      return out;
    },
  },
  // The wearer, through an open mouth: in, then out.
  breath: {
    takes: 3,
    peak: 0.6,
    make: (random) => lungs(random, 1.05, 1.5, 0.2),
  },
  pant: {
    takes: 4,
    peak: 0.7,
    make: (random) => lungs(random, 0.46, 0.6, 0.04),
  },
  gasp: { takes: 2, peak: 0.85, make: (random) => lungs(random, 0.34, 0, 0) },
  // The wearer's own boots: heel, sole, and the dirt between them.
  foot: {
    takes: 6,
    peak: 0.75,
    make(random) {
      const out = tape(0.36),
        sole = random.range(0.045, 0.085);
      strike(
        out,
        0,
        [
          [random.range(88, 112), 0.09, 0.9],
          [random.range(165, 205), 0.07, 0.6],
          [random.range(310, 390), 0.05, 0.36],
          [random.range(620, 840), 0.03, 0.16],
        ],
        0.6,
        random,
      );
      for (const [start, level, hz] of [
        [0, 0.8, 1300],
        [sole, 0.4, 2100],
      ])
        air(out, random, {
          at: start,
          seconds: 0.06,
          level: (t) => level * Math.exp(-t * 90),
          hz: () => hz,
        });
      grit(out, random, 16, 0.2, 0.14, [2600, 6200]);
      return out;
    },
  },
  mud: {
    takes: 5,
    peak: 0.7,
    make(random) {
      const out = tape(0.45);
      strike(out, 0, [[random.range(58, 80), 0.13, 1]], 0.7, random);
      air(out, random, {
        seconds: 0.1,
        level: (t) => 0.7 * Math.exp(-t * 48),
        hz: () => 420,
      });
      grit(out, random, 46, 0.26, 0.2, [700, 3200]);
      air(out, random, {
        at: 0.13,
        seconds: 0.2,
        kind: "band",
        q: 3,
        level: (t) => 0.16 * Math.sin((Math.PI * t) / 0.2),
        hz: (t) => 480 + 3300 * t,
      });
      return out;
    },
  },
  wade: {
    takes: 5,
    peak: 0.75,
    make(random) {
      const out = tape(0.7);
      strike(out, 0, [[96, 0.08, 1]], 0.4, random);
      air(out, random, {
        seconds: 0.4,
        kind: "band",
        q: 0.8,
        level: (t) => 0.8 * ramp(t, 0, 0.012) * Math.exp(-t * 13),
        hz: (t) => 2300 - 2600 * t,
      });
      for (let i = 0; i < 8; i++)
        mix(out, droplet(random), {
          at: random.range(0.04, 0.34),
          gain: random.range(0.05, 0.2),
          rate: random.range(0.7, 1.4),
        });
      return out;
    },
  },
  // Straps, a buckle, the harness of the camera.
  gear: {
    takes: 4,
    peak: 0.5,
    make(random) {
      const out = tape(0.42);
      for (let i = 0; i < 7; i++) {
        const seconds = random.range(0.03, 0.08);
        air(out, random, {
          at: random() * 0.28,
          seconds,
          kind: "band",
          q: 0.9,
          level: (t) => 0.4 * Math.sin((Math.PI * t) / seconds),
          hz: () => random.range(1500, 3400),
        });
      }
      for (let i = 0; i < 2; i++)
        strike(
          out,
          random() * 0.25,
          body(random, 2700, 6800, 5, 0.04, 2),
          0.12,
          random,
        );
      return out;
    },
  },
  heart: {
    takes: 1,
    peak: 0.95,
    make(random) {
      const out = tape(0.62);
      for (const [at, gain, from, to] of [
        [0, 1, 66, 36],
        [0.19, 0.66, 78, 44],
      ]) {
        const start = Math.floor(at * RATE);
        let phase = 0;
        for (let i = 0; i < 0.2 * RATE; i++) {
          const t = i / RATE;
          phase +=
            (2 * Math.PI * (to + (from - to) * Math.exp(-t * 22))) / RATE;
          out[start + i] +=
            Math.sin(phase) * gain * Math.min(1, t / 0.012) * Math.exp(-t * 21);
        }
        air(out, random, {
          at,
          seconds: 0.09,
          level: (t) => gain * 0.5 * Math.exp(-t * 52),
          hz: () => 150,
        });
      }
      return out;
    },
  },
  glass: {
    takes: 3,
    peak: 0.7,
    make(random) {
      const out = tape(1.7);
      for (let i = 0; i < 26; i++)
        strike(
          out,
          random() ** 2.2 * 1.1,
          body(random, random.range(2100, 3800), 9800, 6, 0.22, 2),
          random.range(0.04, 0.3) * (i ? 0.7 : 1.6),
          random,
        );
      air(out, random, {
        seconds: 0.2,
        kind: "band",
        q: 0.8,
        level: (t) => 0.8 * Math.exp(-t * 30),
        hz: () => 4600,
      });
      return out;
    },
  },
  // Iron pulled across a floor, by something that does not lift its feet.
  scrape: {
    takes: 3,
    peak: 0.75,
    make(random) {
      const seconds = random.range(2.4, 3.6),
        out = tape(seconds + 0.5),
        drift = wander(random, 3),
        pull = wander(random, 1.3);
      const level = (t) =>
        Math.sin((Math.PI * t) / seconds) ** 0.6 * ramp(pull(t), 0.22, 0.75);
      creak(out, random, {
        seconds,
        pace: (t) => 70 + 130 * drift(t),
        level,
        modes: body(random, 260, 4600, 18, 0.05, 1.7),
      });
      air(out, random, {
        seconds,
        kind: "band",
        q: 1.1,
        level: (t) => level(t) * 0.12,
        hz: (t) => 900 + 900 * drift(t),
      });
      return out;
    },
  },
  ...COMBAT,
  // A body in heavy clothes, close to the ear: it jumps, lands, wriggles.
  cloth: {
    takes: 4,
    peak: 0.6,
    make(random) {
      const seconds = random.range(0.34, 0.6),
        out = tape(seconds + 0.15),
        rub = wander(random, 34),
        fold = wander(random, 11);
      const level = (t) =>
        ramp(t, 0, 0.05) * (1 - t / seconds) ** 1.5 * (0.35 + rub(t));
      air(out, random, {
        seconds,
        kind: "band",
        q: 0.9,
        level: (t) => level(t) * fold(t) * 1.4,
        hz: (t) => 700 + 2300 * fold(t),
      });
      air(out, random, {
        seconds,
        level: (t) => 0.7 * level(t),
        hz: (t) => 240 + 260 * fold(t + 3),
      });
      // Buckles and pouches follow a little later.
      for (let i = 0; i < 3; i++)
        strike(
          out,
          random.range(0.04, 0.24),
          body(random, 1500, 5200, 4, 0.05, 1.8),
          random.range(0.02, 0.07),
          random,
        );
      return out;
    },
  },
  // Somebody who can no longer stand pulls themselves along the ground.
  drag: {
    takes: 4,
    peak: 0.7,
    make(random) {
      const seconds = random.range(0.75, 1.05),
        out = tape(seconds + 0.3),
        catches = wander(random, 21),
        weight = wander(random, 5);
      const pull = (t) =>
        Math.sin(Math.PI * Math.min(1, t / seconds) ** 0.7) ** 1.2;
      air(out, random, {
        seconds,
        level: (t) => pull(t) * (0.4 + 0.8 * catches(t)),
        hz: (t) => 260 + 520 * weight(t),
      });
      air(out, random, {
        seconds,
        kind: "band",
        q: 1.3,
        level: (t) => 0.32 * pull(t) * catches(t + 2),
        hz: (t) => 1500 + 1700 * weight(t + 1),
      });
      grit(out, random, 90, seconds, 0.22, [900, 5200]);
      strike(out, 0.02, [[random.range(66, 84), 0.14, 1]], 0.5, random);
      return out;
    },
  },
  // Something comes out of a wall of earth, all at once.
  burst: {
    takes: 3,
    peak: 0.95,
    make(random) {
      const out = tape(1.9);
      strike(
        out,
        0,
        [
          [random.range(44, 56), 0.34, 1],
          [random.range(74, 96), 0.2, 0.8],
          [random.range(150, 190), 0.1, 0.4],
        ],
        1.1,
        random,
      );
      const tear = wander(random, 40);
      air(out, random, {
        seconds: 0.55,
        level: (t) => 1.5 * Math.exp(-t * 8) * (0.5 + tear(t)),
        hz: (t) => 420 + 1700 * Math.exp(-t * 14),
      });
      // Roots snap one after the other.
      for (let i = 0; i < 7; i++) {
        const at = random() ** 1.3 * 0.5;
        strike(
          out,
          at,
          body(random, random.range(420, 900), 5400, 7, 0.05, 1.9),
          random.range(0.2, 0.62),
          random,
        );
        air(out, random, {
          at,
          seconds: 0.02,
          level: (t) => 0.7 * Math.exp(-t * 320),
          hz: () => 7000,
        });
      }
      // What it pushed out of its way rains down.
      grit(out, random, 260, 1.7, 0.34, [380, 2900]);
      for (let i = 0; i < 16; i++)
        strike(
          out,
          0.12 + random() ** 1.4 * 1.4,
          [[random.range(110, 260), 0.05, 1]],
          random.range(0.05, 0.24),
          random,
        );
      return out;
    },
  },
  // Spadefuls that close over the microphone. Each takes some of the world
  // away; after the last one there is only the blood in the ears.
  bury: {
    takes: 1,
    peak: 0.95,
    make(random) {
      const seconds = 2.6,
        out = tape(seconds);
      const falls = [0.03, 0.27, 0.46, 0.66, 0.85, 1.04, 1.27];
      falls.forEach((at, k) => {
        // Under more and more earth, the next one is duller.
        const over = k / (falls.length - 1),
          dull = 1 - 0.86 * over ** 0.7;
        strike(
          out,
          at,
          [
            [random.range(48, 62), 0.3, 1],
            [random.range(84, 112), 0.16, 0.7],
          ],
          0.75 + 0.45 * over,
          random,
        );
        air(out, random, {
          at,
          seconds: 0.5,
          level: (t) =>
            (1.35 - 0.4 * over) * ramp(t, 0, 0.012) * Math.exp(-t * 11),
          hz: (t) => 160 + 2900 * dull * Math.exp(-t * 9),
        });
        for (let i = 0; i < 46 * dull; i++) {
          const late = at + random() ** 1.6 * 0.42,
            length = random.range(0.004, 0.013),
            hz = random.range(260, 700 + 3800 * dull),
            gain = 0.34 * dull * random.range(0.3, 1);
          air(out, random, {
            at: late,
            seconds: length,
            kind: "band",
            q: 1.5,
            level: (t) => gain * Math.sin((Math.PI * t) / length),
            hz: () => hz,
          });
        }
      });
      // The weight settles.
      const settle = wander(random, 7);
      air(out, random, {
        at: 0.9,
        seconds: 1.6,
        level: (t) =>
          0.9 * ramp(t, 0, 0.3) * (1 - t / 1.6) ** 1.4 * (0.4 + settle(t)),
        hz: () => 130,
      });
      return out;
    },
  },
  ...AFTERMATH,
  ...RELIEF,
};

const manifest = {};
mkdirSync(target, { recursive: true });
let seed = 4101;
for (const [name, { takes, peak = 0.85, make }] of Object.entries(SOUNDS)) {
  manifest[name] = [];
  for (let i = 0; i < takes; i++) {
    const random = dice((seed += 7919)),
      file = `${name}-${i + 1}.mp3`;
    manifest[name].push(file);
    if (only.length && !only.includes(name)) continue;
    const [clip] = finish([make(random, i)], { peak, fade: 0.08 });
    write(join(target, file), [clip], "80k");
  }
}
writeFileSync(
  join(target, "manifest.json"),
  JSON.stringify(manifest, null, 1) + "\n",
);

/**
 * Forty seconds that loop without a seam: the end is folded over the start,
 * then one second of the loop is repeated on each side of the file so that
 * no encoder delay can be heard.
 */
if (!only.length || only.includes("bed")) {
  const LOOP = 40,
    FOLD = 6,
    random = dice(8117),
    total = LOOP + FOLD;
  const channels = [0, 1].map(() => {
    const out = tape(total),
      push = wander(random, 0.42),
      turn = wander(random, 0.3),
      flutter = wander(random, 2.4);
    const swell = (t) => push(t) ** 1.7 * (0.8 + 0.35 * flutter(t));
    air(out, random, {
      seconds: total,
      level: (t) => 0.3 + 0.85 * swell(t),
      hz: (t) => 120 + 330 * swell(t),
    });
    // Broken tracery sings when the wind leans on it.
    for (const [hz, gain] of [
      [392, 0.34],
      [523, 0.2],
      [741, 0.1],
    ])
      air(out, random, {
        seconds: total,
        kind: "band",
        q: 17,
        level: (t) => gain * swell(t) ** 2.4,
        hz: (t) => hz * (0.9 + 0.2 * turn(t)),
      });
    return out;
  });
  const far = tape(total);
  const bank = join(root, "public/audio/horde");
  const moans = ["moan", "female"].flatMap((kind) =>
    readdirSync(join(bank, kind))
      .filter((file) => file.endsWith(".mp3"))
      .map((file) => read(join(bank, kind, file)))
      .filter((clip) => clip.length > 0.8 * RATE),
  );
  for (let t = 0.5; t < total - 5; t += random.range(2.4, 5.2))
    mix(far, moans[Math.floor(random() * moans.length)], {
      at: t,
      gain: random.range(0.12, 0.3),
      rate: random.range(0.38, 0.56),
    });
  for (let i = 0; i < 7; i++)
    mix(far, SOUNDS.creak.make(random, 0), {
      at: random() * (total - 4),
      gain: 0.03,
      rate: 0.6,
    });
  for (let i = 0; i < 16; i++)
    mix(far, droplet(random), {
      at: random() * (total - 1),
      gain: random.range(0.03, 0.12),
    });
  const hall = room(far, { seconds: 6.5, tone: 0.22, size: 1.6, tail: 0 });
  const n = LOOP * RATE,
    fold = FOLD * RATE;
  const loop = channels.map((wind, k) => {
    const out = new Float32Array(n + 2 * RATE);
    const sum = (i) => wind[i] * 0.55 + hall[k][i] * 0.8;
    for (let i = 0; i < out.length; i++) {
      const at = (i - RATE + n) % n;
      const w = at < fold ? at / fold : 1;
      out[i] = sum(at) * Math.sqrt(w);
      if (at < fold) out[i] += sum(at + n) * Math.sqrt(1 - w);
    }
    return out;
  });
  finish(loop, { peak: 0.8, fade: 0 });
  write(join(root, "public/audio/abbey.mp3"), loop, "112k");
}
console.log("place:", Object.values(manifest).flat().length, "clips");
