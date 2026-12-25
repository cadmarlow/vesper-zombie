import { ENEMIES } from "../content/enemies.js";
import {
  CRAWL_FALL,
  EMERGE_TIME,
  HORDE_MOTION,
  hordeRandom,
} from "../content/horde.js";
import { hordeClip, hordeClipInfo, REFERENCE_HIP } from "./library.js";
import { ARM_LEFT, ARM_RIGHT } from "./dismember.js";
import { hordeEvent } from "./voice.js";
import {
  J,
  LOWER,
  UPPER,
  blend,
  createRig,
  mul,
  newPose,
  normalize,
  placeJoint,
  recall,
  remember,
  sample,
  shiftRoot,
  spin,
  steady,
  swing,
  twist,
  writeBones,
  writePose,
} from "./pose.js";
import {
  aheadOf,
  carryFeet,
  contactAt,
  createFeet,
  freeFeet,
  planFeet,
  reachDown,
  readLegs,
  solveLegs,
} from "./feet.js";
import {
  createReflexes,
  footfall,
  strike,
  updateReflexes,
} from "./reflexes.js";

// Motion-capture driven zombie animation:
//  - a waiting loop and a gait, mixed by the ground speed. The gait advances
//    with the distance travelled, so a planted foot runs back in the clip
//    exactly as fast as the body goes forward (see feet.js);
//  - an overlay: one whole-body action (get-up, blow, climb) driven by
//    explicit time, so a blow lands on the contact time shared with guests.
//    A body that keeps walking strikes from the waist up;
//  - reflexes: personal posture, loose joints, spasms, impacts (reflexes.js),
//    and a head that holds its prey while everything under it lurches;
//  - what is seen trails the navigation like a mass on a spring: it takes
//    time to set off, to turn and to stop, and a heavy round throws it off
//    balance until its feet have caught it again.
// Crawlers (lower legs blown off) fall onto their hands and swap every loop,
// attack and death for the ground set.
// Every random choice derives from the network id: host and guests agree.

const clamp = (n, a, b) => Math.max(a, Math.min(b, n));
const smooth = (a, b, x) => {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};
const damp = (a, b, rate, dt) => b + (a - b) * Math.exp(-rate * dt);
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));

function pick(list, id, salt) {
  const available = list.filter((name) => hordeClip(name));
  if (!available.length) return null;
  return available[Math.floor(hordeRandom(id, salt) * available.length)];
}
/** Half of the bodies play a clip in its mirror. */
const either = (name, id, salt) =>
  name && hordeRandom(id, salt) < 0.5 ? `${name}_m` : name;

/** A gait whose natural speed suits the expected navigation speed. */
function pickGait(pool, expected, scale, id) {
  const rows = pool
    .filter((name) => hordeClip(name))
    .map((name) => {
      const natural = (hordeClipInfo(name)?.speed || 0.8) * scale;
      return { name, ratio: expected / natural };
    });
  if (!rows.length) return null;
  // The closest ones: a gait far from its own speed looks hurried or drowsy.
  let list = [];
  for (const [least, most] of [
    [0.84, 1.28],
    [0.76, 1.46],
    [0.72, 1.7],
  ])
    if (list.length < 2)
      list = rows.filter((r) => r.ratio >= least && r.ratio <= most);
  if (!list.length)
    list = [
      rows.sort(
        (a, b) => Math.abs(Math.log(a.ratio)) - Math.abs(Math.log(b.ratio)),
      )[0],
    ];
  return either(
    list[Math.floor(hordeRandom(id, 21) * list.length)].name,
    id,
    22,
  );
}

/** A looping clip and where it stands, in turns. */
function loop(name, phase = 0) {
  const clip = name && hordeClip(name);
  if (!clip) return null;
  return { name, clip, info: hordeClipInfo(name), phase, getClip: () => clip };
}

const scratch = newPose();

export function createHordeAnimator(
  model,
  { type, id, expectedSpeed, emerging },
) {
  const data = model.userData;
  const horde = data.horde;
  const pools =
    HORDE_MOTION[type] || HORDE_MOTION[data.look] || HORDE_MOTION.walker;
  const expected = expectedSpeed ?? ENEMIES[type].speed;
  const rig = createRig(model, model.userData.horde);
  const look = ENEMIES[type].look || type;
  const heavy = look === "brute" || type === "archon";
  const reflexes = createReflexes(id);
  const anim = {
    id,
    type,
    pools,
    heavy,
    fast: look === "runner" || type === "wraith",
    pack: horde.pack,
    rig,
    ratio: horde.pack.hipHeight / REFERENCE_HIP,
    pose: newPose(),
    /** The clips of the last frame, before the reflexes. */
    last: newPose(),
    // The difference left by the last change of motion, fading out.
    rest: { pose: newPose(), time: 1, length: 1 },
    shown: false,
    reflexes,
    feet: horde.pack.soles?.every(Boolean) ? createFeet(rig) : null,
    idle: loop(either(pick(pools.idle, id, 31), id, 32), hordeRandom(id, 33)),
    asleep: loop(
      either(pick(pools.asleep, id, 37), id, 39),
      hordeRandom(id, 38),
    ),
    move: loop(
      pickGait(pools.move, expected, model.scale.y, id),
      hordeRandom(id, 34),
    ),
    moveWeight: 0,
    walking: false,
    // Nobody home until it moves, strikes or bleeds.
    roused: false,
    // What is seen of the body: it follows the navigation with some inertia.
    body: {
      x: model.position.x,
      y: 0,
      z: model.position.z,
      yaw: model.rotation.y,
      vx: 0,
      vz: 0,
      turn: 0,
      ax: 0,
      az: 0,
      scale: model.scale.y,
      slow: reflexes.self.slow * (heavy ? 1.35 : 1),
      pull: heavy ? 4.6 : 5.6,
      /** Off balance after a blow: from 1 back to 0. */
      reel: 0,
    },
    overlay: null,
    hitSerial: undefined,
    /** Share of the reflexes: none in a corpse, all of them on its feet. */
    alive: emerging ? 0 : 1,
    lookX: 0,
    lookY: 0,
    /** How far the torso is held back from the camera. */
    held: [0, 0],
    drop: 0,
    want: 0,
    jaw: 0,
    jawTarget: 0,
    jawNext: 0,
    lastClock: null,
    accum: 0,
  };
  // Crowds never breathe in step.
  horde.anim = anim;
  if (emerging) {
    anim.roused = true;
    startOverlay(anim, "emerge", pick(pools.emerge, id, 35), 0, EMERGE_TIME);
    hordeEvent(model, "emerge");
  }
  return anim;
}

/** Let what is on screen melt into whatever comes next. */
function change(anim, seconds) {
  if (!anim.shown) return;
  anim.rest.time = 0;
  anim.rest.length = seconds;
  anim.rest.fresh = true;
}

