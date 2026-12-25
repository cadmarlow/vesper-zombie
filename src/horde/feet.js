import * as T from "three";
import { HORDE_BONES } from "./bones.js";
import { COUNT, J, mul, placeJoint, spin, swing, twist } from "./pose.js";

// Feet that hold the floor. The clips say when each foot is down; from that
// moment its contact point stays where it is in the world, rolling from heel
// to toe without slipping, while the body travels over it. A foot in the air
// heads for the place the body will need: ahead in a turn, to the side of a
// shove. A body that stands still takes a step of its own when its feet no
// longer suit it, so it never pivots like a turret.

const clamp = (n, a, b) => Math.max(a, Math.min(b, n));
const ease = (x) => {
  const t = clamp(x, 0, 1);
  return t * t * (3 - 2 * t);
};
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
const LEGS = ["L", "R"].map((s) =>
  ["thigh", "calf", "foot", "toe"].map((key) => J[key + s]),
);
const CHAIN = [J.pelvis, J.spine, ...LEGS[0], ...LEGS[1]];

/** The legs as the clip has them, before the floor has its say. */
const q = new Float32Array(COUNT * 4),
  p = new Float32Array(COUNT * 3),
  v = new Float32Array(3),
  w = new Float32Array(3);

/**
 * Heel and toe-tip points of each sole, in foot / toe bone space: the lowest
 * bind vertices mostly driven by that foot, furthest back and forward.
 */
export function solePoints(mesh) {
  const skeleton = mesh.skeleton;
  const g = mesh.geometry;
  const pos = g.attributes.position,
    si = g.attributes.skinIndex,
    sw = g.attributes.skinWeight;
  const index = (name) => skeleton.bones.findIndex((b) => b.name === name);
  const p = new T.Vector3();
  return ["L", "R"].map((side) => {
    const foot = index(HORDE_BONES[`foot${side}`]),
      toe = index(HORDE_BONES[`toe${side}`]);
    let heel = null,
      tip = null;
    for (let i = 0; i < pos.count; i++) {
      if (pos.getY(i) > 0.035) continue;
      let w = 0;
      for (let k = 0; k < 4; k++) {
        const j = si.getComponent(i, k);
        if (j === foot || j === toe) w += sw.getComponent(i, k);
      }
      if (w < 0.5) continue;
      p.fromBufferAttribute(pos, i);
      if (!heel || p.z < heel.z) heel = p.clone();
      if (!tip || p.z > tip.z) tip = p.clone();
    }
    if (!heel || foot < 0 || toe < 0) return null;
    // Height of the ball (toe joint) above the floor in the bind pose.
    const ball = new T.Matrix4().copy(skeleton.boneInverses[toe]).invert()
      .elements[13];
    return {
      heel: heel.applyMatrix4(skeleton.boneInverses[foot]),
      tip: tip.applyMatrix4(skeleton.boneInverses[toe]),
      ball,
    };
  });
}

export function createFeet(rig) {
  const { bind, soles, base, offset } = rig;
  // A direction of the bind pose, as each joint sees it.
  const local = (j, x, y, z) => {
    const inverse = Float32Array.of(
      -bind[j * 4],
      -bind[j * 4 + 1],
      -bind[j * 4 + 2],
      bind[j * 4 + 3],
    );
    const out = new Float32Array(3);
    spin(out, 0, inverse, 0, x, y, z);
    return out;
  };
  const along = (j) => {
    const at = offset.subarray(j * 3, j * 3 + 3),
      n = Math.hypot(...at);
    return at.map((c) => c / n);
  };
  return LEGS.map(([thigh, calf, foot, toe], k) => ({
    joints: LEGS[k],
    ahead: local(foot, 0, 0, 1),
    hinge: local(thigh, 1, 0, 0),
    thighAxis: along(calf),
    calfAxis: along(foot),
    heelAt: soles[k].heel.clone().multiplyScalar(base.scale),
    tipAt: soles[k].tip.clone().multiplyScalar(base.scale),
    toeHeight: soles[k].ball,
    // Read from the clip, in metres around the body.
    heel: new Float32Array(3),
    ball: new Float32Array(3),
    ankle: new Float32Array(3),
    heading: 0,
    low: 0,
    tip: 0,
    // Nothing is known of the floor yet: the next pose says where the foot is.
    free: true,
    // On the floor: the point that holds, in the world.
    down: false,
    locked: false,
    rolled: false,
    holdX: 0,
    holdZ: 0,
    holdYaw: 0,
    anchor: new T.Vector3(),
    // How far the foot is from where the clip has it around the body.
    offX: 0,
    offZ: 0,
    offYaw: 0,
    // In the air: progress, and the length of a step taken on the spot.
    swing: 0,
    step: 0,
    // Out of a stand: where the foot is, in the world.
    fresh: false,
    atX: 0,
    atZ: 0,
    rest: 0,
    arc: 0,
    rise: 0,
    short: 0,
    // How far the heel has rolled up about the ball to stay within reach.
    peel: 0,
    hingeAt: new Float32Array(3),
    // What a swinging leg lacks to reach its goal, in the world.
    lagX: 0,
    lagZ: 0,
    // On uneven ground: how high the floor is under this foot, in the world
    // and above the floor under the body.
    level: null,
    floor: 0,
  }));
}

