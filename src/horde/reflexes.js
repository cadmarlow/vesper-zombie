import { hordeRandom } from "../content/horde.js";
import { COUNT, J } from "./pose.js";

// What each body adds to the captured motion: a posture of its own, loose
// parts that lag behind the trunk, nerves that misfire, and the shock of the
// rounds that hit it. Posture and spasms derive from the network id and the
// clock alone, so host and guests see the same body do the same thing.
//
// Everything is written as rotation vectors in the body's own axes
// (x: pitch forward, y: turn left, z: lean right), one per joint.

const clamp = (n, a, b) => Math.max(a, Math.min(b, n));
const ease = (a, b, x) => {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};
/** Rises within `up` seconds, holds, and is gone after `hold` + `down`. */
const pulse = (t, up, hold, down) =>
  ease(0, up, t) * (1 - ease(up + hold, up + hold + down, t));

/** What tells one body from the next. */
export function character(id) {
  const r = (salt) => hordeRandom(id, 400 + salt);
  const side = r(0) < 0.5 ? -1 : 1;
  return {
    side,
    /** Head fallen to one shoulder, chin up or down. */
    tilt: side * (0.04 + 0.3 * r(1) ** 2),
    nod: 0.16 * (r(2) - 0.5),
    /** Spine bent forward, wrung round, collapsed to one side. */
    hunch: -0.03 + 0.15 * r(3),
    wring: 0.2 * (r(4) - 0.5),
    list: 0.16 * (r(5) - 0.5),
    /** One shoulder hangs lower than the other. */
    droop: (r(6) < 0.5 ? -1 : 1) * 0.16 * r(7),
    stride: 0.94 + 0.12 * r(8),
    /** How firmly the eyes hold their prey while the body sways. */
    stare: 0.55 + 0.4 * r(9),
    /** Loose joints overshoot more. */
    slack: 0.24 + 0.26 * r(10),
    mouth: 0.03 + 0.16 * r(11),
    /** Seconds between two chances for the nerves to misfire. */
    calm: 2.1 + 2.6 * r(12),
    slow: 0.9 + 0.35 * r(13),
    /** The arm that goes for the prey first, and how far the other follows. */
    lead: r(14) < 0.5 ? "L" : "R",
    other: 0.15 + 0.75 * r(15),
  };
}

// ---------------------------------------------------------------------------
// Springs

// Stiffness (rad/s), damping (0: as loose as the body is) and the furthest it
// goes (radians, metres for the sink), however many rounds hit it.
const TUNING = {
  leanX: [8, 0.75, 0.4],
  leanZ: [8, 0.75, 0.4],
  sink: [11, 0.7, 0.16],
  spineX: [13, 0.5, 0.6],
  spineY: [14, 0.45, 0.75],
  spineZ: [13, 0.5, 0.45],
  headX: [13, 0, 0.95],
  headY: [13, 0, 0.9],
  headZ: [12, 0, 0.8],
  armLX: [7.5, 0, 1.7],
  armLZ: [7, 0, 1.2],
  armRX: [7.5, 0, 1.7],
  armRZ: [7, 0, 1.2],
  jaw: [16, 0.35, 0.8],
};
const PARTS = Object.keys(TUNING);
const S = Object.fromEntries(PARTS.map((name, i) => [name, i * 2]));

export function createReflexes(id) {
  return {
    id,
    self: character(id),
    springs: new Float32Array(PARTS.length * 2),
    twist: new Float32Array(COUNT * 3),
    /** Read by the animator: hips, gaze and jaw. */
    leanX: 0,
    leanZ: 0,
    sink: 0,
    away: 0,
    jaw: 0,
    /** Thrown off balance, from 1 back to 0. */
    shock: 0,
  };
}