function startOverlay(anim, kind, name, start, duration, extra = {}) {
  const clip = name && hordeClip(name);
  if (!clip) return;
  if (anim.overlay) change(anim, 0.22);
  anim.overlay = {
    kind,
    name,
    clip,
    time: 0,
    info: hordeClipInfo(name) || {},
    start,
    duration,
    weight: 0,
    ...extra,
  };
}

/** Legs lost: collapse onto the stumps, then crawl. */
function startCrawling(model, anim, clock) {
  const crawl = anim.pools.crawl || HORDE_MOTION.walker.crawl;
  anim.crawling = anim.roused = true;
  change(anim, 0.3);
  anim.idle = loop(crawl.idle);
  anim.move = loop(crawl.move, hordeRandom(anim.id, 36));
  anim.moveWeight = 0;
  startOverlay(anim, "fall", crawl.fall, clock, CRAWL_FALL);
  hordeEvent(model, "dismember");
}

/** Clip time for a normalized action phase, aligning the contact frame. */
export function warpAttack(phase, gameContact, info, duration) {
  const clipContact = clamp(info.contact ?? 0.4, 0.1, 0.9) * duration;
  if (phase <= gameContact) return (phase / gameContact) * clipContact;
  return (
    clipContact +
    ((phase - gameContact) / (1 - gameContact)) * (duration - clipContact)
  );
}

// ---------------------------------------------------------------------------
// Frame

/**
 * Per-frame update, same signature as the procedural animateZombie().
 * motion: dt, velocityX/Z (m/s), targetYaw, turnRate, clock, isGrounded,
 * ground (heaps the feet stand on), vault (0 to 1 over an obstacle),
 * action ("none" | "melee" | "spit"), actionPhase, actionContact, actionSide,
 * clutch: a body half buried that seizes something, from where it is rooted:
 * { share, pitch, yaw, roll, jaw, hands: { L, R } } with the hands in the world.
 */
export function animateHorde(
  model,
  t,
  _speedNormalized,
  _attacking,
  stagger = 0,
  motion = {},
) {
  const data = model.userData;
  const horde = data.horde;
  const anim =
    horde.anim ||
    createHordeAnimator(model, {
      type: data.type,
      id: horde.seed,
      expectedSpeed: motion.expectedSpeed,
      emerging: motion.isGrounded === false,
    });
  const clock = Number.isFinite(motion.clock) ? motion.clock : t;
  let dt = Number.isFinite(motion.dt)
    ? motion.dt
    : anim.lastClock === null
      ? 0
      : clock - anim.lastClock;
  dt = clamp(dt, 0, 0.25);
  anim.lastClock = clock;
  // This get-up starts from a fully visible, motionless body. Sample the
  // whole capture once, keeping the live bones available to gun hit tests.
  if (motion.patient !== undefined) {
    layPatient(model, anim, motion, clock);
    return;
  }
  if (anim.overlay?.kind === "patient") {
    // On its feet: the rise melts into whatever it does next.
    anim.overlay = null;
    anim.roused = true;
    change(anim, 0.45);
    settleBody(anim.body, model);
  }
  // From afar the clips speak for themselves, at a reduced rate, as soon as
  // the nerves have settled; accumulated time is kept.
  anim.accum += dt;
  const plain = data.detail === "far" && anim.alive < 0.04;
  if (anim.accum < (plain ? 1 / 20 : 0)) return;
  dt = anim.accum;
  anim.accum = 0;

  anim.viewer = motion.viewer;
  if (motion.clutch) anim.roused = true;
  react(model, anim, motion, clock);
  const spit = act(model, anim, motion, clock);
  followNavigation(model, anim, motion, dt);
  const legs = compose(model, anim, motion, clock, dt);
  if (plain) {
    if (anim.feet) freeFeet(anim.feet, dt);
    show(anim);
    return;
  }
  perform(model, anim, motion, clock, dt, { legs, spit });
}

/** Lying among the dead, or on its way up (`motion.patient`: 0 to 1). */
function layPatient(model, anim, motion, clock) {
  if (!anim.overlay)
    startOverlay(anim, "patient", motion.getup || "getup_back", clock, 1);
  const o = anim.overlay;
  if (!o) return;
  o.time = motion.patient * o.clip.duration;
  o.weight = 1;
  layPose(model, anim, o.clip, o.time);
}
/** How far the jaw of the dead hangs open. */
const SLACK = 0.26;
function layPose(model, anim, clip, time) {
  normalize(sample(anim.pose, clip, time, false, anim.ratio));
  anim.jaw = Math.min(SLACK, model.userData.jawLimit ?? 0.5);
  gape(anim.pose, anim.jaw);
  anim.last.set(anim.pose);
  anim.alive = 0;
  show(anim);
  model.updateMatrixWorld(true);
}
/** The clips as they are, straight onto the bones. */
function show(anim) {
  writePose(anim.rig.bones, anim.pose);
  anim.rig.local.set(anim.pose);
  anim.shown = true;
}

/** Wounds of the frame: lost limbs, a change of pace, rounds that hit. */
function react(model, anim, motion, clock) {
  const data = model.userData;
  if (data.legsLost && !anim.crawling) startCrawling(model, anim, clock);
  // The final stragglers switch to a run, rather than speeding up a shamble.
  const hurrying = !!motion.hurrying && !ENEMIES[anim.type].boss;
  if (!anim.crawling && hurrying !== !!anim.hurrying) {
    anim.hurrying = hurrying;
    const pool = !hurrying
      ? anim.pools.move
      : anim.heavy
        ? ["run_gorilla"]
        : HORDE_MOTION.runner.move;
    const name = pickGait(
      pool,
      motion.expectedSpeed ?? 1,
      model.scale.y,
      anim.id,
    );
    if (name && name !== anim.move?.name) {
      anim.move = loop(name);
      if (anim.walking) firstStep(anim);
      change(anim, 0.35);
    }
  }
  const hit = data.hitReaction;
  const cuts = data.cuts || 0;
  if (cuts !== (anim.cuts ?? 0)) {
    const torn = cuts & ~(anim.cuts ?? 0) & (ARM_LEFT | ARM_RIGHT);
    anim.cuts = cuts;
    // An arm torn off drags its shoulder along.
    if (torn && !anim.crawling)
      shove(anim, {
        push: hit?.push,
        arm: torn & ARM_LEFT ? "L" : "R",
        side: torn & ARM_LEFT ? 0.7 : -0.7,
        strength: 0.8,
        heavy: true,
      });
  }
  if (!hit || hit.serial === anim.hitSerial) return;
  const first = anim.hitSerial === undefined;
  anim.hitSerial = hit.serial;
  anim.roused = true;
  if (first && hit.serial > 1) return;
  shove(anim, hit);
  hordeEvent(model, "pain");
}

