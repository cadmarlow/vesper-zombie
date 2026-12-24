import * as T from "three";
import { DROPS, LIFE } from "../content/drops.js";
import { Lamp } from "../light-pool.js";
import { moveSlide } from "../logic.js";

// Supplies the dead let go of. They are found by the light they bring: they
// lie on the ground like anything else, and nothing floats or turns.

const { lerp, smoothstep } = T.MathUtils;
/** Height where an object is reached for: the hand, not the ground. */
const HAND = 0.65;
/** From the belt of a body to the stones, then one short hop. */
const GRAVITY = 9.81,
  BELT = 1.05,
  HOP = 0.1,
  FALL = Math.sqrt((2 * BELT) / GRAVITY),
  AIR = 2 * Math.sqrt((2 * HOP) / GRAVITY);
/** Metres it lands from the body, so that the body does not hide it. */
const ASIDE = 0.62;
/** Seconds at the end, when the light falters. */
const DYING = 6;

/** Same draw for the host and his guests: the number of the object decides. */
const chance = (id, n) => {
  const v = Math.sin(id * 12.9898 + n * 78.233) * 43758.5453;
  return v - Math.floor(v);
};
/** Side of the body it falls on. Two objects of one body never meet. */
const bearing = (id) => id * 2.4 + chance(id, 1);

/** Where an object let go at `position` comes to rest, out of any wall. */
export function restingPlace({ x, z }, id, obstacles) {
  const at = new T.Vector3(x, 0, z),
    a = bearing(id);
  return moveSlide(
    at,
    Math.sin(a) * ASIDE,
    Math.cos(a) * ASIDE,
    obstacles,
    0.3,
  );
}

/**
 * An object to pick up at (x, z), its light included. The group stands where
 * it is reached for; only what it carries falls and lies down.
 */
export function createPickup(world, type, id = 0, { x = 0, z = 0 } = {}) {
  const { prop, color } = DROPS[type],
    root = new T.Group(),
    body = world.site.decor.model(prop),
    lamp = world.pool.add(
      new Lamp(x, 0.12, z, {
        color,
        intensity: 0,
        distance: 6,
        reach: 1,
        lift: 0.4,
      }),
    );
  root.name = "pickup-" + type;
  root.position.set(x, HAND, z);
  root.add(body);
  root.userData.pickup = { type, id, world, body, lamp, color: lamp.color };
  // Taken, burnt out or left behind by the end of a run, it always goes by
  // leaving the scene. Its stuff belongs to the level, its light does not.
  root.addEventListener("removed", () => {
    world.pool.remove(lamp);
    body.userData.light?.dispose();
    root.clear();
  });
  return root;
}

export function animatePickup(root, time) {
  const p = root.userData.pickup;
  if (!p) return;
  p.born ??= time;
  const age = time - p.born,
    { body, id } = p,
    { glow, lamp, sound } = DROPS[p.type];
  // It leaves the belt tumbling, strikes an edge, hops once and lies down.
  let height = 0,
    lean,
    left = 0;
  if (age < FALL) {
    const t = age / FALL;
    height = BELT * (1 - t * t);
    lean = lerp(1.2, 0.36, t);
    left = lerp(1, 0.26, t);
  } else if (age < FALL + AIR) {
    const t = (age - FALL) / AIR;
    height = 4 * HOP * t * (1 - t);
    lean = lerp(0.36, -0.13, t);
    left = lerp(0.26, 0, t);
  } else {
    const t = age - FALL - AIR;
    lean = -0.13 * Math.exp(-9 * t) * Math.cos(24 * t);
  }
  if (!p.landed && age >= FALL) {
    p.landed = true;
    const [name, gain, rate] = sound;
    const position = root.position.clone().setY(0.1);
    p.world.noises.push({ name, position, gain, rate, echo: 0.4 });
  }
  const a = bearing(id),
    roll = chance(id, 2) * Math.PI * 2;
  body.position.set(
    -Math.sin(a) * ASIDE * left,
    // Leaning, it stands on its edge.
    height + 0.14 * Math.abs(Math.sin(lean)) - HAND,
    -Math.cos(a) * ASIDE * left,
  );
  body.rotation.set(
    lean * Math.cos(roll),
    chance(id, 3) * Math.PI * 2 + left * 1.7,
    lean * Math.sin(roll),
  );
  // No flame, no filament: it breathes. Then the mixture is spent.
  let level = 0.92 + 0.08 * Math.sin(time * 1.9 + id);
  const rest = LIFE - age;
  if (rest < DYING) {
    const gap = Math.sin(time * 9.1 + id) + Math.sin(time * 22.7 + id * 3);
    level *= gap > 0.75 ? 0.12 : 0.35 + (0.65 * Math.max(0, rest)) / DYING;
  }
  // From afar only its light is seen, and must be; close, the thing itself.
  const eye = p.world.viewer?.position,
    far = eye ? smoothstep(eye.distanceTo(root.position), 1.6, 9) : 0;
  p.world.site.decor.glow(body, p.color, level * lerp(...glow, far));
  p.lamp.intensity = level * lamp * lerp(1, 2.6, far) * Math.min(1, age * 3);
  p.lamp.halo = lerp(0.0004, 0.03, far);
}