/** Read both legs of a pose; `reach` stretches the steps of a gait. */
export function readLegs(feet, rig, pose, scale, reach) {
  for (const j of CHAIN) placeJoint(rig, pose, j, q, p);
  for (const f of feet) {
    const [, , foot, toe] = f.joints;
    spin(
      f.heel,
      0,
      q,
      foot * 4,
      f.heelAt.x,
      f.heelAt.y,
      f.heelAt.z,
      p,
      foot * 3,
    );
    const more = (reach - 1) * p[toe * 3 + 2];
    for (let c = 0; c < 3; c++) {
      const on = c === 2 ? more : 0;
      f.heel[c] = (f.heel[c] + on) * scale;
      f.ball[c] = (p[toe * 3 + c] + on) * scale;
      f.ankle[c] = (p[foot * 3 + c] + on) * scale;
    }
    spin(v, 0, q, foot * 4, f.ahead[0], f.ahead[1], f.ahead[2]);
    f.heading = Math.atan2(v[0], v[2]);
    f.low = Math.min(f.heel[1], f.ball[1] - f.toeHeight * scale);
    spin(v, 0, q, toe * 4, f.tipAt.x, f.tipAt.y, f.tipAt.z);
    f.tip = (p[toe * 3 + 1] + v[1]) * scale;
  }
}

/** Is a foot down at this phase of a loop, or how far through its swing? */
export function contactAt(spans, phase) {
  for (let i = 0; i < spans.length; i++) {
    const [from, to] = spans[i];
    const at = phase < from ? phase + 1 : phase;
    if (at >= from && at <= to) return -1;
  }
  for (let i = 0; i < spans.length; i++) {
    const to = spans[i][1] % 1;
    const next = spans[(i + 1) % spans.length][0];
    const span = (next - to + 1) % 1 || 1,
      done = (phase - to + 1) % 1;
    if (done < span) return done / span;
  }
  return 0;
}

const cos = Math.cos,
  sin = Math.sin;

/** How far in front of the body a foot really is (metres). */
export const aheadOf = (f, body) =>
  f.ball[2] + f.offX * sin(body.yaw) + f.offZ * cos(body.yaw);