/** Speed (m/s) that a round gives to the body it hits: light, then heavy. */
const SHOVE = [0.6, 3];
/** A blow jerks what it hits and throws the whole body off its line. */
function shove(anim, hit) {
  strike(anim.reflexes, hit);
  const { body } = anim;
  const force =
    (SHOVE[hit.heavy ? 1 : 0] * clamp(hit.strength ?? 0.6, 0.35, 1)) /
    (anim.heavy ? 1.7 : 1);
  const c = Math.cos(body.yaw),
    s = Math.sin(body.yaw),
    ahead = -(hit.push ?? 1) * force,
    aside = clamp(hit.side || 0, -1, 1) * force;
  body.vx += ahead * s + aside * c;
  body.vz += ahead * c - aside * s;
  if (hit.heavy) body.reel = 1;
  // Far away too, long enough to be seen.
  anim.alive = Math.max(anim.alive, 0.3);
}

/** The blow, the climb or the spit asked by the game; returns the spit phase. */
function act(model, anim, motion, clock) {
  const cuts = model.userData.cuts || 0;
  const kind = motion.action || "none";
  if (kind === "melee" && Number.isFinite(motion.actionPhase)) {
    anim.roused = true;
    const sequence = motion.actionSequence ?? 0;
    if (anim.overlay?.kind !== "melee" || anim.overlay.sequence !== sequence) {
      const pool = anim.crawling
        ? anim.pools.crawl?.attack || HORDE_MOTION.walker.crawl.attack
        : anim.pools.attack;
      const leap = motion.actionLeap && hordeClip("attack_leap");
      let name = leap
        ? "attack_leap"
        : pool[Math.floor(hordeRandom(anim.id, 50 + sequence) * pool.length)];
      // Blows are captured with the right arm. The game says which one swings,
      // unless that arm is gone.
      const lost = [ARM_RIGHT, ARM_LEFT].map((arm) => !!(cuts & arm));
      const left = lost[0] === lost[1] ? (motion.actionSide ?? 1) > 0 : lost[0];
      if (left && !leap) name = `${name}_m`;
      startOverlay(anim, "melee", name, clock, motion.actionDuration || 1, {
        sequence,
      });
      hordeEvent(model, "attack");
    }
    const o = anim.overlay;
    if (o?.kind === "melee") {
      const contact = motion.actionContact || 0.38;
      if (!o.swung && motion.actionPhase >= contact - 0.08) {
        o.swung = true;
        hordeEvent(model, "swing");
      }
      o.phase = motion.actionPhase;
      o.contact = contact;
    }
  } else if (anim.overlay?.kind === "melee") endOverlay(anim, 0.3);
  // Climbing over a low obstacle: the clip follows the crossing progress.
  const vault = Number.isFinite(motion.vault) ? motion.vault : -1;
  if (vault >= 0 && !anim.crawling) {
    anim.roused = true;
    if (anim.overlay?.kind !== "vault")
      startOverlay(anim, "vault", "vault_over", clock, 1);
    const o = anim.overlay;
    if (o?.kind === "vault") {
      // Heavy feet back on the floor.
      if (vault >= 0.82 && !o.landed) {
        o.landed = true;
        hordeEvent(model, "land");
      }
      o.phase = vault;
    }
  } else if (anim.overlay?.kind === "vault") endOverlay(anim, 0.3);
  const spit = kind === "spit" ? (motion.actionPhase ?? 0) : -1;
  if (spit >= 0) anim.roused = true;
  if (spit >= 0.45 && !anim.spat) {
    anim.spat = true;
    hordeEvent(model, "spit");
  } else if (spit < 0) anim.spat = false;
  return spit;
}

function endOverlay(anim, seconds) {
  if (anim.overlay.weight > 0.02) change(anim, seconds);
  anim.overlay = null;
}

// ---------------------------------------------------------------------------
// The body behind the navigation

function settleBody(body, model) {
  body.x = model.position.x;
  body.z = model.position.z;
  body.yaw = model.rotation.y;
  body.vx = body.vz = body.turn = body.ax = body.az = 0;
}

/** Too far from the game's own position to be only late: it was moved. */
const strayed = (body, { position }) =>
  Math.hypot(position.x - body.x, position.z - body.z) > 0.9 * body.scale;
/** It goes on there in the middle of the same step. */
function carryBody({ body, feet }, { position }) {
  const x = position.x - body.x,
    z = position.z - body.z;
  body.x += x;
  body.z += z;
  if (feet) carryFeet(feet, x, z);
}

/**
 * The game sets off, stops and turns at once; the body that is seen has a
 * mass. It catches up within half a second and never strays far.
 */
function followNavigation(model, anim, motion, dt) {
  const { body } = anim;
  const { x, y, z } = model.position;
  const gx = motion.velocityX || 0,
    gz = motion.velocityZ || 0;
  if (Math.hypot(gx, gz) > 0.25 && motion.isGrounded !== false)
    anim.roused = true;
  body.y = y;
  body.ground = motion.ground;
  body.scale = model.scale.y;
  const carried =
    motion.isGrounded === false ||
    model.userData.detail === "far" ||
    anim.overlay?.kind === "vault" ||
    anim.overlay?.name === "attack_leap";
  if (dt <= 0) return;
  if (strayed(body, model)) carryBody(anim, model);
  body.reel = Math.max(0, body.reel - dt / 0.75);
  const k = carried ? 26 : body.pull * (1 - 0.45 * smooth(0, 0.6, body.reel)),
    // A sleeper keeps facing its wall, whatever the game looks at.
    aim = anim.roused || !anim.shown ? model.rotation.y : body.yaw,
    turn = anim.roused ? (carried ? 26 : anim.heavy ? 7 : 10) : 10;
  const steps = Math.ceil(dt * 90),
    h = dt / steps;
  let ax = 0,
    az = 0;
  for (let i = 1; i <= steps; i++) {
    // Where the navigation was at this point of the frame.
    const late = dt - i * h;
    ax = k * k * (x - gx * late - body.x) + 2 * k * (gx - body.vx);
    az = k * k * (z - gz * late - body.z) + 2 * k * (gz - body.vz);
    body.vx += ax * h;
    body.vz += az * h;
    body.x += body.vx * h;
    body.z += body.vz * h;
    const spin = turn * turn * wrap(aim - body.yaw) - 2 * turn * body.turn;
    body.turn += spin * h;
    body.yaw += body.turn * h;
  }
  body.ax = damp(body.ax, ax, 30, dt);
  body.az = damp(body.az, az, 30, dt);
}

// ---------------------------------------------------------------------------
// Clips

