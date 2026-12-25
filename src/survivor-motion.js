import * as T from "three";
import {
  aheadOf,
  carryFeet,
  createFeet,
  freeFeet,
  planFeet,
  reachDown,
  readLegs,
  solePoints,
  solveLegs,
} from "./horde/feet.js";
import {
  J,
  blend,
  createRig,
  mix,
  newPose,
  normalize,
  placeJoint,
  recall,
  remember,
  sample,
  spin,
  steady,
  swing,
  twist,
  writeBones,
} from "./horde/pose.js";
import {
  COLLAPSE,
  fendOff,
  gropeAhead,
  keepAbove,
  kick,
  lie,
  riseTime,
  settle,
} from "./survivor-crawl.js";

// How a teammate moves. Below the belt: captured gaits mixed by speed, on the
// feet of the horde, which hold the floor and step round when the body turns.
// Above it: the weapon points exactly where its owner aims, the trunk turns
// and bends behind it, and both hands stay on their grips. What they do on the
// ground is in survivor-crawl.js.

const { clamp, damp, lerp, smoothstep } = T.MathUtils;
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
const GAITS = ["Walk", "Sneak", "Jog", "Sprint"];
const TRUNK = [J.pelvis, J.spine, J.thighL, J.thighR];
/** How far the hips turn toward a move to the side, and when it is backwards. */
const HIPS = 0.8,
  BACKWARDS = 1.95,
  FORWARDS = 1.4;
// Longest reach as a share of the arm length: a straight elbow looks locked.
const REACH = 0.975;
// An arm too short for a long weapon: how far its shoulder may follow it, in
// radians, and how far its hand may slip back along the handguard, in metres.
const SHRUG = 0.5,
  SLIP = 0.1;
/** Acts that keep the belly on the ground, or bring it there. */
const LOW = new Set(["Drop", "Prone", "Out"]);
/** How far the legs of somebody who crawls trail behind a turn, in radians. */
const TRAIL = 0.75;

/**
 * `ground`: the clips of the horde that a teammate borrows once down, and the
 * height of the hips they were made for.
 */
export function createMotion(model, { mesh, bones, clips, meta, ground }) {
  const pack = { soles: solePoints(mesh) };
  const rig = createRig(model, { bones, skeleton: mesh.skeleton, pack });
  const table = {};
  for (const [name, info] of Object.entries(meta.clips)) {
    const clip = clips.find((c) => c.name === name);
    table[name] = { ...info, clip, duration: clip.duration };
  }
  for (const [name, clip] of Object.entries(ground.clips))
    table[name] = { clip, duration: clip.duration };
  const hips = point.setFromMatrixPosition(
    restOf(rig, mesh.skeleton, J.pelvis),
  ).y;
  return {
    rig,
    ratio: hips / ground.hips,
    clips: table,
    feet: createFeet(rig),
    hands: {
      L: handOf(rig, mesh.skeleton, "L", meta.knuckles.L),
      R: handOf(rig, mesh.skeleton, "R", meta.knuckles.R),
    },
    lamp: inJoint(rig, mesh.skeleton, J.head, meta.sockets.lamp.at),
    body: {
      x: 0,
      y: 0,
      z: 0,
      yaw: 0,
      vx: 0,
      vz: 0,
      turn: 0,
      scale: 1,
      slow: 1,
    },
    pose: newPose(),
    last: newPose(),
    rest: { pose: newPose(), time: 0, length: 0, fresh: false },
    act: null,
    shown: false,
    way: 1,
    phase: 0,
    time: 0,
    /** Shares, 0 to 1: of the gait, of the crouch, of the aim, of the run. */
    move: 0,
    low: 0,
    raised: 0,
    run: 0,
    kick: 0,
    /** Of a trunk held up behind the weapon, of one on its belly. */
    upright: 1,
    prone: 0,
    /** Of each hand on its grip. */
    holdL: 1,
    holdR: 1,
    /** Of the syringe going into the forearm, and since when. */
    treat: 0,
    treated: 0,
    /** Turns of the crawl, two pulls each, and its share. */
    pull: 0,
    haul: 0,
    /** A foot, or an elbow, has just taken the weight. */
    landed: false,
    drop: 0,
    shift: 0,
    pitch: 0,
  };
}

