import * as T from "three";
import { gear, looseParts } from "../armory/gear.js";
import { soundOf } from "../content/impacts.js";
import { inside } from "../logic.js";

// The fragmentation grenade out of the hand: the same iron the player held,
// without its lever and its ring. It tumbles through the air, bounces on the
// level as it is drawn, rolls, and comes to rest on its side. The host decides
// where it goes; a peer follows, and flies its own throws until the host
// answers.

const GRAVITY = 9,
  // Height of its middle over the floor: on its side, on its base, on its fuse.
  GIRTH = 0.0286,
  BASE = 0.0098,
  FUSE = 0.038;
// Slower than this, in m/s, it no longer bounces.
const SETTLE = 0.75;
// Fastest tumble the eye follows, in radians per second.
const WHIRL = 38;
const DOWN = new T.Vector3(0, -1, 0);
// What a surface gives back: share of the blow, share of the way along it.
const HARD = [0.35, 0.72],
  ANSWERS = {
    ceramic: [0.4, 0.78],
    metal: [0.42, 0.75],
    wood: [0.3, 0.7],
    bark: [0.3, 0.7],
    cloth: [0.14, 0.5],
    earth: [0.13, 0.5],
    flesh: [0.1, 0.4],
    water: [0.2, 0.55],
  };

let standIn = null;
/** The grenade seen by everyone; a dull ball while the model is missing. */
export function createGrenade() {
  const model = gear("grenade", "world");
  if (!model) {
    standIn ||= new T.MeshStandardMaterial({ color: 0x2c2d20, roughness: 0.7 });
    standIn.userData.sharedSurface = true;
    return new T.Mesh(new T.SphereGeometry(GIRTH, 12, 8), standIn);
  }
  for (const part of looseParts(model)) part.removeFromParent();
  model.traverse((o) => (o.castShadow = o.isMesh === true));
  return model;
}

const ray = new T.Ray(),
  box = new T.Box3(),
  point = new T.Vector3();
/** A wall or a machine of the rules on a line, nearer than `reach`. */
function wall({ obstacles, site }, origin, direction, reach) {
  ray.set(origin, direction);
  let hit = null;
  for (const o of obstacles) {
    // Furniture is met where it is drawn, not at the box around it.
    if (o.active === false || (site && !o.machine && o.h < 2.2)) continue;
    box.min.set(o.x - o.w / 2, 0, o.z - o.d / 2);
    box.max.set(o.x + o.w / 2, o.h, o.z + o.d / 2);
    if (box.containsPoint(origin) || !ray.intersectBox(box, point)) continue;
    const t = origin.distanceTo(point);
    if (t >= (hit?.t ?? reach)) continue;
    const x = (point.x - o.x) / o.w,
      z = (point.z - o.z) / o.d,
      normal = new T.Vector3();
    if (point.y > o.h - 1e-4) normal.y = 1;
    else if (Math.abs(x) > Math.abs(z)) normal.x = Math.sign(x);
    else normal.z = Math.sign(z);
    hit = { t, normal, matter: o.machine ? "metal" : "plaster" };
  }
  return hit;
}
/** First thing in the way, { t, normal, matter }, or null. */
function meet(world, origin, direction, reach) {
  const drawn = world.site?.strikes.cast(origin, direction, reach),
    built = wall(world, origin, direction, drawn?.t ?? reach);
  // Linoleum is laid on concrete: iron does not land on it as on a mattress.
  if (drawn?.matter === "cloth" && drawn.point.y < 0.02)
    drawn.matter = "plaster";
  if (drawn || built) return built || drawn;
  // Nothing falls out of the world.
  const t = direction.y < 0 ? origin.y / -direction.y : Infinity;
  return t < reach
    ? { t: Math.max(0, t), normal: new T.Vector3(0, 1, 0), matter: "stone" }
    : null;
}

const way = new T.Vector3(),
  axis = new T.Vector3(),
  roll = new T.Vector3(),
  turn = new T.Quaternion(),
  still = new T.Vector3(1, 1, 1);

/**
 * The hands are seen through a longer lens than the world: how much closer a
 * thing must be in the world to look as large as it does among them.
 */
const closer = ({ camera, viewCamera }) =>
  Math.tan((viewCamera.fov * Math.PI) / 360) /
  Math.tan((camera.fov * Math.PI) / 360);