/** Hold the floor from here on, where the foot really is. */
function land(f, body) {
  f.offX += f.lagX;
  f.offZ += f.lagZ;
  f.down = true;
  f.step = 0;
  f.swing = 0;
  f.rest = 0;
  f.rolled = f.heel[1] >= f.ball[1] - f.toeHeight * body.scale - 0.004;
  f.holdYaw = body.yaw + f.offYaw + f.heading;
  grip(f, body);
}
/** The contact point (heel or ball) where it is now. */
function grip(f, body) {
  const at = f.rolled ? f.ball : f.heel,
    yaw = body.yaw + f.offYaw;
  f.holdX = body.x + f.offX + at[0] * cos(yaw) + at[2] * sin(yaw);
  f.holdZ = body.z + f.offZ + at[2] * cos(yaw) - at[0] * sin(yaw);
  if (f.rolled) f.anchor.set(f.holdX, f.level ?? body.y, f.holdZ);
}
/** A heap raises one foot above the other: the most a leg makes up for. */
const UNEVEN = 0.34;
function levelFoot(f, body, dt) {
  if (!body.ground) return;
  const [x, z] = ballAt(f, body),
    under = body.ground.height(x + f.offX, z + f.offZ);
  // In the air it clears what it is about to step on; down, it stays there.
  if (f.level === null) f.level = under;
  else if (!f.down || Math.abs(under - f.level) > 0.02)
    f.level += (under - f.level) * (1 - Math.exp(-(f.down ? 20 : 13) * dt));
  f.floor = clamp(f.level - body.y, -UNEVEN, UNEVEN);
  if (f.locked) f.anchor.y = body.y + f.floor;
}
function lift(f) {
  f.down = false;
  f.locked = false;
  f.fresh = false;
  f.swing = 0;
}
/**
 * A step out of a stand. The walk still fades in and its pose has this leg
 * behind: the foot goes straight from where it is to where it will land.
 */
function setOff(f, body) {
  const [x, z] = ballAt(f, body);
  f.fresh = true;
  f.atX = x + f.offX;
  f.atZ = z + f.offZ;
}
/** Where the pose has the ball of the foot, in the world. */
function ballAt(f, body) {
  const yaw = body.yaw + f.offYaw;
  return [
    body.x + f.ball[0] * cos(yaw) + f.ball[2] * sin(yaw),
    body.z + f.ball[2] * cos(yaw) - f.ball[0] * sin(yaw),
  ];
}

/** The game has put the body somewhere else: its feet go with it. */
export function carryFeet(feet, x, z) {
  for (const f of feet) {
    f.holdX += x;
    f.holdZ += z;
    f.atX += x;
    f.atZ += z;
    f.anchor.x += x;
    f.anchor.z += z;
  }
}

/** Let go of the floor altogether: a leap, a climb, a fall. */
export function freeFeet(feet, dt) {
  const keep = Math.exp(-12 * dt);
  for (const f of feet) {
    f.free = true;
    f.down = f.locked = f.fresh = false;
    f.step = f.arc = f.peel = 0;
    f.offX *= keep;
    f.offZ *= keep;
    f.offYaw *= keep;
    f.rise *= keep;
    f.level = null;
    f.floor *= keep;
  }
}

/** How far ahead of a body on the move a step on the spot lands. */
const leadOf = (v) => clamp(v * 0.22, -0.3, 0.3);

/** How badly a foot suits a body that stands: from 1 on it takes a step. */
function strain(f, body) {
  const yaw = body.yaw + f.offYaw;
  const x = f.ball[0],
    z = f.ball[2];
  let dx =
      f.offX + x * (cos(yaw) - cos(body.yaw)) + z * (sin(yaw) - sin(body.yaw)),
    dz =
      f.offZ + z * (cos(yaw) - cos(body.yaw)) - x * (sin(yaw) - sin(body.yaw));
  // It landed ahead of the body: that is no fault, the body is coming.
  const lx = leadOf(body.vx),
    lz = leadOf(body.vz),
    lead = lx * lx + lz * lz;
  if (lead > 1e-4) {
    const spare = clamp((dx * lx + dz * lz) / lead, 0, 1);
    dx -= lx * spare;
    dz -= lz * spare;
  }
  return Math.hypot(dx, dz) / (0.12 * body.scale) + Math.abs(f.offYaw) / 0.5;
}

/** What a step (0: left, 1: right) lacks to land clear of the other leg. */
function crossing(k, feet, body) {
  const f = feet[k],
    other = feet[1 - k];
  const aside =
    (leadOf(body.vx) - other.offX) * cos(body.yaw) -
    (leadOf(body.vz) - other.offZ) * sin(body.yaw);
  const gap = f.ball[0] + aside - other.ball[0];
  return clamp(0.06 * body.scale - (k ? -gap : gap), 0, 0.1 * body.scale);
}

/**
 * Decide for both feet, then say where the ankles go.
 *  body: x, y, z, yaw (what is seen of it), vx, vz, turn, scale, slow;
 *  gait: spans, phase, stance (seconds a foot stays down), last (it comes to
 *  a stop), share (of the pose) and way (-1: it goes backwards), or null when
 *  the body stands.
 * Returns the side that steps on the spot (-1: none).
 */