const rest = new T.Matrix4(),
  basis = new T.Matrix4(),
  across = new T.Vector3();
function restOf(rig, skeleton, j) {
  const i = skeleton.bones.indexOf(rig.bones[j]);
  return rest.copy(skeleton.boneInverses[i]).invert();
}
/** A point of the model at rest, as the joint that carries it sees it. */
function inJoint(rig, skeleton, j, at) {
  return new T.Vector3()
    .fromArray(at)
    .applyMatrix4(restOf(rig, skeleton, j).invert());
}
/** Rotation of the frame of a hand: along it, and across its knuckles. */
function frameOf(forward, lateral, out) {
  forward.normalize();
  lateral.addScaledVector(forward, -lateral.dot(forward)).normalize();
  across.crossVectors(forward, lateral);
  return out.setFromRotationMatrix(basis.makeBasis(forward, lateral, across));
}
/** From the frame of a closed hand to its joint, and the length of its palm. */
function handOf(rig, skeleton, side, knuckles) {
  const [middle, first, last] = knuckles.map((p) =>
    new T.Vector3().fromArray(p),
  );
  const j = J["hand" + side],
    wrist = new T.Vector3().setFromMatrixPosition(restOf(rig, skeleton, j)),
    along = middle.sub(wrist),
    length = along.length();
  const local = frameOf(along, first.sub(last), new T.Quaternion())
    .invert()
    .multiply(new T.Quaternion().fromArray(rig.bind, j * 4));
  return { local, length };
}

// ---------------------------------------------------------------------------

/** Melt the next pose out of the one on screen. */
function change(m, seconds) {
  m.rest.fresh = m.shown;
  m.rest.time = 0;
  m.rest.length = m.shown ? seconds : 0;
}
function play(m, name, seconds) {
  m.act = name && { name, time: 0 };
  change(m, seconds);
}

/** Falling, crawling, getting up or kneeling over somebody. */
function chooseAct(m, { down, dead, held, reviving }, dt) {
  const name = m.act?.name;
  if (held) {
    if (name !== "Held") play(m, "Held", 0.16);
  } else if (dead) {
    if (name !== "Out") play(m, "Out", 0.8);
  } else if (down) {
    // Already on the ground when it comes into view, or spat out by a grave.
    if (!m.shown || name === "Held" || name === "Out") play(m, "Prone", 0.3);
    else if (!LOW.has(name)) play(m, "Drop", 0.16);
    else if (name === "Drop" && m.act.time > COLLAPSE) play(m, "Prone", 0.45);
  } else if (LOW.has(name)) play(m, "Rise", 0.3);
  else if (name === "Held") play(m, null, 0);
  else if (name === "Rise") {
    if (m.act.time > riseTime(m) * 0.94) play(m, null, 0.45);
  } else if (reviving !== (name === "Kneel"))
    play(m, reviving ? "Kneel" : null, 0.4);
  if (m.act) m.act.time += dt;
}