/** The foot already on its way goes first, or else the one left behind. */
function firstStep(anim) {
  const { move, feet, body, id } = anim;
  const spans = move?.info.feet;
  if (!spans || !feet) return;
  const [left, right] = feet.map((f) => aheadOf(f, body));
  let first = feet.findIndex((f) => !f.down);
  const under = first < 0 ? 0 : feet[first].swing;
  if (first < 0) first = left <= right ? 0 : 1;
  const list = spans[first],
    i = Math.floor(hordeRandom(id, 39) * list.length);
  const leave = list[i][1] % 1,
    land = list[(i + 1) % list.length][0];
  const swung = (part) =>
    (leave + ((land - leave + 1) % 1 || 1) * clamp(part, 0, 0.9)) % 1;
  move.phase = swung(Math.max(under, FROM_REST));
  change(anim, 0.25);
}
// From a stand both feet are side by side: the middle of a stride.
const FROM_REST = 0.45;

/** The foot of a gait that touches the floor next (-1: both are down). */
function nextFoot(move) {
  const spans = move?.info.feet;
  if (!spans) return -1;
  const [left, right] = spans.map((list) => contactAt(list, move.phase));
  return Math.max(left, right) < 0 ? -1 : left > right ? 0 : 1;
}

/** Mix the clips of the frame into anim.pose; tells what drives the legs. */
function compose(model, anim, motion, clock, dt) {
  const { body, pose, ratio, move } = anim;
  const scale = body.scale;
  const speed = Math.hypot(body.vx, body.vz);
  const o = anim.overlay;

  // --- overlay ---
  let weight = 0;
  if (o) {
    const { duration } = o.clip;
    let done;
    if (o.kind === "vault") {
      done = clamp(o.phase ?? 0, 0, 1);
      o.time = done * duration;
    } else if (o.kind === "melee") {
      done = o.phase ?? 0;
      o.time = warpAttack(done, o.contact, o.info, duration);
    } else {
      done = clamp((clock - o.start) / o.duration, 0, 1);
      const from = o.kind === "emerge" ? (o.info.emergeFrom ?? 0.45) : 0;
      // A body losing its legs drops at once, then settles on its hands.
      const eased = o.kind === "fall" ? 1 - (1 - done) ** 2 : done;
      o.time = (from + eased * (1 - from)) * duration;
    }
    weight =
      (o.kind === "emerge" ? 1 : smooth(0, 0.09, done)) *
      (1 - smooth(o.kind === "emerge" ? 0.82 : 0.78, 1, done));
    o.weight = weight;
    if (done >= 1) anim.overlay = null;
  }

  // --- locomotion ---
  const natural = Math.max(0.2, (move?.info.speed || 0.8) * scale);
  const gx = motion.velocityX || 0,
    gz = motion.velocityZ || 0,
    asked = Math.hypot(gx, gz);
  // Only the way it wants to go counts: rocking back after a stop is no walk.
  // Nor is a slow push from the side or the front: the feet just shuffle.
  let pace = 0;
  if (asked > 0.05) {
    const ahead = (gx * Math.sin(body.yaw) + gz * Math.cos(body.yaw)) / asked;
    pace =
      (Math.max(0, (body.vx * gx + body.vz * gz) / asked) / natural) *
      Math.max(smooth(0.2, 0.7, ahead), smooth(0.55, 0.9, asked));
  }
  const walking = !!move && pace > (anim.walking ? 0.09 : 0.16);
  if (walking && !anim.walking && anim.moveWeight < 0.35 && !anim.crawling)
    firstStep(anim);
  // A stop takes one last step: the foot in the air comes down first.
  if (walking) anim.lastStep = -1;
  else if (anim.walking) anim.lastStep = nextFoot(move);
  // Whoever has just lost its legs takes none.
  if (
    anim.lastStep >= 0 &&
    (!move?.info.feet ||
      anim.feet?.[anim.lastStep].down ||
      contactAt(move.info.feet[anim.lastStep], move.phase) < 0)
  )
    anim.lastStep = -1;
  anim.walking = walking;
  const stepping = walking || anim.lastStep >= 0;
  anim.moveWeight = damp(
    anim.moveWeight,
    walking ? smooth(0.05, 0.3, pace) : stepping ? 0.7 : 0,
    walking ? 9 : 5,
    dt,
  );
  // Slower than the capture: shorter steps rather than slow motion.
  const suited = anim.crawling
    ? 1
    : clamp(pace ** 0.4, 0.68, 1.16) * anim.reflexes.self.stride;
  const reach = (anim.reach = damp(anim.reach ?? suited, suited, 10, dt));
  const cadence = clamp(
    Math.max(pace / reach, anim.lastStep >= 0 ? 0.8 : 0),
    0,
    2.6,
  );
  if (move) {
    const before = move.phase;
    if (stepping)
      move.phase = (before + (cadence * dt) / move.info.duration) % 1;
    // Footfalls of the gait, heard when the stride carries weight.
    if (anim.moveWeight * (1 - weight) > 0.45)
      for (const step of move.info.steps) {
        const crossed =
          move.phase >= before
            ? step > before && step <= move.phase
            : step > before || step <= move.phase;
        if (!crossed) continue;
        hordeEvent(model, "step", {
          running: speed > 2.2,
          crawling: !!anim.crawling,
        });
        footfall(anim.reflexes, 0, clamp(0.35 + speed * 0.3, 0, 1.5));
      }
  }
  const idle = anim.roused ? anim.idle : anim.asleep;
  if (idle !== anim.waiting) {
    if (anim.waiting && anim.moveWeight < 0.5) change(anim, 0.4);
    anim.waiting = idle;
  }
  if (idle) {
    idle.phase = (idle.phase + dt / idle.info.duration) % 1;
    sample(pose, idle.clip, idle.phase * idle.info.duration, true, ratio);
  }
  if (move && anim.moveWeight > 0.001) {
    sample(scratch, move.clip, move.phase * move.info.duration, true, ratio);
    blend(pose, scratch, idle ? anim.moveWeight : 1);
  }
  // Blows thrown on the move leave the legs to the gait.
  let own = weight;
  if (o && weight > 0) {
    sample(scratch, o.clip, o.time, false, ratio);
    if (o.kind === "melee" && o.name !== "attack_leap" && !anim.crawling) {
      own = weight * (1 - anim.moveWeight);
      blend(pose, scratch, weight, UPPER);
      blend(pose, scratch, own, LOWER);
    } else blend(pose, scratch, weight);
  }
  normalize(pose);

  // --- what is left of the previous motion ---
  const { rest } = anim;
  if (rest.fresh) {
    remember(rest.pose, anim.last, pose);
    rest.fresh = false;
  }
  if (rest.time < rest.length) {
    recall(pose, rest.pose, 1 - smooth(0, rest.length, rest.time));
    rest.time += dt;
  }
  anim.last.set(pose);
  return { own, reach, cadence, stepping };
}