export function planFeet(feet, body, gait, dt) {
  let stepping = -1;
  for (let k = 0; k < 2; k++) {
    const f = feet[k];
    let done = 0,
      early = false;
    if (f.free) {
      f.free = false;
      f.swing = Math.max(0, gait ? contactAt(gait.spans[k], gait.phase) : 0);
      if (!f.swing) land(f, body);
    }
    // The gait takes over a step already on its way, at its own point of it.
    if (f.step && gait) {
      const at = contactAt(gait.spans[k], gait.phase);
      if (at >= 0) {
        f.step = 0;
        f.rise += f.arc;
        f.swing = Math.min(f.swing, at);
        if (gait.share < 0.6) setOff(f, body);
      }
    }
    if (f.step) {
      // A step on the spot runs on its own time, whatever the body does.
      done = Math.min(1, f.swing + dt / f.step);
      stepping = k;
    } else if (gait) {
      const at = contactAt(gait.spans[k], gait.phase);
      // Coming to a stop, a foot on the floor stays there.
      if (f.down && at >= 0 && !gait.last) {
        lift(f);
        if (gait.share < 0.6) setOff(f, body);
      }
      // The last step of a walk ends as soon as the foot is low enough.
      early =
        !f.down &&
        gait.last &&
        f.swing > 0.4 &&
        f.low + f.rise < 0.012 * body.scale;
      // Lifted late, a foot still needs the time to get there.
      if (early) done = 1;
      else if (!f.down)
        done = Math.min(at < 0 ? 1 : Math.max(f.swing, at), f.swing + dt / 0.2);
    } else if (!f.down) {
      // Caught in mid stride by a stop: finish the step.
      f.step = 0.34 * body.slow;
      done = f.swing;
    }
    if (f.down && f.short > 0.03 * body.scale) {
      // Out of reach: the body has gone too far, the foot must follow.
      lift(f);
      f.step = 0.2;
    }
    if (!f.down) {
      // Steps add up to a hair under one: that foot has arrived.
      if (done > 0.999) done = 1;
      // Where the body will be when this foot carries it.
      const speed = Math.hypot(body.vx, body.vz);
      let x = 0,
        z = 0,
        yaw = clamp(body.turn * 0.12, -0.35, 0.35);
      if (gait && !f.step) {
        const half = gait.stance / 2;
        yaw = clamp(body.turn * half, -0.5, 0.5);
        const s = sin(yaw / 2),
          c = cos(yaw / 2),
          pace = speed * (gait.way ?? 1);
        x = (body.vx * c + body.vz * s - sin(body.yaw + yaw) * pace) * half;
        z = (body.vz * c - body.vx * s - cos(body.yaw + yaw) * pace) * half;
        // A shove asks for more than a leg can give.
        const far = Math.hypot(x, z) / (0.32 * body.scale);
        if (far > 1) {
          x /= far;
          z /= far;
        }
      } else {
        // To catch a falling body, the foot goes past it, not across the other.
        const aside = crossing(k, feet, body) * (k ? -1 : 1);
        x = leadOf(body.vx) + aside * cos(body.yaw);
        z = leadOf(body.vz) - aside * sin(body.yaw);
      }
      const before = ease(f.swing),
        share = early
          ? 0
          : done >= 1
            ? 1
            : (ease(done) - before) / (1 - before);
      if (f.fresh) {
        // What the pose did meanwhile is not a move of the foot.
        const [bx, bz] = ballAt(f, body);
        f.offX = f.atX - bx;
        f.offZ = f.atZ - bz;
      }
      // Never faster than a foot can be thrown, whatever changed meanwhile.
      const most = 4 * body.scale + (f.fresh ? 1.5 * speed : 0),
        quick = (Math.hypot(x - f.offX, z - f.offZ) * share) / (most * dt);
      const move = quick > 1 ? share / quick : share;
      f.offX += (x - f.offX) * move;
      f.offZ += (z - f.offZ) * move;
      f.offYaw += wrap(yaw - f.offYaw) * share;
      if (f.fresh) setOff(f, body);
      f.swing = done;
      f.arc = f.step ? sin(Math.PI * done) * 0.05 : 0;
      if (done >= 1) land(f, body);
      f.peel *= Math.exp(-14 * dt);
    } else {
      f.arc = 0;
      f.rest += dt;
      // Roll over the contact point: from the heel onto the ball, or back.
      const drop = f.heel[1] - (f.ball[1] - f.toeHeight * body.scale);
      if (f.rolled ? drop < -0.012 : drop > -0.002) {
        f.rolled = !f.rolled;
        grip(f, body);
      }
      // The body may turn far over a planted foot before the ball grinds round.
      let yaw = wrap(f.holdYaw - f.heading - body.yaw);
      const most = 0.75;
      if (Math.abs(yaw) > most) {
        const slip = yaw - clamp(yaw, -most, most);
        f.holdYaw -= slip;
        yaw -= slip;
      }
      const at = f.rolled ? f.ball : f.heel,
        all = body.yaw + yaw;
      f.offYaw = yaw;
      f.offX = f.holdX - body.x - at[0] * cos(all) - at[2] * sin(all);
      f.offZ = f.holdZ - body.z - at[2] * cos(all) + at[0] * sin(all);
    }
    f.locked = f.down && f.rolled;
    // Soles on the floor while they carry, clear of it otherwise. A gait lifts
    // its own feet, but not while it is still mixed with a body at rest.
    const clear =
      0.004 +
      (gait && !f.step ? 0.024 * (1 - gait.share) * body.scale : 0) *
        ease(f.swing / 0.1) *
        (1 - ease((f.swing - 0.85) / 0.15));
    const wanted = f.down
      ? -f.low
      : Math.max(0, clear - Math.min(f.low, f.tip));
    const pace = f.down ? 26 : wanted > f.rise ? 45 : 16;
    f.rise += (wanted - f.rise) * (1 - Math.exp(-pace * dt));
    f.rise = Math.max(f.rise, -f.low);
    levelFoot(f, body, dt);
  }
  const pause = 0.12 * body.slow;
  if (!gait && feet.every((f) => f.down && f.rest > pause)) {
    const needs = feet.map((f) => strain(f, body));
    let k = needs[0] >= needs[1] ? 0 : 1;
    const need = needs[k];
    if (need > 1) {
      // The foot on the side of the move goes first.
      if (needs[1 - k] > 0.4 && crossing(k, feet, body)) k = 1 - k;
      lift(feet[k]);
      // In no hurry, unless the body is falling away.
      const hurry = 1 + 0.9 * Math.hypot(body.vx, body.vz);
      feet[k].step =
        ((0.3 + 0.12 * Math.min(1.5, need - 1)) * body.slow) / hurry;
      stepping = k;
    }
  }
  return stepping;
}