/** The body that is seen: where it stands, how fast it goes, its hips. */
function follow(m, model, { long, still, low }, dt) {
  const { body } = m,
    { x, y, z } = model.position;
  const dx = x - body.x,
    dz = z - body.z;
  if (!m.shown || Math.hypot(dx, dz) > 1.4) {
    // Put there rather than walked.
    if (m.shown) carryFeet(m.feet, dx, dz);
    else body.yaw = model.rotation.y;
    body.vx = body.vz = 0;
  } else if (dt > 0) {
    body.vx = damp(body.vx, dx / dt, 16, dt);
    body.vz = damp(body.vz, dz / dt, 16, dt);
  }
  body.x = x;
  body.y = y;
  body.z = z;
  if (m.act?.name === "Held") body.yaw = model.rotation.y;
  if (still || dt <= 0) return;
  const speed = Math.hypot(body.vx, body.vz);
  if (speed > 0.35 && !low) {
    const heading = wrap(Math.atan2(body.vx, body.vz) - model.rotation.y);
    const way = Math.abs(heading) > (m.way < 0 ? FORWARDS : BACKWARDS) ? -1 : 1;
    if (way !== m.way) {
      m.way = way;
      m.phase = 1 - m.phase;
    }
    m.heading = clamp(way < 0 ? wrap(heading - Math.PI) : heading, -HIPS, HIPS);
  }
  // A rifle is shot with the left foot in front. On the ground the legs come
  // round in their own time.
  const goal =
    model.rotation.y +
    (low ? 0 : lerp(long ? -0.5 : -0.2, m.heading ?? 0, m.move));
  const steps = Math.ceil(dt * 90),
    h = dt / steps,
    [pull, hold] = low ? [16, 8] : [100, 20];
  for (let i = 0; i < steps; i++) {
    body.turn += (pull * wrap(goal - body.yaw) - hold * body.turn) * h;
    body.yaw += body.turn * h;
  }
  if (low) body.yaw = goal - clamp(wrap(goal - body.yaw), -TRAIL, TRAIL);
}

const scratch = newPose();
const spans = [[[0, 0]], [[0, 0]]];
const mixed = { stride: 0, duration: 0 };

/** What the legs do at this speed: gaits that all start on the left foot. */
function mixGaits(m, speed) {
  const jog = smoothstep(speed, 2.3, 3.1) * (1 - m.low),
    sprint = smoothstep(speed, 4.5, 6);
  const weights = [
    (1 - jog) * (1 - m.low),
    m.low,
    jog * (1 - sprint),
    jog * sprint,
  ];
  mixed.stride = mixed.duration = 0;
  let left = 0,
    from = 0,
    to = 0;
  GAITS.forEach((name, i) => {
    const w = weights[i],
      { duration, speed: natural, feet } = m.clips[name];
    mixed.stride += w * duration * natural;
    mixed.duration += w * duration;
    left += w * feet[0][1];
    from += w * feet[1][0];
    to += w * feet[1][1];
  });
  // Played backwards, a foot lands where it would have left.
  const [l] = spans[0],
    [r] = spans[1];
  if (m.way > 0) {
    l[0] = 0;
    l[1] = left;
    r[0] = from;
    r[1] = to;
  } else {
    l[0] = 1 - left;
    l[1] = 1;
    const start = (2 - to) % 1;
    r[0] = start;
    r[1] = start + to - from;
  }
  return weights;
}

/** The foot left behind goes first, and is already on its way. */
function setOff(m) {
  const [left, right] = m.feet.map((f) => aheadOf(f, m.body) * m.way);
  const [[from, to]] = spans[left <= right ? 0 : 1];
  m.phase = (to + (1 - (to - from)) * 0.3) % 1;
}

function compose(m, { still, flying }, dt) {
  const { pose, clips, body } = m;
  const speed = Math.hypot(body.vx, body.vz);
  m.landed = false;
  if (still) {
    m.move = 0;
    if (!lie(m, dt)) {
      const { clip, loop } = clips[m.act.name];
      sample(pose, clip, m.act.time, loop, 1);
    }
  } else {
    const weights = mixGaits(m, speed);
    if (m.move < 0.08 && speed > 0.3) setOff(m);
    m.move = damp(
      m.move,
      smoothstep(speed, 0.15, 0.8),
      speed > 0.3 ? 9 : 6,
      dt,
    );
    const pace = (speed * mixed.duration) / mixed.stride;
    // Slower than the capture: shorter steps rather than slow motion.
    m.reach = clamp(pace ** 0.4, 0.68, 1.16);
    m.cadence = clamp(pace / m.reach, 0.25, 2.2);
    if (m.move > 0.02 && !flying) {
      const before = m.phase;
      m.phase = (before + (m.cadence * dt) / mixed.duration) % 1;
      const half = before < 0.5 && m.phase >= 0.5;
      m.landed = m.move > 0.35 && (half || m.phase < before);
    }
    m.time += dt;
    sample(pose, clips.Idle.clip, m.time, true, 1);
    if (m.low > 0.001)
      blend(pose, sample(scratch, clips.Crouch.clip, m.time, true, 1), m.low);
    // In the air the legs stay as they left the floor, knees up.
    const at = flying ? 0.35 : m.way > 0 ? m.phase : 1 - m.phase;
    let sum = 1 - m.move;
    GAITS.forEach((name, i) => {
      const w = weights[i] * m.move;
      if (w < 0.002) return;
      sum += w;
      const { clip, duration } = clips[name];
      blend(pose, sample(scratch, clip, at * duration, true, 1), w / sum);
    });
  }
  normalize(pose);
  const left = m.rest;
  if (left.fresh) {
    remember(left.pose, m.last, pose);
    left.fresh = false;
  }
  if (left.time < left.length) {
    recall(pose, left.pose, 1 - smoothstep(left.time, 0, left.length));
    left.time += dt;
  }
  m.last.set(pose);
}