const [STIFF, DAMPING, MOST] = [0, 1, 2].map((k) =>
  PARTS.map((name) => TUNING[name][k]),
);
const target = new Float32Array(PARTS.length);
function settle(state, slack, dt) {
  const { springs } = state;
  const steps = Math.max(1, Math.ceil(dt * 70)),
    h = dt / steps;
  for (let i = 0; i < PARTS.length; i++) {
    const k = STIFF[i] * STIFF[i],
      c = 2 * STIFF[i] * (DAMPING[i] || slack);
    let x = springs[i * 2],
      v = springs[i * 2 + 1];
    for (let n = 0; n < steps; n++) {
      v += (k * (target[i] - x) - c * v) * h;
      x += v * h;
    }
    const most = MOST[i];
    if (Math.abs(x) > most) {
      x = clamp(x, -most, most);
      v *= 0.3;
    }
    springs[i * 2] = x;
    springs[i * 2 + 1] = v;
  }
}
const kick = (state, name, v) => (state.springs[S[name] + 1] += v);

/**
 * A round or a blow: the struck part goes first, the rest is dragged along.
 * push: 1 from the front; side: 1 towards the body's left; leg: "L" or "R".
 */
export function strike(
  state,
  { head, arm, leg, strength, push = 1, side = 0, heavy },
) {
  const s = clamp(strength ?? 0.6, 0.35, 1) * (heavy ? 1.5 : 1);
  const jitter = hordeRandom(
    state.id,
    500 + (state.blows = (state.blows || 0) + 1),
  );
  const lateral =
    Math.abs(side) > 0.15 ? Math.sign(side) : jitter < 0.5 ? -1 : 1;
  // The shoulder that takes it is thrown back.
  const shoulder = arm ? (arm === "L" ? 1 : -1) : jitter < 0.5 ? 1 : -1;
  state.shock = Math.max(state.shock, heavy ? 1 : 0.55 * s);
  kick(state, "jaw", 7 * s);
  if (head) {
    kick(state, "headX", -13 * push * s);
    kick(state, "headZ", -7 * lateral * s);
    kick(state, "headY", 12 * (jitter - 0.5) * s);
    kick(state, "spineX", -3.5 * push * s);
    kick(state, "leanX", -0.6 * push * s);
  } else if (leg) {
    // The knee gives: the body drops over that side.
    const low = leg === "L" ? 1 : -1;
    kick(state, "sink", 2.4 * s);
    kick(state, "leanZ", -1.7 * low * s);
    kick(state, "spineX", 5 * s);
    kick(state, "spineZ", 3 * low * s);
    kick(state, "headX", -4 * s);
  } else {
    kick(state, "spineY", (arm ? 11.5 : 7.5) * shoulder * push * s);
    kick(state, "spineX", -5.5 * push * s);
    kick(state, "spineZ", -4 * lateral * s);
    kick(state, "leanX", -1.1 * push * s);
    // The head stays behind, then whips after the chest.
    kick(state, "headX", 7.5 * push * s);
    kick(state, "headY", -5 * shoulder * push * s);
    kick(state, "headZ", 5 * lateral * s);
  }
  // The struck arm flies; the other one is left behind by the chest.
  const [thrown, left] = shoulder > 0 ? ["armL", "armR"] : ["armR", "armL"];
  if (!leg) {
    kick(state, `${thrown}X`, (arm ? 13 : 3.5) * push * s);
    kick(state, `${thrown}Z`, (arm ? 5 : 2) * shoulder * s);
    kick(state, `${left}X`, (heavy ? -8 : -3) * push * s);
    kick(state, `${left}Z`, -2.5 * shoulder * s);
  }
  kick(state, "sink", (heavy ? 1.6 : 0.9) * s);
}

/** The weight comes down on a foot: `hard` grows with the speed. */
export function footfall(state, side, hard) {
  kick(state, "headX", 1.1 * hard);
  kick(state, "headZ", 0.5 * hard * (side ? -1 : 1));
  kick(state, "jaw", 1.5 * hard);
  kick(state, "spineX", 0.35 * hard);
}

// ---------------------------------------------------------------------------
// Nerves