/** Where in the world a thing of the hands is seen. */
export function worldPlace({ matrix }, view, position, quaternion) {
  matrix.decompose(position, quaternion, way);
  position.z *= closer(view);
  position.applyMatrix4(view.camera.matrixWorld);
  quaternion.premultiply(view.camera.quaternion);
}
/**
 * The lamp would burn it white at arm's length. For its first two metres the
 * iron stays among the hands, in their light, at the same place on screen.
 */
function stayNear(p, view, knock) {
  const { near, mesh } = p;
  if (!near) return;
  const { camera } = view;
  camera.updateMatrixWorld();
  axis.copy(mesh.position);
  camera.worldToLocal(axis);
  const gone = knock || axis.z < -2.2 || axis.z > -0.1;
  mesh.visible = !!gone;
  near.visible = near.visible && !gone;
  if (gone) p.near = null;
  axis.z /= closer(view);
  turn.copy(camera.quaternion).invert().multiply(mesh.quaternion);
  near.matrix.compose(axis, turn, still);
  near.matrixWorldNeedsUpdate = true;
}

/** How it would turn if it rolled along a surface at this speed. */
const rolling = (normal, velocity) =>
  roll.crossVectors(normal, velocity).divideScalar(GIRTH);

/** Turns the iron: tumbling in the air, rolling on its side on a floor. */
function spin(p, dt) {
  const { quaternion } = p.mesh,
    { velocity } = p;
  const speed = Math.hypot(velocity.x, velocity.z);
  if (!p.spin) {
    // End over end, a little askew: how it rolled off the fingers.
    const k = 13 / Math.max(speed, 0.01);
    p.spin = new T.Vector3(velocity.z * k, 2.6, -velocity.x * k);
  }
  if (p.grounded) {
    rolling(T.Object3D.DEFAULT_UP, velocity);
    // Its weight lays it down, and a barrel rolls across its own axis.
    axis.set(0, 1, 0).applyQuaternion(quaternion);
    roll.x += axis.y * axis.z * 9;
    roll.z -= axis.y * axis.x * 9;
    if (speed > 0.1) {
      const along = (axis.x * velocity.x + axis.z * velocity.z) / speed,
        across = axis.x * velocity.z - axis.z * velocity.x;
      roll.y = along * (across < 0 ? -7 : 7);
    }
    p.spin.lerp(roll.clampLength(0, WHIRL), 1 - Math.exp(-16 * dt));
  }
  const angle = p.spin.length() * dt;
  if (angle > 1e-5)
    quaternion.premultiply(
      turn.setFromAxisAngle(roll.copy(p.spin).normalize(), angle),
    );
}
/** A blow turns it: partly rolling along what it hit, partly at random. */
function kick(p, normal, force) {
  p.spin?.lerp(rolling(normal, p.velocity), 0.45);
  const luck = Math.sin(p.mesh.position.x * 91.7 + p.mesh.position.z * 47.3);
  p.spin?.addScaledVector(normal, luck * Math.min(14, force * 5));
  p.spin?.clampLength(0, WHIRL);
}

/** One step of the flight. Returns the hardest knock, { force, matter }. */
export function flyGrenade(p, dt, world, view = null) {
  const { position, quaternion } = p.mesh,
    v = p.velocity;
  let knock = null;
  v.y -= GRAVITY * dt;
  // Straight on, around up to three corners.
  for (let left = dt, corner = 0; corner < 3 && left > 1e-5; corner++) {
    const speed = v.length();
    if (speed < 0.01) break;
    way.copy(v).divideScalar(speed);
    const hit = meet(world, position, way, speed * left + GIRTH * 12),
      into = hit ? -way.dot(hit.normal) : 0,
      free = hit ? Math.max(0, hit.t - GIRTH / Math.max(into, 1 / 12)) : 1e9;
    position.addScaledVector(way, Math.min(free, speed * left));
    if (free >= speed * left) break;
    left -= free / speed;
    const force = into * speed;
    if (force < SETTLE) {
      v.addScaledVector(hit.normal, force);
      continue;
    }
    const [back, along] = ANSWERS[hit.matter] || HARD;
    v.addScaledVector(hit.normal, force).multiplyScalar(along);
    v.addScaledVector(hit.normal, force * back);
    kick(p, hit.normal, force);
    if (force > (knock?.force ?? 0)) knock = { force, matter: hit.matter };
  }
  // It lies on its side, or stands for a moment on its base or on its fuse.
  const { y } = axis.set(0, 1, 0).applyQuaternion(quaternion),
    height = GIRTH + Math.max(y * BASE, -y * FUSE),
    under =
      Math.abs(v.y) < SETTLE && meet(world, position, DOWN, height + 0.01);
  if (under && under.t < height) position.y += height - under.t;
  p.grounded = !!under;
  if (under) {
    if (v.y < 0) v.y = 0;
    const speed = v.length(),
      soft = under.matter === "earth" || under.matter === "cloth";
    v.multiplyScalar(
      Math.max(0, 1 - ((soft ? 5 : 0.9) * dt) / Math.max(speed, 1e-3)) *
        Math.exp(-(soft ? 6 : 1.6) * dt),
    );
  }
  spin(p, dt);
  stayNear(p, view, knock);
  return knock;
}