/** The ankle of a foot in the space of the model. */
function ankleGoal(f, body, model, scale, out) {
  const yaw = body.yaw + f.offYaw;
  const x =
      body.x + f.offX + f.ankle[0] * cos(yaw) + f.ankle[2] * sin(yaw) - model.x,
    z =
      body.z + f.offZ + f.ankle[2] * cos(yaw) - f.ankle[0] * sin(yaw) - model.z;
  const c = cos(model.yaw),
    s = sin(model.yaw);
  out[0] = (x * c - z * s) / scale;
  out[1] = (f.ankle[1] + f.rise + f.arc + f.floor) / scale;
  out[2] = (z * c + x * s) / scale;
}

// How far a heel rolls up when the body gets ahead of it, and how close the
// foot then comes to the line of the leg (radians).
const PEEL = 0.7,
  POINTED = 0.45;
const arm = new Float32Array(3),
  up = new Float32Array(3),
  roll = new Float32Array(4);

/**
 * Bring the ankle `v` (from the hip, in the space of the model) within `long`
 * by rolling the foot about its ball. In the air the foot falls back flat.
 */
function peelHeel(f, body, model, long) {
  // From the ball to the ankle.
  const yaw = body.yaw + f.offYaw - model.yaw,
    x = (f.ankle[0] - f.ball[0]) / body.scale,
    z = (f.ankle[2] - f.ball[2]) / body.scale;
  arm[0] = x * cos(yaw) + z * sin(yaw);
  arm[1] = (f.ankle[1] - f.ball[1]) / body.scale;
  arm[2] = z * cos(yaw) - x * sin(yaw);
  if (f.down) {
    f.peel = 0;
    if (Math.hypot(v[0], v[1], v[2]) <= long) return;
    for (let c = 0; c < 3; c++) up[c] = arm[c] - v[c];
    const r = Math.hypot(arm[0], arm[1], arm[2]),
      d = Math.hypot(up[0], up[1], up[2]);
    const now = Math.acos(
        clamp(
          (arm[0] * up[0] + arm[1] * up[1] + arm[2] * up[2]) / (r * d),
          -1,
          1,
        ),
      ),
      then = Math.acos(
        clamp((r * r + d * d - long * long) / (2 * r * d), -1, 1),
      );
    f.peel = clamp(now - Math.max(then, POINTED), 0, PEEL);
    if (!f.peel) return;
    f.hingeAt[0] = arm[1] * up[2] - arm[2] * up[1];
    f.hingeAt[1] = arm[2] * up[0] - arm[0] * up[2];
    f.hingeAt[2] = arm[0] * up[1] - arm[1] * up[0];
    const n = Math.hypot(f.hingeAt[0], f.hingeAt[1], f.hingeAt[2]) || 1;
    for (let c = 0; c < 3; c++) f.hingeAt[c] /= n;
  } else if (f.peel < 0.002) return;
  const [a, b, c] = f.hingeAt,
    turn = 1 - cos(f.peel),
    side = sin(f.peel);
  // The hinge is square to the arm: no part along it.
  v[0] += (b * arm[2] - c * arm[1]) * side - arm[0] * turn;
  v[1] += (c * arm[0] - a * arm[2]) * side - arm[1] * turn;
  v[2] += (a * arm[1] - b * arm[0]) * side - arm[2] * turn;
}