// ---------------------------------------------------------------------------

const place = { x: 0, z: 0, yaw: 0 };
/**
 * Pose a teammate for this frame.
 *  intent: pitch, crouch, sprint, raised, down, dead, reviving; healing, with
 *  a syringe; held, on their back at the bottom of a grave; flying, off the
 *  ground; ground, what the feet stand on when it is not flat;
 *  weapon: see survivorWeapon(), or null.
 */
export function moveSurvivor(model, m, intent, weapon, dt) {
  const { rig, pose, body, feet } = m,
    { q, p } = rig;
  chooseAct(m, intent, dt);
  const act = m.act?.name,
    still = !!act,
    low = LOW.has(act),
    flying = !still && !!intent.flying,
    long = !weapon?.pistol;
  body.ground = intent.ground;
  const lies = act === "Out" || (still && !low && act !== "Kneel");
  follow(m, model, { long, low, still: lies }, dt);
  const rising = act === "Rise" && m.act.time > riseTime(m) * 0.62;
  const toward = (key, on, rate) =>
    (m[key] = damp(m[key], on ? 1 : 0, rate, dt));
  toward("low", intent.crouch && !still, 9);
  toward("upright", !still || rising, still ? 9 : 5);
  toward("prone", low, low ? 7 : 4);
  if (act !== "Prone") toward("haul", false, 9);
  // One hand lets go of the weapon to break the fall, to pull, to push up.
  const elbows = act === "Prone" && (m.haul < 0.4 || intent.raised);
  toward("holdR", weapon, 14);
  toward("holdL", weapon && (!still || rising || elbows), still ? 9 : 5);
  toward("raised", intent.raised && !intent.sprint, 9);
  toward("treat", intent.healing && !still, 8);
  m.treated = intent.healing ? m.treated + dt : 0;
  toward("run", intent.sprint && Math.hypot(body.vx, body.vz) > 4, 7);
  m.kick *= Math.exp(-15 * dt);
  // The hands of the player who aims are faster than the network.
  m.pitch = m.shown ? damp(m.pitch, intent.pitch, 18, dt) : intent.pitch;
  compose(m, { still, flying }, dt);

  // --- feet and hips ---
  const carried = still || flying;
  let stepping = -1;
  if (carried) freeFeet(feet, dt);
  else {
    const walking = m.move > 0.12;
    readLegs(feet, rig, pose, 1, 1 + (m.reach - 1) * m.move);
    stepping = planFeet(
      feet,
      body,
      walking
        ? {
            spans,
            phase: m.phase,
            share: m.move,
            last: false,
            way: m.way,
            stance:
              ((spans[0][0][1] - spans[0][0][0]) * mixed.duration) / m.cadence,
          }
        : null,
      dt,
    );
  }
  place.x = model.position.x;
  place.z = model.position.z;
  place.yaw = model.rotation.y;
  const own = wrap(body.yaw - place.yaw);
  placeJoint(rig, pose, J.pelvis);
  if (m.prone > 0.001) settle(m);
  if (!carried) p[2] *= 1 + (m.reach - 1) * m.move;
  // One foot leaves the floor: the weight moves over the other.
  m.shift = damp(m.shift, stepping < 0 ? 0 : stepping ? 1 : -1, 9, dt);
  p[0] += m.shift * 0.035;
  const [x, , z] = p;
  p[0] = x * Math.cos(own) + z * Math.sin(own);
  p[2] = z * Math.cos(own) - x * Math.sin(own);
  twist(q, 0, 0, own, m.shift * 0.03);
  for (const j of TRUNK) if (j) placeJoint(rig, pose, j);
  if (!carried) {
    const need = Math.min(reachDown(feet, rig, body, place), 0.08);
    m.drop =
      need > m.drop
        ? Math.min(need, m.drop + 0.6 * dt)
        : damp(m.drop, need, 7, dt);
  } else m.drop = damp(m.drop, 0, 7, dt);
  for (const j of TRUNK) p[j * 3 + 1] -= m.drop;
  const fights = act === "Held",
    lying = fights || low || (act === "Rise" && !rising);
  if (carried)
    for (const side of ["L", "R"])
      for (const key of ["thigh", "calf", "foot", "toe"]) {
        if (key !== "thigh") placeJoint(rig, pose, J[key + side]);
        if (fights) kick(m, key, side);
        if (lying && key !== "toe") keepAbove(m, key, side);
      }
  else solveLegs(feet, rig, body, place);

  poseTrunk(m, { own, long });
  if (fights) for (const side of ["L", "R"]) fend(m, side);
  if (m.treat > 0.01) inject(m);
  if (m.haul > 0.01) claw(m, (1 - m.holdL) * m.haul);
  if (weapon) carry(m, weapon, long);
  writeBones(rig);
  m.shown = true;
}