// ---------------------------------------------------------------------------
// The performance: hips, trunk, gaze, arms and legs, joint by joint

const aimed = new Float32Array(3),
  faced = new Float32Array(3);

function perform(model, anim, motion, clock, dt, { legs, spit }) {
  const { rig, pose, body, reflexes, overlay: o } = anim;
  const { q, p } = rig;
  const data = model.userData;
  const { self } = reflexes;
  const kind = o?.kind;
  const scale = body.scale;
  const c = Math.cos(body.yaw),
    s = Math.sin(body.yaw);
  const speed = Math.hypot(body.vx, body.vz);
  const far = data.detail === "far";
  const { clutch } = motion;
  const carried =
    far ||
    !!clutch ||
    !anim.feet ||
    anim.crawling ||
    motion.isGrounded === false ||
    kind === "emerge" ||
    kind === "vault" ||
    kind === "fall" ||
    o?.name === "attack_leap";

  // --- nerves and loose parts ---
  anim.alive = damp(
    anim.alive,
    far || kind === "emerge" || kind === "fall" ? 0 : 1,
    far ? 2.5 : 4,
    dt,
  );
  const strange = anim.alive;
  updateReflexes(
    reflexes,
    {
      ax: carried ? 0 : body.ax * c - body.az * s,
      az: carried ? 0 : body.ax * s + body.az * c,
      turn: carried ? 0 : body.turn,
      clock,
      speed,
      weight: strange * (kind === "melee" ? 1 - o.weight * 0.6 : 1),
      crawling: !!anim.crawling,
      asleep: !anim.roused,
      fast: anim.fast,
    },
    dt,
  );

  const extra = reflexes.twist;
  extra[J.chest * 3 + 1] += anim.lead || 0;
  if (spit >= 0) {
    const load = loading(spit),
      release = releasing(spit);
    extra[J.spine1 * 3] += -0.16 * load + 0.2 * release;
    extra[J.chest * 3] += -0.24 * load + 0.3 * release;
    extra[J.neck * 3] += -0.25 * load + 0.35 * release;
    extra[J.head * 3] += -0.2 * load + 0.3 * release;
  }

  // --- where the feet go ---
  let stepping = -1;
  if (!carried) {
    readLegs(
      anim.feet,
      rig,
      pose,
      scale,
      1 + (legs.reach - 1) * anim.moveWeight,
    );
    const { move } = anim;
    const gait =
      legs.stepping && anim.moveWeight > 0.12 && legs.own < 0.5
        ? {
            spans: move.info.feet,
            phase: move.phase,
            share: anim.moveWeight,
            last: anim.lastStep >= 0,
            stance:
              (move.info.stance * move.info.duration) /
              Math.max(0.25, legs.cadence),
          }
        : null;
    const before = [anim.feet[0].step, anim.feet[1].step];
    // A blow struck from a standstill has steps of its own.
    const lunge = kind === "melee" &&
      legs.own > 0.35 &&
      o.info.feet && {
        spans: o.info.feet,
        phase: o.time / o.clip.duration,
        share: legs.own,
        stance: 0.3,
      };
    stepping = planFeet(
      anim.feet,
      body,
      lunge || (gait?.spans ? gait : null),
      dt,
    );
    // A step taken on the spot is heard too.
    before.forEach((was, k) => {
      if (was && !anim.feet[k].step && anim.feet[k].down) {
        hordeEvent(model, "step", { running: false, crawling: false });
        footfall(reflexes, k, 0.5);
      }
    });
  } else if (anim.feet) freeFeet(anim.feet, dt);

  // --- hips ---
  const place = {
    x: model.position.x,
    z: model.position.z,
    yaw: model.rotation.y,
  };
  const own = wrap(body.yaw - place.yaw);
  placeJoint(rig, pose, J.pelvis);
  if (!carried && legs.reach !== 1)
    p[2] *= 1 + (legs.reach - 1) * anim.moveWeight;
  // One foot leaves the floor: the weight moves over the other.
  anim.shift = damp(
    anim.shift || 0,
    stepping < 0 ? 0 : stepping === 0 ? -1 : 1,
    9,
    dt,
  );
  const leanX = reflexes.leanX,
    leanZ = reflexes.leanZ + anim.shift * 0.05;
  p[0] += anim.shift * 0.045;
  p[1] -= (reflexes.sink + Math.abs(anim.shift) * 0.012) / scale;
  if (!anim.crawling) {
    // Lean from the ankles, not from the waist.
    p[0] -= p[1] * leanZ;
    p[2] += p[1] * leanX;
    twist(q, 0, leanX, 0, leanZ);
  }
  turnPoint(p, 0, own);
  twist(q, 0, 0, own, 0);
  if (!carried) {
    const dx = (body.x - place.x) / scale,
      dz = (body.z - place.z) / scale;
    p[0] += dx * Math.cos(place.yaw) - dz * Math.sin(place.yaw);
    p[2] += dx * Math.sin(place.yaw) + dz * Math.cos(place.yaw);
  }

  // --- trunk ---
  placeJoint(rig, pose, J.spine);
  bend(anim, J.spine1, own);
  bend(anim, J.chest, own);
  // Clinging to the prey, or thrown at it: bent over it, whatever its height.
  const lunge =
    motion.ward && motion.actionLeap
      ? Math.sin(Math.PI * smooth(0.09, 0.8, motion.actionPhase))
      : 0;
  anim.grip = damp(
    anim.grip || 0,
    motion.ward && motion.gripping ? 1 : 0,
    19,
    dt,
  );
  const reach =
    motion.viewer && !anim.crawling ? Math.max(anim.grip, lunge) : 0;
  if (reach > 0.01) {
    const over = clamp(1.48 - motion.viewer.y, 0, 0.53),
      sway = clock * 7.2 + anim.id,
      roll = Math.sin(sway) * 0.05;
    steady(rig, J.spine1, 0.63 + over * 0.65, 0, roll, reach);
    placeJoint(rig, pose, J.chest);
    steady(
      rig,
      J.chest,
      0.76 + over * 0.72,
      0.16 * Math.sin(sway),
      roll,
      reach,
    );
  }
  if (clutch) {
    const { pitch = 0, yaw = 0, roll = 0, share = 1 } = clutch;
    steady(rig, J.spine1, pitch * 0.55, yaw * 0.5, roll * 0.6, share);
    placeJoint(rig, pose, J.chest);
    steady(rig, J.chest, pitch, yaw, roll, share);
  }
  const thighs = [J.thighL, J.thighR];
  for (const j of thighs) placeJoint(rig, pose, j);
  if (!clutch) holdBack(anim, model, motion.viewer, dt);
  if (!carried) {
    // Down at the pace of a knee that gives, up again in its own time. A foot
    // that stays out of reach leaves the floor.
    const [left, right] = anim.feet;
    const need = Math.min(
      reachDown(anim.feet, rig, body, place),
      0.06 + Math.max(0, -left.floor, -right.floor),
    );
    anim.drop =
      need > anim.drop
        ? Math.min(need, anim.drop + 0.6 * dt)
        : damp(anim.drop, need, 7, dt);
  } else anim.drop = damp(anim.drop, 0, 7, dt);
  for (const j of [J.pelvis, J.spine, J.spine1, J.chest, ...thighs])
    p[j * 3 + 1] -= anim.drop;

  // --- eyes on the prey ---
  bend(anim, J.neck, own);
  gaze(anim, model, motion, { own, place, kind, strange, spit }, dt);

  // --- arms ---
  poseArms(anim, model, motion, { own, kind, clock, reach }, dt);

  // --- legs ---
  if (carried)
    for (const side of ["L", "R"])
      for (const key of ["thigh", "calf", "foot", "toe"])
        placeJoint(rig, pose, J[key + side]);
  else solveLegs(anim.feet, rig, body, place);

  speak(anim, data, clock, spit, dt, clutch);
  writeBones(rig);
  anim.shown = true;
}