/**
 * How much the hips must come down for the legs to reach the feet that carry
 * them. `model`: x, z, yaw of the object the bones hang from.
 */
export function reachDown(feet, rig, body, model) {
  const long = (rig.leg[0] + rig.leg[1]) * 0.997;
  let drop = 0;
  for (const f of feet) {
    if (!f.down) continue;
    const h = f.joints[0] * 3;
    ankleGoal(f, body, model, body.scale, v);
    for (let c = 0; c < 3; c++) v[c] -= rig.p[h + c];
    peelHeel(f, body, model, long);
    const flat = v[0] * v[0] + v[2] * v[2];
    drop = Math.max(
      drop,
      -v[1] - Math.sqrt(Math.max(0.05, long * long - flat)),
    );
  }
  return drop;
}

// A swinging leg never snaps straight: from this share of its length on, the
// foot falls short of its goal and comes down where the leg can carry it.
// It leaves the floor as straight as it stood (the first two numbers).
const FREE = [0.996, 0.93],
  MOST = [0.9995, 0.985];
function fallShort(f, at, long, model, scale) {
  f.lagX = f.lagZ = 0;
  const far = Math.hypot(at[0], at[1], at[2]) / long,
    bent = ease(f.swing / 0.3);
  const free = FREE[0] + (FREE[1] - FREE[0]) * bent,
    last = MOST[0] + (MOST[1] - MOST[0]) * bent;
  if (f.down || far <= free) return;
  const most =
      long * (last - (last - free) * Math.exp((free - far) / (last - free))),
    flat = Math.hypot(at[0], at[2]) || 1;
  // Back rather than up, unless the leg hangs straight down.
  let k = Math.sqrt(Math.max(0, most * most - at[1] * at[1])) / flat;
  k = clamp(k, 0.75, 1);
  const rest = Math.min(1, most / Math.hypot(flat * k, at[1]));
  k *= rest;
  const x = at[0] * (k - 1) * scale,
    z = at[2] * (k - 1) * scale,
    c = cos(model.yaw),
    s = sin(model.yaw);
  f.lagX = x * c + z * s;
  f.lagZ = z * c - x * s;
  at[0] *= k;
  at[1] *= rest;
  at[2] *= k;
}