/** On a peer: follow the host, turned by the way it covers. Same return. */
export function followGrenade(p, dt, world, view) {
  const { position } = p.mesh;
  if (!(dt > 0)) return null;
  way.copy(position);
  // One's own throw left before the host heard of it: that lead melts away.
  if (p.lead) position.sub(p.lead);
  position.lerp(p.target, Math.min(1, dt * 14));
  if (p.lead) position.add(p.lead.multiplyScalar(Math.exp(-2.5 * dt)));
  way.subVectors(position, way).divideScalar(dt);
  p.velocity.lerp(way, 1 - Math.exp(-20 * dt));
  const { y } = p.velocity;
  let knock = null;
  if (y < -SETTLE) p.fall = Math.max(p.fall || 0, -y);
  else if (p.fall && y > -0.2) {
    const under = meet(world, position, DOWN, 0.5);
    if (under) {
      knock = { force: p.fall, matter: under.matter };
      kick(p, under.normal, p.fall);
    }
    p.fall = 0;
  }
  p.grounded = Math.abs(y) < 0.35 && !!meet(world, position, DOWN, 0.09);
  spin(p, dt);
  stayNear(p, view, knock);
  return knock;
}

/**
 * Where it goes off. Under a bed the rules would find it inside a solid block:
 * the blast then starts from the top of it.
 */
export function burstPoint(p, { obstacles }) {
  const at = p.mesh.position.clone();
  at.y += 0.35;
  for (const o of obstacles)
    if (o.h < 2.2 && at.y < o.h && inside(at.x, at.z, o, 0.02))
      at.y = o.h + 0.05;
  return at;
}

/** Iron against what it met, heard from where it is. */
export function clank(sound, position, knock) {
  const gain = knock ? Math.min(1, knock.force / 6) ** 0.8 : 0;
  if (gain < 0.08) return;
  const { place } = sound;
  place?.play("hit-metal", {
    position,
    gain: 0.5 * gain,
    rate: 0.78,
    echo: 0.4,
  });
  place?.play("hit-" + soundOf(knock.matter), {
    position,
    gain: 0.55 * gain,
    rate: 0.88,
    echo: 0.3,
  });
}

/** What the hand does before the grenade is heard to land. */
export function throwSound(sound, { lever, release }) {
  const { armory, place } = sound;
  place?.play("gear", { gain: 0.3, echo: 0 });
  if (armory?.ready) {
    // The lever springs off its hinge and rings; the striker falls.
    armory.play(armory.pick("dryfire"), {
      gain: 0.6,
      rate: 1.25,
      pan: -0.3,
      delay: lever,
    });
    armory.play(armory.pick("brass"), {
      gain: 0.22,
      rate: 1.35,
      pan: -0.4,
      delay: lever + 0.01,
      highpass: 900,
    });
  }
  sound.noise(0.05, 0.12, 5200, lever + 0.03, -0.3);
  sound.noise(0.16, 0.09, 2600, release - 0.05, -0.15);
}

/** The delay burns: a trace behind the throw, a thread above a still fuse. */
export function fuseSmoke(p, dt, smoke) {
  p.wisp = (p.wisp ?? 0.1) - dt;
  const still = 1 / (1 + p.velocity.length());
  // Thrown away from the eye, it would wear its own smoke like a pale stain:
  // nothing shows before the first knocks have slowed it down.
  if (!smoke || p.wisp > 0 || still < 0.15) return;
  p.wisp = 0.05;
  way.set(0, 0.045, 0).applyQuaternion(p.mesh.quaternion);
  smoke.add(way.add(p.mesh.position), {
    vx: p.velocity.x * 0.06,
    vy: 0.1 + 0.15 * still,
    vz: p.velocity.z * 0.06,
    from: 0.008,
    to: 0.05 + 0.07 * still,
    life: 0.35 + 0.65 * still,
    alpha: 0.02 + 0.3 * still,
    tint: [0.42, 0.42, 0.4],
    drag: 1.5,
    rise: 0.3,
  });
}