/** Turn a joint's position about the vertical through the body. */
function turnPoint(p, i, yaw) {
  const x = p[i],
    z = p[i + 2];
  p[i] = x * Math.cos(yaw) + z * Math.sin(yaw);
  p[i + 2] = z * Math.cos(yaw) - x * Math.sin(yaw);
}

/** Place a joint and add its reflexes, given in the body's own axes. */
function bend(anim, j, own) {
  const { rig, pose, reflexes } = anim;
  placeJoint(rig, pose, j);
  const t = reflexes.twist,
    x = t[j * 3],
    z = t[j * 3 + 2];
  const c = Math.cos(own),
    s = Math.sin(own);
  twist(rig.q, j * 4, x * c + z * s, t[j * 3 + 1], z * c - x * s);
}

const seen = { x: 0, y: 0, z: 0, distance: Infinity };
/** The camera in the space of the model. */
function locate(model, viewer) {
  const dx = viewer.x - model.position.x,
    dz = viewer.z - model.position.z,
    c = Math.cos(model.rotation.y),
    s = Math.sin(model.rotation.y);
  const scale = model.scale.y;
  seen.x = (dx * c - dz * s) / scale;
  seen.y = (viewer.y - model.position.y) / scale;
  seen.z = (dx * s + dz * c) / scale;
  seen.distance = Math.hypot(dx, dz);
  return seen;
}

/**
 * Lunges and hunched swings must not push a torso through the local camera:
 * the body leans back, as far as its balance allows, while the arms still
 * sweep across the screen. One that walks past the camera pays no attention.
 */
function holdBack(anim, model, viewer, dt) {
  const { p } = anim.rig,
    { held } = anim;
  let x = 0,
    z = 0;
  const eye = viewer && locate(model, viewer);
  if (eye && eye.distance < 2.4) {
    const flat = Math.hypot(eye.x, eye.z) || 1;
    const along = (p[J.chest * 3] * eye.x + p[J.chest * 3 + 2] * eye.z) / flat;
    const excess = along - (eye.distance - 0.62) / model.scale.y;
    const most = 0.4 * smooth(0.1, 0.5, eye.distance);
    x = (eye.x / flat) * clamp(excess, 0, most);
    z = (eye.z / flat) * clamp(excess, 0, most);
  }
  held[0] = damp(held[0], x, 14, dt);
  held[1] = damp(held[1], z, 14, dt);
  for (const j of [J.pelvis, J.spine, J.spine1, J.chest, J.thighL, J.thighR]) {
    p[j * 3] -= held[0];
    p[j * 3 + 2] -= held[1];
  }
}

/** The face of a joint's bind pose, wherever it now looks. */
function facing(rig, j) {
  const b = rig.bind,
    i = j * 4;
  back[0] = -b[i];
  back[1] = -b[i + 1];
  back[2] = -b[i + 2];
  back[3] = b[i + 3];
  spin(aimed, 0, back, 0, 0, 0, 1);
  spin(faced, 0, rig.q, i, aimed[0], aimed[1], aimed[2]);
  return faced;
}
const back = new Float32Array(4);

/**
 * The trunk lurches, the head does not: it stays on its prey, first the
 * skull, then the neck, and the chest comes round last.
 */
function gaze(anim, model, motion, { own, place, kind, strange, spit }, dt) {
  const { rig, reflexes, overlay } = anim;
  const { self, away } = reflexes;
  bend(anim, J.head, own);
  const face = facing(rig, J.head);
  const yaw = Math.atan2(face[0], face[2]),
    pitch = -Math.asin(clamp(face[1], -1, 1));
  let wantYaw = wrap((motion.targetYaw ?? place.yaw) - place.yaw),
    wantPitch = 0.08,
    near = 0;
  if (motion.viewer) {
    const eye = locate(model, motion.viewer);
    const head = J.head * 3;
    const x = eye.x - rig.p[head],
      z = eye.z - rig.p[head + 2],
      d = Math.hypot(x, z),
      to = Math.atan2(x, z);
    // Another player may be the prey: only stare at this one if it is them.
    if (Math.abs(wrap(to - wantYaw)) < 0.5) {
      wantYaw = to;
      wantPitch = Math.atan2(rig.p[head + 1] + 0.07 - eye.y, Math.max(d, 0.35));
      near = 1 - smooth(2, 9, d);
    }
  }
  const allowed = anim.roused && kind !== "emerge" && kind !== "fall";
  let hold = allowed ? strange * (1 - away) * (1 - reflexes.shock) : 0;
  hold *= self.stare + (1 - self.stare) * near;
  if (kind === "melee") hold *= 1 - overlay.weight * 0.45;
  if (spit >= 0) hold *= 0.3;
  const lost = away > 0.1 || reflexes.shock > 0.3;
  anim.hold = damp(anim.hold || 0, hold, lost ? 22 : 6, dt);
  const reachable = own + clamp(wrap(wantYaw - own), -1.35, 1.35);
  anim.lookY = damp(anim.lookY, wrap(reachable - yaw), 10, dt);
  anim.lookX = damp(anim.lookX, clamp(wantPitch - pitch, -1, 0.8), 10, dt);
  // The chest follows late, and only so far.
  anim.lead = damp(
    anim.lead || 0,
    clamp(wrap(wantYaw - own), -0.9, 0.9) * 0.3 * hold,
    3,
    dt,
  );
  const y = anim.lookY * anim.hold,
    x = anim.lookX * anim.hold;
  if (Math.abs(x) + Math.abs(y) < 1e-4) return;
  const across = Math.cos(yaw),
    deep = -Math.sin(yaw);
  twist(rig.q, J.neck * 4, x * 0.4 * across, y * 0.42, x * 0.4 * deep);
  bend(anim, J.head, own);
  twist(rig.q, J.head * 4, x * 0.6 * across, y * 0.58, x * 0.6 * deep);
}