const fit = {
  neckX: 0,
  neckY: 0,
  neckZ: 0,
  spineX: 0,
  spineY: 0,
  spineZ: 0,
  shoulder: 0,
  arm: 0,
  sink: 0,
  away: 0,
  jaw: 0,
  shake: 0,
};
/** The misfire of the moment, if any: a function of the id and the clock. */
function misfire(id, self, clock, moving, crawling) {
  for (const key in fit) fit[key] = 0;
  const at = clock / self.calm + hordeRandom(id, 480);
  const n = Math.floor(at);
  const r = (salt) => hordeRandom(id, 1000 + n * 7 + salt);
  // Never in step with the others: each one starts somewhere in its window.
  const t = (at - n) * self.calm - r(0) * (self.calm - 1.3);
  if (t < 0 || t > 1.8) return fit;
  const kind = r(1),
    s = r(2) < 0.5 ? -1 : 1,
    size = 0.65 + 0.6 * r(3);
  if (kind < 0.2) return fit;
  if (kind < 0.42) {
    // A tic of the neck: two or three jerks to the same side.
    const jerk = Math.max(0, Math.sin(t * 17)) ** 3 * Math.exp(-t * 2.6);
    fit.neckZ = 0.85 * s * jerk * size;
    fit.neckY = -0.5 * s * jerk * size;
    fit.shoulder = 0.4 * jerk * size * s;
    fit.jaw = 0.3 * jerk;
  } else if (kind < 0.58) {
    // The head snaps round to a sound nobody made, and stays there.
    const hold = pulse(t, 0.07, 0.35 + 0.5 * r(4), 0.35);
    fit.neckY = 0.95 * s * hold * size;
    fit.neckZ = 0.28 * s * hold;
    fit.away = hold;
  } else if (kind < 0.74) {
    // A shudder runs up the spine.
    const run = pulse(t, 0.08, 0.45, 0.4);
    fit.shake = run * size;
    fit.neckX = -0.2 * run;
    fit.jaw = 0.25 * run;
  } else if (kind < 0.86 || !moving || crawling) {
    // One shoulder jumps and flings its arm.
    const jerk = pulse(t, 0.06, 0.05, 0.4);
    fit.arm = s * jerk * size;
    fit.shoulder = s * jerk * size;
    fit.spineY = -0.16 * s * jerk;
  } else {
    // The legs almost give way.
    const drop = pulse(t, 0.14, 0.05, 0.6) * size;
    fit.sink = 0.075 * drop;
    fit.spineX = 0.36 * drop;
    fit.spineZ = 0.16 * s * drop;
    fit.neckX = -0.16 * drop;
    fit.arm = 0.6 * s * drop;
  }
  return fit;
}

/**
 * One frame of everything above, left in `state.twist` for the joints.
 *  ax, az: how the ground speed changes, in the body's axes (m/s²);
 *  weight: how much of the posture suits the clip that plays;
 *  asleep: standing, but nobody home.
 */