/** From the hips to the head: the trunk brings the weapon to bear. */
function poseTrunk(m, { own, long }) {
  const { rig, pose, upright, prone, raised, low, run, move, kick } = m,
    { q } = rig;
  const act = m.act?.name,
    // On the elbows it only bends so far, and the breath is short.
    propped = act === "Prone" ? prone : 0,
    breath = propped * Math.sin(m.act?.time * 2.7 || 0),
    turns = Math.max(upright, propped);
  // Leaning into it, more so on bent knees or at full speed.
  const lean =
    lerp(lerp(0.06 + 0.07 * move, 0.13, raised), 0.36, low) +
    0.16 * run -
    kick * 0.03;
  const side = (long ? lerp(-0.56, -0.68, raised) : -0.1) * (1 - run);
  placeJoint(rig, pose, J.spine1);
  twist(q, J.spine1 * 4, 0, -own * 0.4 * turns, 0);
  steady(
    rig,
    J.spine1,
    lean * 0.6 - m.pitch * 0.2,
    lerp(own, side, 0.55),
    0,
    0.7 * upright,
  );
  placeJoint(rig, pose, J.chest);
  twist(
    q,
    J.chest * 4,
    breath * 0.03 - m.pitch * 0.32 * propped,
    -own * 0.6 * turns,
    0,
  );
  steady(rig, J.chest, lean - m.pitch * 0.45, side, 0, 0.82 * upright);
  const cheek = long ? raised : 0;
  placeJoint(rig, pose, J.neck);
  steady(
    rig,
    J.neck,
    lerp(lean * 0.5, 0.62, prone) -
      m.pitch * 0.7 +
      cheek * 0.2 +
      m.treat * 0.35,
    side * 0.4 * upright,
    cheek * 0.08,
    0.85 * turns,
  );
  placeJoint(rig, pose, J.head);
  steady(
    rig,
    J.head,
    cheek * 0.06 - m.pitch * 0.92 + m.treat * 0.62,
    m.treat * 0.2,
    cheek * 0.17,
    0.94 * turns,
  );
  placeJoint(rig, pose, J.jaw);
  for (const [s, forward] of [
    ["L", -0.24],
    ["R", 0.12],
  ]) {
    const j = J["clavicle" + s];
    placeJoint(rig, pose, j);
    // Bringing both hands together pulls the shoulders in.
    twist(q, j * 4, 0, forward * m["hold" + s] * upright, 0);
    placeJoint(rig, pose, J["arm" + s]);
    placeJoint(rig, pose, J["forearm" + s]);
    placeJoint(rig, pose, J["hand" + s]);
  }
}