/** Bring a limb round towards a direction in the body's own axes. */
function direct(anim, j, child, own, x, y, z, share) {
  const { rig } = anim;
  const { offset, q } = rig,
    k = child * 3;
  const n = 1 / Math.hypot(offset[k], offset[k + 1], offset[k + 2]),
    m = 1 / Math.hypot(x, y, z);
  spin(aimed, 0, q, j * 4, offset[k] * n, offset[k + 1] * n, offset[k + 2] * n);
  const c = Math.cos(own),
    s = Math.sin(own);
  swing(
    q,
    j * 4,
    aimed[0],
    aimed[1],
    aimed[2],
    (x * c + z * s) * m,
    y * m,
    (z * c - x * s) * m,
    share,
  );
}

/** How much the arms want the prey: hands come up as it gets close. */
function hunger(anim, model, motion, kind, dt) {
  let want = 0;
  if (motion.viewer && anim.roused && !anim.crawling && !kind) {
    const eye = locate(model, motion.viewer);
    if (eye.z > 0 && Math.abs(eye.x) < eye.z * 1.2)
      want = 1 - smooth(1.6, 3.9, eye.distance);
  }
  anim.want = damp(anim.want, want, want > anim.want ? 4.5 : 3, dt);
  return anim.want;
}

/** Shoulders to fingertips of both arms. */
function poseArms(anim, model, motion, { own, kind, clock, reach }, dt) {
  const { rig, reflexes, id } = anim;
  const { self } = reflexes;
  const { clutch } = motion;
  const want = clutch ? 0 : hunger(anim, model, motion, kind, dt);
  const cuts = model.userData.cuts || 0;
  const lean = Math.sin(clock * 7.2 + id) * 0.05;
  for (const side of ["L", "R"]) {
    const sign = side === "L" ? 1 : -1;
    const arm = J[`arm${side}`],
      elbow = J[`forearm${side}`],
      hand = J[`hand${side}`];
    const lost = cuts & (side === "L" ? ARM_LEFT : ARM_RIGHT);
    const share = lost
      ? 0
      : want * (side === self.lead ? 0.85 : 0.85 * self.other);
    // Each hand gropes on its own time.
    const grasp = Math.sin(clock * (2.1 + self.other) + id * 1.7 + sign * 1.3);
    bend(anim, J[`clavicle${side}`], own);
    bend(anim, arm, own);
    const hold = !lost && clutch?.hands?.[side];
    if (hold) {
      seize(anim, model, { arm, elbow, hand, sign, own }, hold, clutch);
      continue;
    }
    if (share > 0.01)
      direct(anim, arm, elbow, own, sign * 0.3, -0.42 + 0.12 * grasp, 1, share);
    if (reach > 0.01)
      direct(anim, arm, elbow, 0, sign * 0.6, -0.16 + sign * lean, 1, reach);
    bend(anim, elbow, own);
    if (share > 0.01)
      direct(
        anim,
        elbow,
        hand,
        own,
        -sign * 0.16,
        0.12 + 0.16 * grasp,
        1,
        share,
      );
    // Both hands seize the shoulders of the prey.
    if (reach > 0.01)
      direct(anim, elbow, hand, 0, -sign * 0.45, 0.45 + lean, 1, reach);
    bend(anim, hand, own);
    if (share > 0.01)
      twist(rig.q, hand * 4, (0.25 - 0.3 * grasp) * share, 0, 0);
  }
}

const wrist = { x: 0, y: 0, z: 0 },
  bent = { x: 0, y: 0, z: 0 };
/** Both bones of an arm at once, for a wrist that must be at a given place. */
function seize(
  anim,
  model,
  { arm, elbow, hand, sign, own },
  at,
  { share = 1 },
) {
  const { rig } = anim,
    { offset, p } = rig;
  const c = Math.cos(model.rotation.y),
    s = Math.sin(model.rotation.y),
    { scale, position } = model;
  const dx = at.x - position.x,
    dz = at.z - position.z,
    k = arm * 3;
  wrist.x = (dx * c - dz * s) / scale.y - p[k];
  wrist.y = (at.y - position.y) / scale.y - p[k + 1];
  wrist.z = (dx * s + dz * c) / scale.y - p[k + 2];
  const upper = Math.hypot(...offset.subarray(elbow * 3, elbow * 3 + 3)),
    fore = Math.hypot(...offset.subarray(hand * 3, hand * 3 + 3));
  const far = Math.hypot(wrist.x, wrist.y, wrist.z) || 1e-3,
    reach = clamp(far, Math.abs(upper - fore) + 0.02, upper + fore - 0.004);
  const ux = wrist.x / far,
    uy = wrist.y / far,
    uz = wrist.z / far;
  // The elbow goes out and down, away from the line of the arm.
  let ex = sign * 0.75,
    ey = -0.7,
    ez = -0.25;
  const along = ex * ux + ey * uy + ez * uz;
  ex -= along * ux;
  ey -= along * uy;
  ez -= along * uz;
  const out = Math.hypot(ex, ey, ez) || 1;
  const near = (reach * reach + upper * upper - fore * fore) / (2 * reach),
    high = Math.sqrt(Math.max(0, upper * upper - near * near));
  bent.x = ux * near + (ex / out) * high;
  bent.y = uy * near + (ey / out) * high;
  bent.z = uz * near + (ez / out) * high;
  direct(anim, arm, elbow, 0, bent.x, bent.y, bent.z, share);
  bend(anim, elbow, own);
  direct(
    anim,
    elbow,
    hand,
    0,
    ux * reach - bent.x,
    uy * reach - bent.y,
    uz * reach - bent.z,
    share,
  );
  bend(anim, hand, own);
  // Fingers dig in, let go, dig in again.
  if (at.curl) twist(rig.q, hand * 4, at.curl * ux, at.curl * uy, at.curl * uz);
}

