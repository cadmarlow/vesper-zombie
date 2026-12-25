import * as T from "three";
import { DROPS, LIFE } from "../content/drops.js";
import { besidePit } from "../game/footing.js";
import { Lamp } from "../light-pool.js";
import { moveSlide } from "../logic.js";

// Supplies the dead let go of. They fall like anything else; then what burns
// inside them wakes, and lifts them. They hang at the height of a hand, turn
// so that every side is seen, and go out when nobody came.

const { lerp, smoothstep } = T.MathUtils;
/** Height of the middle of an object: in the air, and lying on the ground. */
export const HANG = 0.82;
const LIE = 0.2;
/** From the belt of a body to the stones; how long it lies there. */
const GRAVITY = 9.81,
  BELT = 1.05,
  FALL = Math.sqrt((2 * (BELT - LIE)) / GRAVITY),
  WAKE = FALL + 0.32,
  RISE = 0.95;
/** Metres it lands from the body, so that the body does not hide it. */
const ASIDE = 0.62;
/** Radians a second, once it has gathered speed. */
const TURN = 0.95;
/** Seconds at the end: the light falters, then lets go of the object. */
const DYING = 7,
  DROP = 0.5;
/** Clear of the edge of a grave. */
const BRINK = 0.42;

/** Same draw for the host and his guests: the number of the object decides. */
const chance = (id, n) => {
  const v = Math.sin(id * 12.9898 + n * 78.233) * 43758.5453;
  return v - Math.floor(v);
};
/** Side of the body it falls on. Two objects of one body never meet. */
const bearing = (id) => id * 2.4 + chance(id, 1);

/**
 * Where an object let go at `position` comes to rest: out of any wall, and
 * never over an open grave, where nobody could reach it.
 */
export function restingPlace({ x, z }, id, { obstacles, ground = null }) {
  const a = bearing(id),
    at = moveSlide(
      new T.Vector3(x, 0, z),
      Math.sin(a) * ASIDE,
      Math.cos(a) * ASIDE,
      obstacles,
      0.3,
    );
  const pit = ground?.pitAt(at.x, at.z, BRINK),
    edge = pit && besidePit(pit, at, ground, obstacles);
  return edge ? at.set(edge.x, 0, edge.z) : at;
}

/**
 * An object to pick up at (x, z), its light included. The group stands where
 * it is reached for; only what it carries falls, rises and turns.
 */
export function createPickup(world, type, id = 0, { x = 0, z = 0 } = {}) {
  const { prop, color } = DROPS[type],
    floor = world.ground?.height(x, z) ?? 0,
    root = new T.Group(),
    body = world.site.decor.model(prop),
    lamp = world.pool.add(
      new Lamp(x, floor + LIE, z, {
        color,
        intensity: 0,
        distance: 6.5,
        reach: 1,
        // It is seen in the object; it falls on the ground under it.
        lift: -0.34,
      }),
    );
  root.name = "pickup-" + type;
  root.position.set(x, floor + HANG, z);
  root.add(body);
  root.userData.pickup = {
    type,
    id,
    world,
    body,
    lamp,
    floor,
    color: lamp.color,
    // What src/effects/beacons.js shows of its light.
    power: 0,
    far: 0,
  };
  // Taken, burnt out or left behind by the end of a run, it always goes by
  // leaving the scene. Its stuff belongs to the level, its light does not.
  root.addEventListener("removed", () => {
    world.pool.remove(lamp);
    body.userData.light?.dispose();
    root.clear();
  });
  return root;
}

/** It leaves with a start, passes its place a little and comes back to it. */
function risen(t) {
  if (t <= 0) return 0;
  if (t >= RISE) return 1;
  const x = t / RISE,
    s = x * x * (3 - 2 * x) - 1;
  return 1 + 2.25 * s ** 3 + 1.25 * s ** 2;
}