export function updateReflexes(
  state,
  { ax, az, turn, clock, speed, weight, crawling, asleep, fast },
  dt,
) {
  const { self, id, twist } = state;
  twist.fill(0);
  const upright = crawling ? 0 : 1;
  const calm = asleep ? 0.75 : 1;
  const nerve = misfire(id, self, clock, speed > 0.4, crawling);
  const on = weight * calm;
  target.fill(0);
  const x = clamp(ax, -9, 9),
    z = clamp(az, -9, 9);
  // Lean into the push that the legs give; brake with the weight behind. A
  // body that was just hit has no say in it yet.
  state.shock = Math.max(0, state.shock - dt / 0.5);
  const poise = (1 - Math.min(1, state.shock * 1.4)) * upright;
  target[S.leanX / 2] = clamp(z * 0.05, -0.26, 0.24) * poise;
  target[S.leanZ / 2] = clamp(-x * 0.055, -0.32, 0.32) * poise;
  target[S.sink / 2] =
    clamp(Math.hypot(x, z) * 0.008, 0, 0.055) * upright + nerve.sink * on;
  // Whatever hangs loose lags behind the trunk.
  target[S.headX / 2] = clamp(-z * 0.03, -0.24, 0.24);
  target[S.headZ / 2] = clamp(x * 0.04, -0.26, 0.26);
  target[S.headY / 2] = clamp(-turn * 0.05, -0.2, 0.2);
  // Arms trail behind, and a spin throws them outwards.
  const trail = clamp(z * 0.06, -0.5, 0.5),
    aside = clamp(-x * 0.055, -0.45, 0.45),
    out = clamp(turn * turn * 0.012, 0, 0.2);
  target[S.armLX / 2] = target[S.armRX / 2] = trail;
  target[S.armLZ / 2] = aside + out;
  target[S.armRZ / 2] = aside - out;
  settle(state, self.slack, dt);
  const at = (name) => state.springs[S[name]];

  const shake = nerve.shake * Math.sin(clock * 53) * on;
  const breath = Math.sin(clock * (fast ? 5.2 : 1.7) + id * 2.1);
  const deep = fast ? 0.035 : asleep ? 0.03 : 0.022;
  const put = (j, px, py, pz) => {
    twist[j * 3] += px;
    twist[j * 3 + 1] += py;
    twist[j * 3 + 2] += pz;
  };
  const bent = self.hunch * weight * upright;
  put(
    J.spine1,
    bent * 0.5 + at("spineX") * 0.5 + nerve.spineX * 0.5 * on,
    self.wring * 0.5 * weight + at("spineY") * 0.45 + nerve.spineY * on,
    self.list * 0.6 * weight + at("spineZ") * 0.5 + nerve.spineZ * on,
  );
  put(
    J.chest,
    bent * 0.5 +
      at("spineX") * 0.5 +
      nerve.spineX * 0.5 * on -
      breath * deep +
      shake * 0.09,
    self.wring * 0.5 * weight + at("spineY") * 0.55 + shake * 0.05,
    self.list * 0.4 * weight + at("spineZ") * 0.5,
  );
  const neckX = self.nod * weight + at("headX") + nerve.neckX * on,
    neckY = at("headY") + nerve.neckY * on,
    neckZ = self.tilt * weight + at("headZ") + nerve.neckZ * on;
  put(J.neck, neckX * 0.45 + breath * deep * 0.5, neckY * 0.45, neckZ * 0.5);
  put(
    J.head,
    neckX * 0.55 + shake * 0.16,
    neckY * 0.55 + shake * 0.1,
    neckZ * 0.5,
  );
  for (const s of ["L", "R"]) {
    const sign = s === "L" ? 1 : -1;
    const own = Math.max(0, nerve.arm * sign) * on;
    // Shoulders: one hangs, both ride on the breath, one may jump.
    const up =
      (self.droop * sign * weight +
        Math.max(0, nerve.shoulder * sign) * 0.5 * on) *
        upright +
      breath * deep * 0.8;
    put(J[`clavicle${s}`], 0, 0, up * sign);
    put(
      J[`arm${s}`],
      at(`arm${s}X`) - 0.85 * own + shake * 0.12 * sign,
      0,
      at(`arm${s}Z`) + 0.35 * own * sign,
    );
    put(
      J[`forearm${s}`],
      at(`arm${s}X`) * 0.45 - 0.7 * own,
      0,
      at(`arm${s}Z`) * 0.3,
    );
    put(J[`hand${s}`], at(`arm${s}X`) * 0.3 + 0.5 * own + shake * 0.3, 0, 0);
  }
  state.leanX = at("leanX");
  state.leanZ = at("leanZ");
  state.sink = at("sink");
  state.away = nerve.away * on;
  state.jaw = Math.max(0, at("jaw") * 0.5 + nerve.jaw * on);
  return state;
}