/** Moans between long pauses, a gaping mouth in the blows. */
function speak(anim, data, clock, spit, dt, clutch) {
  const { rig, pose, overlay: o, reflexes } = anim;
  if (clock >= anim.jawNext) {
    const r = hordeRandom(anim.id, Math.floor(clock * 3));
    anim.jawTarget = r < 0.45 ? 0.08 + r * 0.5 : 0.02;
    anim.jawNext = clock + 0.35 + r * 1.2;
  }
  let open = anim.jawTarget;
  if (!anim.moveWeight) open = Math.max(open, anim.waiting?.info.jaw || 0);
  if (o?.kind === "melee")
    open = Math.max(open, 0.42 * (1 - smooth(0.55, 0.9, o.phase ?? 0)));
  if (spit >= 0)
    open = Math.max(open, 0.35 * loading(spit) + 0.55 * releasing(spit));
  open = Math.max(open, 0.16 * anim.want + 0.44 * (anim.grip || 0));
  if (clutch) open = Math.max(open, clutch.jaw || 0);
  anim.jaw = damp(anim.jaw, open, 10, dt);
  const angle = clamp(
    anim.jaw + (reflexes.jaw + reflexes.self.mouth) * anim.alive,
    0,
    data.jawLimit ?? 0.5,
  );
  placeJoint(rig, pose, J.jaw);
  gape(rig.q, angle);
}
const hinge = new Float32Array(4);
/** The clips have no jaw track: open it from the bind pose, about its hinge. */
function gape(q, angle) {
  hinge[2] = Math.sin(angle / 2);
  hinge[3] = Math.cos(angle / 2);
  mul(q, J.jaw * 4, q, J.jaw * 4, hinge, 0);
}
// Spitting: rear back with the mouth open, then throw the head forward.
const loading = (spit) => Math.sin(Math.PI * clamp(spit / 0.55, 0, 1));
const releasing = (spit) =>
  smooth(0.5, 0.58, spit) * (1 - smooth(0.62, 0.9, spit));

// ---------------------------------------------------------------------------
// Deaths

export function startHordeDeath(enemy) {
  const model = enemy.model;
  const data = model.userData;
  const anim = data.horde?.anim;
  if (!anim) return;
  const getup = enemy.prone && anim.overlay;
  if (enemy.prone && (!getup || getup.time < getup.clip.duration * 0.42)) {
    // Shot before it was up: it drops back where it lay, and must never
    // blend into a standing fall.
    anim.death = { time: 0, duration: 0.34, sink: getup, from: getup?.time };
    hordeEvent(model, "death", { fallDelay: 0.2 });
    return;
  }
  const hit = data.hitReaction || {};
  const name = chooseFall(anim, data, hit);
  const clip = hordeClip(name),
    info = hordeClipInfo(name) || {};
  const { body } = anim;
  if (strayed(body, model)) carryBody(anim, model);
  // The fall starts at a walk of its own: add what this body had beyond that.
  const pace = (info.pace || 0) * body.scale;
  anim.death = {
    name,
    clip,
    time: 0,
    duration: clip?.duration || 2,
    x: body.x - model.position.x,
    z: body.z - model.position.z,
    vx: body.vx - pace * Math.sin(body.yaw),
    vz: body.vz - pace * Math.cos(body.yaw),
  };
  anim.overlay = null;
  anim.rest.fresh = true;
  hordeEvent(model, "death", { fallDelay: info.thud ?? 0.45 });
}

/** Falls that need a shot from the front. */
const THROWN = ["death_back", "death_side"];
/** Headshots: every string cut at once. */
const LIMP = ["death_collapse", "death_heap"];
/** Drawn by what happens to the body, never by chance. */
const SPECIAL = ["death_blast", "death_tumble"];

/** How this body goes down: what hit it, how fast it went, who is in the way. */
function chooseFall(anim, data, hit) {
  const { pools, body, id } = anim;
  if (anim.crawling) return pools.crawl?.death || "death_crawl";
  const front = (hit.push ?? 1) > 0;
  const room = roomAhead(body, anim.viewer) - 0.45;
  const fits = (name) =>
    hordeClip(name) &&
    (front || !THROWN.includes(name)) &&
    hordeClipInfo(name).ahead * body.scale < room;
  const has = (name) => pools.death.includes(name) && fits(name);
  if (data.headDestroyed) return either(pick(LIMP, id, 60), id, 62);
  if (hit.heavy && front && has("death_blast"))
    return either("death_blast", id, 62);
  if (Math.hypot(body.vx, body.vz) > 2.2 && has("death_tumble"))
    return either("death_tumble", id, 62);
  const list = pools.death.filter((n) => !SPECIAL.includes(n) && fits(n));
  const name = pick(list.length ? list : LIMP, id, 60);
  // Spun round by the shoulder that was hit; the clip is hit on its left.
  if (name === "death_side") return hit.side > 0 ? `${name}_m` : name;
  return either(name, id, 62);
}

/** Free floor in front of a body before it would fall onto the camera. */
function roomAhead(body, viewer) {
  if (!viewer) return Infinity;
  const dx = viewer.x - body.x,
    dz = viewer.z - body.z,
    s = Math.sin(body.yaw),
    c = Math.cos(body.yaw);
  const ahead = dx * s + dz * c,
    aside = Math.abs(dx * c - dz * s);
  return ahead > 0 && aside < 0.8 ? ahead : Infinity;
}

/** Advance a death; returns false once the body lies still. */
export function animateHordeDeath(enemy, dt) {
  const { model } = enemy;
  const anim = model.userData.horde?.anim;
  if (!anim) return false;
  if (!anim.death) startHordeDeath(enemy);
  const { death } = anim;
  if (death.done) return false;
  death.time += dt;
  if (death.sink) {
    const t = Math.min(1, death.time / death.duration);
    layPose(model, anim, death.sink.clip, death.from * (1 - t * t));
  } else if (death.clip) fall(model, anim, death, dt);
  if (death.time > death.duration + 0.2) death.done = true;
  return true;
}

function fall(model, anim, death, dt) {
  const { pose, rest, rig } = anim;
  normalize(sample(pose, death.clip, death.time, false, anim.ratio));
  anim.jaw = damp(
    anim.jaw,
    Math.min(SLACK, model.userData.jawLimit ?? 0.5),
    6,
    dt,
  );
  gape(pose, anim.jaw);
  if (rest.fresh) {
    remember(rest.pose, rig.local, pose);
    rest.fresh = false;
  }
  // The last stride shows through the start of the fall.
  const share = 1 - smooth(0, 0.34, death.time);
  if (share > 0) recall(pose, rest.pose, share);
  const keep = Math.exp(-7 * dt);
  death.x += (death.vx * (1 - keep)) / 7;
  death.z += (death.vz * (1 - keep)) / 7;
  death.vx *= keep;
  death.vz *= keep;
  const c = Math.cos(model.rotation.y),
    s = Math.sin(model.rotation.y);
  shiftRoot(
    rig,
    pose,
    (death.x * c - death.z * s) / model.scale.y,
    (death.x * s + death.z * c) / model.scale.y,
  );
  show(anim);
}