// ---------------------------------------------------------------------------
// The weapon, then the arms

const HALF = new T.Quaternion().setFromAxisAngle(
  new T.Vector3(0, 1, 0),
  Math.PI,
);
const held = { p: new T.Vector3(), q: new T.Quaternion() };
const euler = new T.Euler(),
  turn = new T.Quaternion(),
  toBind = new T.Quaternion(),
  slung = new T.Quaternion(),
  eye = new T.Vector3(),
  pocket = new T.Vector3(),
  point = new T.Vector3();

/** How a joint has turned since the bind pose, which faces +Z. */
const turned = (rig, j, out) =>
  out
    .fromArray(rig.q, j * 4)
    .multiply(toBind.fromArray(rig.bind, j * 4).invert());

/** Put the weapon to the shoulder, before the eye, or across the chest. */
function carry(m, weapon, long) {
  const { rig, raised, run, kick } = m,
    { mount, butt, sight, sling } = weapon;
  const { p, q } = held;
  q.setFromEuler(
    euler.set(m.pitch + kick * 0.035 * weapon.kick, 0, 0),
  ).premultiply(HALF);
  turned(rig, J.head, turn);
  eye.set(-0.03, 0.085, 0.1).applyQuaternion(turn);
  eye.x += rig.p[J.head * 3];
  eye.y += rig.p[J.head * 3 + 1];
  eye.z += rig.p[J.head * 3 + 2];
  turned(rig, J.chest, turn);
  if (long) {
    pocket.set(0.05, -0.02, 0.075).applyQuaternion(turn);
    pocket.x += rig.p[J.armR * 3];
    pocket.y += rig.p[J.armR * 3 + 1];
    pocket.z += rig.p[J.armR * 3 + 2];
    p.fromArray(butt).applyQuaternion(q).negate().add(pocket);
    // The stock comes up until the sights are before the eye.
    const line = point.set(0, sight, 0).applyQuaternion(q).add(p);
    p.y += (eye.y - line.y) * lerp(0.25, 0.9, raised);
    p.x += (eye.x - line.x) * lerp(0.2, 0.75, raised);
  } else {
    // At arm's length, before the eye or lower over the belt.
    pocket
      .set(0, 0, 0.5)
      .applyQuaternion(turn.setFromEuler(euler.set(-m.pitch, 0, 0)));
    p.set(
      eye.x * raised,
      lerp(eye.y - 0.24, eye.y - sight, raised),
      eye.z - 0.1,
    ).add(pocket);
  }
  p.addScaledVector(
    point.set(0, 0, 1).applyQuaternion(q),
    kick * 0.022 * weapon.kick,
  );
  // Dragged along on the forearm, until there is something to shoot.
  const dragged = m.haul * (1 - raised);
  if (dragged > 0.001) {
    q.multiply(
      turn
        .setFromEuler(euler.set(0.05, 0.42, 0.62))
        .slerp(UPRIGHT, 1 - dragged),
    );
    p.y -= 0.05 * dragged;
    p.z += (0.03 + 0.1 * Math.cos(2 * Math.PI * m.pull)) * dragged;
  }
  if (run > 0.001) {
    slung.setFromEuler(euler.fromArray(sling)).premultiply(HALF);
    q.slerp(slung, run);
    point.set(-0.1, -0.17, 0.3).applyQuaternion(turned(rig, J.chest, turn));
    point.x += rig.p[J.neck * 3];
    point.y += rig.p[J.neck * 3 + 1];
    point.z += rig.p[J.neck * 3 + 2];
    p.lerp(point, run);
  }
  const { right, left } = weapon.grips;
  // No further than the arm that holds it.
  const far = seek(m, "R", right);
  if (far > 0) p.addScaledVector(toward.normalize(), -far);
  mount.position.copy(p);
  mount.quaternion.copy(q);
  // On the belly the elbows go out to the sides rather than down.
  const out = m.prone * 0.9;
  if (m.holdR > 0.002) {
    seek(m, "R", right);
    reachGrip(m, "R", -0.55 - out, -0.85, -0.25);
  }
  if (m.holdL > 0.002) {
    const missing = seek(m, "L", left);
    if (missing > 0) stretch(m, "L", missing);
    reachGrip(m, "L", 0.3 + out, -1, 0.05);
  }
}