export function animatePickup(root, time) {
  const p = root.userData.pickup;
  if (!p) return;
  p.born ??= time;
  const age = time - p.born,
    { body, id } = p,
    { glow, lamp, sound } = DROPS[p.type],
    awake = Math.max(0, age - WAKE),
    rest = LIFE - age,
    up = risen(awake);
  // It leaves the belt tumbling, strikes an edge, rocks and settles.
  let height,
    lean,
    left = 0;
  if (age < FALL) {
    const t = age / FALL;
    height = lerp(BELT, LIE, t * t);
    lean = lerp(1.3, 0.5, t);
    left = 1 - t;
  } else {
    const t = age - FALL;
    height = LIE + 0.05 * Math.abs(Math.sin(t * 11)) * Math.exp(-7 * t);
    lean = 0.5 * Math.exp(-5 * t) * Math.cos(15 * t);
  }
  height += (HANG - LIE) * up;
  // In the air nothing is ever still.
  const loose = up * smoothstep(awake, 0.4, 1.8);
  height += 0.028 * loose * Math.sin(time * 1.75 + id);
  if (rest < DROP) {
    const t = 1 - Math.max(0, rest) / DROP;
    height = lerp(height, LIE, t * t);
  }
  if (!p.landed && age >= FALL) {
    p.landed = true;
    const [name, gain, rate] = sound,
      position = root.position.clone().setY(p.floor + 0.1);
    p.world.noises.push({ name, position, gain, rate, echo: 0.4 });
  }
  // Whoever hears it knows that something waits there, and where.
  if (!p.woken && age >= WAKE) {
    p.woken = true;
    p.calls = time + 2.4;
    const position = root.position.clone();
    p.world.noises.push({ name: "rise", position, gain: 0.75, echo: 0.6 });
  }
  if (p.woken && time >= p.calls && rest > 2) {
    p.calls = time + 3.1;
    const position = root.position.clone();
    p.world.noises.push({ name: "hover", position, gain: 0.34, echo: 0.5 });
  }
  const a = bearing(id),
    roll = chance(id, 2) * Math.PI * 2,
    // The angle of something that gathers speed over the first second.
    turned = TURN * (awake - 0.8 * (1 - Math.exp(-awake / 0.8)));
  body.position.set(
    -Math.sin(a) * ASIDE * left,
    height - HANG,
    -Math.cos(a) * ASIDE * left,
  );
  body.rotation.set(
    lean * Math.cos(roll) + 0.055 * loose * Math.sin(time * 0.9 + id),
    chance(id, 3) * Math.PI * 2 + left * 1.7 + turned,
    lean * Math.sin(roll) + 0.045 * loose * Math.sin(time * 1.3 + id * 2),
  );
  // It breathes. Waking, it flares; at the end what it burns is spent.
  let level = 0.92 + 0.08 * Math.sin(time * 2.1 + id);
  level *=
    age < WAKE ? 0.4 * Math.min(1, age * 4) : 1 + 1.1 * Math.exp(-awake * 3.2);
  if (rest < DYING) {
    const gap = Math.sin(time * 9.1 + id) + Math.sin(time * 22.7 + id * 3),
      spent = Math.max(0, rest) / DYING;
    level *= gap > 0.75 + spent ? 0.1 : 0.4 + 0.6 * spent;
    level *= smoothstep(rest, 0, DROP);
  }
  // From afar only its light is seen, and must be; close, the thing itself.
  const eye = p.world.viewer?.position,
    far = eye ? smoothstep(eye.distanceTo(root.position), 1.6, 11) : 0;
  p.world.site.decor.glow(body, p.color, level * lerp(...glow, far));
  p.lamp.position.y = p.floor + height;
  p.lamp.intensity = level * lamp * lerp(1, 2.4, far);
  p.lamp.halo = lerp(0.002, 0.02, far);
  p.power = level * smoothstep(up, 0.05, 0.9);
  p.far = far;
}