/** Bend both legs so that the feet stand where they were planned. */
export function solveLegs(feet, rig, body, model) {
  const [a, b] = rig.leg;
  for (const f of feet) {
    const [thigh, calf, foot, toe] = f.joints;
    const h = thigh * 3,
      hx = rig.p[h],
      hy = rig.p[h + 1],
      hz = rig.p[h + 2];
    ankleGoal(f, body, model, body.scale, v);
    v[0] -= hx;
    v[1] -= hy;
    v[2] -= hz;
    peelHeel(f, body, model, (a + b) * 0.997);
    fallShort(f, v, a + b, model, body.scale);
    let [x, y, z] = v;
    const far = Math.hypot(x, y, z),
      d = clamp(far, Math.abs(a - b) + 1e-3, a + b - 1e-4);
    f.short = (far - d) * body.scale;
    if (f.short > 0.008 * body.scale) f.locked = false;
    x /= far;
    y /= far;
    z /= far;
    // The knee is a hinge that follows half of the turn of the foot.
    const own = body.yaw - model.yaw,
      half = own + f.offYaw / 2;
    for (const j of [thigh, calf])
      for (let c = 0; c < 4; c++) rig.q[j * 4 + c] = q[j * 4 + c];
    twist(rig.q, thigh * 4, 0, half, 0);
    twist(rig.q, calf * 4, 0, half, 0);
    spin(w, 0, rig.q, thigh * 4, f.hinge[0], f.hinge[1], f.hinge[2]);
    let px = y * w[2] - z * w[1],
      py = z * w[0] - x * w[2],
      pz = x * w[1] - y * w[0];
    const pn = Math.hypot(px, py, pz) || 1;
    px /= pn;
    py /= pn;
    pz /= pn;
    const along = (a * a - b * b + d * d) / (2 * d),
      out = Math.sqrt(Math.max(0, a * a - along * along));
    const kx = x * along + px * out,
      ky = y * along + py * out,
      kz = z * along + pz * out;
    aim(rig, thigh, f.thighAxis, kx / a, ky / a, kz / a);
    aim(
      rig,
      calf,
      f.calfAxis,
      (x * d - kx) / b,
      (y * d - ky) / b,
      (z * d - kz) / b,
    );
    const c = calf * 3,
      e = foot * 3,
      t = toe * 3;
    rig.p[c] = hx + kx;
    rig.p[c + 1] = hy + ky;
    rig.p[c + 2] = hz + kz;
    rig.p[e] = hx + x * d;
    rig.p[e + 1] = hy + y * d;
    rig.p[e + 2] = hz + z * d;
    for (const j of [foot, toe]) {
      for (let i = 0; i < 4; i++) rig.q[j * 4 + i] = q[j * 4 + i];
      twist(rig.q, j * 4, 0, own + f.offYaw, 0);
    }
    if (f.peel > 0.002) {
      const k = sin(f.peel / 2);
      for (let i = 0; i < 3; i++) roll[i] = f.hingeAt[i] * k;
      roll[3] = cos(f.peel / 2);
      mul(rig.q, foot * 4, roll, 0, rig.q, foot * 4);
    }
    const o = rig.offset;
    spin(rig.p, t, rig.q, foot * 4, o[t], o[t + 1], o[t + 2], rig.p, e);
    // Toes that would dip through the floor bend up on it.
    spin(w, 0, rig.q, toe * 4, f.tipAt.x, f.tipAt.y, f.tipAt.z);
    const over = rig.p[t + 1] - f.floor / body.scale;
    if (over + w[1] < 0) {
      const n = Math.hypot(w[0], w[1], w[2]),
        flat = Math.hypot(w[0], w[2]) || 1;
      const up = clamp(-over / n, -0.98, 0.98),
        rest = Math.sqrt(1 - up * up) / flat;
      swing(
        rig.q,
        toe * 4,
        w[0] / n,
        w[1] / n,
        w[2] / n,
        w[0] * rest,
        up,
        w[2] * rest,
      );
    }
  }
}

function aim(rig, j, axis, x, y, z) {
  spin(w, 0, rig.q, j * 4, axis[0], axis[1], axis[2]);
  swing(rig.q, j * 4, w[0], w[1], w[2], x, y, z);
}