const UPRIGHT = new T.Quaternion();
const root = new T.Vector3(),
  shoulder = new T.Vector3(),
  elbow = new T.Vector3(),
  wrist = new T.Vector3(),
  forward = new T.Vector3(),
  lateral = new T.Vector3(),
  toward = new T.Vector3(),
  bend = new T.Vector3(),
  axis = new T.Vector3(),
  reach = new T.Vector3(),
  hand = new T.Quaternion(),
  upper = new T.Quaternion(),
  fore = new T.Quaternion(),
  other = new T.Quaternion(),
  packed = new Float32Array(4);

/** Turn `q` so that `bone` (its axis at rest) points along `way`. */
function swingTo(q, bone, way) {
  return q.premultiply(
    turn.setFromUnitVectors(axis.copy(bone).applyQuaternion(q), way),
  );
}

const lengthOf = ({ offset }, j) =>
  Math.hypot(offset[j * 3], offset[j * 3 + 1], offset[j * 3 + 2]);
const reachOf = ({ rig }, side) =>
  (lengthOf(rig, J["forearm" + side]) + lengthOf(rig, J["hand" + side])) *
  REACH;

/** Where a grip wants the hand. Returns how far that is out of reach. */
function seek(m, side, grip) {
  const own = m.hands[side];
  forward.copy(grip.forward).applyQuaternion(held.q);
  lateral.copy(grip.lateral).applyQuaternion(held.q);
  frameOf(forward, lateral, hand).multiply(own.local);
  wrist
    .copy(grip.knuckle)
    .applyQuaternion(held.q)
    .add(held.p)
    .addScaledVector(forward, -own.length);
  shoulder.fromArray(m.rig.p, J["arm" + side] * 3);
  toward.subVectors(wrist, shoulder);
  return toward.length() - reachOf(m, side);
}

/** The free hand of somebody who crawls, flat on the ground, fingers ahead. */
function claw(m, share) {
  if (share < 0.01) return;
  shoulder.fromArray(m.rig.p, J.armL * 3);
  gropeAhead(m, J.armL, toward);
  forward.set(-0.25, -0.12, 1);
  lateral.set(-1, 0, -0.25);
  frameOf(forward, lateral, hand).multiply(m.hands.L.local);
  reachGrip(m, "L", 1, -0.12, -0.55, share);
}
/** Seconds into the gesture at which the needle goes in. */
const PRICK = 1.46;
/** The left forearm held up, the right fist that drives the needle into it. */
function inject(m) {
  const { rig, treat, treated } = m,
    sinks = smoothstep(treated, PRICK - 0.18, PRICK);
  for (const side of ["L", "R"]) {
    const left = side === "L";
    shoulder.fromArray(rig.p, J["arm" + side] * 3);
    root.fromArray(rig.p, J.chest * 3);
    if (left) {
      toward.set(-0.04, -0.02, 0.36).add(root).sub(shoulder);
      forward.set(-1, 0.18, 0.12);
      lateral.set(0.1, 0.3, 1);
    } else {
      toward.set(0.07, 0.2 - 0.08 * sinks, 0.36 - 0.03 * sinks);
      toward.add(root).sub(shoulder);
      forward.set(0.72, -0.62, 0.1);
      lateral.set(0.2, 0.1, 1);
    }
    frameOf(forward, lateral, hand).multiply(m.hands[side].local);
    reachGrip(m, side, left ? 0.8 : -0.9, -0.8, -0.1, treat);
  }
}
/** Both hands of somebody on their back, against what holds them there. */
function fend(m, side) {
  const sign = side === "L" ? 1 : -1;
  shoulder.fromArray(m.rig.p, J["arm" + side] * 3);
  const share = fendOff(m, side, toward);
  forward.set(-0.2 * sign, 1, 0.35);
  lateral.set(-1, 0, 0.3 * sign);
  frameOf(forward, lateral, hand).multiply(m.hands[side].local);
  reachGrip(m, side, sign, -0.5, 0.4, share);
}

/** The shoulder comes along, then the hand slips back along the weapon. */
function stretch(m, side, missing) {
  const { p, q } = m.rig,
    j = J["clavicle" + side];
  root.fromArray(p, j * 3);
  axis.subVectors(shoulder, root);
  const length = axis.length();
  axis.divideScalar(length);
  reach
    .copy(toward)
    .setLength(missing)
    .addScaledVector(axis, length)
    .normalize();
  const share = Math.min(1, SHRUG / Math.max(axis.angleTo(reach), 1e-4));
  swing(q, j * 4, axis.x, axis.y, axis.z, reach.x, reach.y, reach.z, share);
  shoulder
    .copy(axis)
    .applyQuaternion(
      turn.slerpQuaternions(
        UPRIGHT,
        other.setFromUnitVectors(axis, reach),
        share,
      ),
    )
    .multiplyScalar(length)
    .add(root);
  toward.subVectors(wrist, shoulder);
  const most = reachOf(m, side);
  if (toward.length() <= most) return;
  axis.set(0, 0, 1).applyQuaternion(held.q);
  const back = toward.dot(axis),
    hope = back * back - toward.lengthSq() + most * most;
  wrist.addScaledVector(
    axis,
    clamp(-back - Math.sqrt(Math.max(0, hope)), 0, SLIP),
  );
  toward.subVectors(wrist, shoulder);
}

/** Two bones bring a hand to where seek() put it, the elbow toward the pole. */
function reachGrip(m, side, px, py, pz, share = m["hold" + side]) {
  const { rig } = m,
    { q, bind, offset } = rig;
  const [a, b, c] = ["arm", "forearm", "hand"].map((key) => J[key + side]);
  const long = lengthOf(rig, b),
    short = lengthOf(rig, c);
  const d = clamp(
    toward.length(),
    Math.abs(long - short) + 0.01,
    (long + short) * REACH,
  );
  toward.normalize();
  const cosine = clamp(
    (long * long + d * d - short * short) / (2 * long * d),
    -1,
    1,
  );
  bend.set(px, py, pz);
  bend.addScaledVector(toward, -bend.dot(toward)).normalize();
  elbow
    .copy(toward)
    .multiplyScalar(cosine * long)
    .addScaledVector(bend, Math.sqrt(1 - cosine * cosine) * long);
  // Each bone starts as it hangs at rest from the chest that carries it.
  turned(rig, J.chest, other);
  upper.fromArray(bind, a * 4).premultiply(other);
  swingTo(upper, bone(offset, b), reach.copy(elbow).normalize());
  fore
    .copy(upper)
    .multiply(other.fromArray(bind, a * 4).invert())
    .multiply(other.fromArray(bind, b * 4));
  const along = toward.multiplyScalar(d).sub(elbow).normalize();
  swingTo(fore, bone(offset, c), along);
  // The forearm rolls with the hand, as a radius around its ulna.
  other
    .copy(fore)
    .multiply(turn.fromArray(bind, b * 4).invert())
    .multiply(turn.fromArray(bind, c * 4));
  const roll = turn.copy(hand).multiply(other.invert());
  const part = roll.x * along.x + roll.y * along.y + roll.z * along.z;
  fore.premultiply(
    other.setFromAxisAngle(along, wrap(2 * Math.atan2(part, roll.w)) * 0.85),
  );
  for (const [j, rotation] of [
    [a, upper],
    [b, fore],
    [c, hand],
  ])
    mix(q, j * 4, rotation.toArray(packed), share);
}
const direction = new T.Vector3();
const bone = (offset, j) => direction.fromArray(offset, j * 3).normalize();

/** The lamp on the helmet and where it points, in the space of the model. */
export function beamOf(m, position, direction) {
  const { rig, lamp } = m;
  spin(packed, 0, rig.q, J.head * 4, lamp.x, lamp.y, lamp.z, rig.p, J.head * 3);
  position.fromArray(packed);
  direction.set(0, 0, 1).applyQuaternion(turned(rig, J.head, turn));
}
