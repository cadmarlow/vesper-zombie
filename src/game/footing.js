import { FLAT, footholdAt } from "../ground.js";
import { near } from "../ground-squares.js";
import { canStand, clamp, inside } from "../logic.js";

// The body of a player among things that have a height. It walks over what a
// knee can lift onto, lands on what it jumped high enough for, puts a hand on
// what is taller and swings its legs over it. Only walls stop it for good.

/** Eyes above the feet of somebody upright. */
export const EYES = 1.7;
/** Whether whoever has their eyes at this height is down an open grave. */
export const sunken = (y) => y < EYES - 0.6;
/** Taken in a stride, and with the feet tucked in mid-air. */
export const STRIDE = 0.46,
  TUCK = 0.26;
/** Nobody gets over what is higher than this, whatever they stand on. */
export const WALL = 1.45;
const RADIUS = 0.38;
/** Tops narrower than this give no balance: a gravestone, the back of a pew. */
const NARROW = 0.42;

export const VAULT_MOVE = {
  /** How far ahead a hand can reach the obstacle from. */
  reach: 0.95,
  /** Higher than the feet: under it one just steps, above it is a wall. */
  low: STRIDE,
  high: 1.36,
  /** Deepest thing cleared in one go; on anything deeper one climbs. */
  depth: 1.95,
};

/** Whether an obstacle stops feet at this height. */
export const stops = (o, feet, step) =>
  o.active !== false && !o.pit && (o.h > WALL || o.h > feet + step);

/** How far a point is inside a widened obstacle, by its nearest side. */
const depthIn = (x, z, o, r) =>
  Math.min(o.w / 2 + r - Math.abs(x - o.x), o.d / 2 + r - Math.abs(z - o.z));

/** One step: refused by an obstacle, unless it leads out of it. */
function free(x, z, from, obstacles, feet, step) {
  for (const o of near(obstacles, x, z, RADIUS)) {
    if (!inside(x, z, o, RADIUS) || !stops(o, feet, step)) continue;
    // Whoever came down beside something is already caught in its margin.
    if (
      inside(from.x, from.z, o, RADIUS) &&
      depthIn(x, z, o, RADIUS) <= depthIn(from.x, from.z, o, RADIUS) + 1e-6
    )
      continue;
    return false;
  }
  return true;
}

/** What only catches a shoulder is walked around: metres to step aside. */
const SHOULDER = 0.5;
/**
 * The step aside that takes a body stopped at (x, z) around the end of what
 * stands there, 0 when it is too long. `across`: the body was going along x.
 * `drift`: the way it already slides, that it keeps.
 */
function aside(x, z, from, across, drift, pace, obstacles, feet, step) {
  let up = 0,
    down = 0;
  for (const o of near(obstacles, x, z, RADIUS)) {
    if (!inside(x, z, o, RADIUS) || !stops(o, feet, step)) continue;
    const off = across ? z - o.z : x - o.x,
      half = (across ? o.d : o.w) / 2 + RADIUS + 1e-3;
    up = Math.max(up, half - off);
    down = Math.max(down, half + off);
  }
  const way = drift ? Math.sign(drift) : up <= down ? 1 : -1,
    left = way > 0 ? up : down;
  if (!left || left > SHOULDER) return 0;
  // The less there is to clear, the less it slows down.
  const s = way * Math.min(left, pace * (0.9 - left));
  const clear = across
    ? free(from.x, from.z + s, from, obstacles, feet, step)
    : free(from.x + s, from.z, from, obstacles, feet, step);
  return clear ? s : 0;
}

/**
 * Moves along the ground, slides against whatever stops these feet, and goes
 * around the corners that would only catch a shoulder.
 */
export function moveFeet(position, dx, dz, obstacles, feet, step) {
  const steps = Math.max(1, Math.ceil(Math.hypot(dx, dz) / 0.2)),
    sx = dx / steps,
    sz = dz / steps;
  for (let i = 0; i < steps; i++) {
    const { x, z } = position;
    const alongX = free(x + sx, z, position, obstacles, feet, step);
    if (alongX) position.x += sx;
    const alongZ = free(position.x, z + sz, position, obstacles, feet, step);
    if (alongZ) position.z += sz;
    if (!alongX && Math.abs(sx) > Math.abs(sz) * 2)
      position.z += aside(
        x + sx,
        position.z,
        position,
        true,
        alongZ ? sz : 0,
        Math.abs(sx),
        obstacles,
        feet,
        step,
      );
    else if (!alongZ && Math.abs(sz) > Math.abs(sx) * 2)
      position.x += aside(
        position.x,
        z + sz,
        position,
        false,
        alongX ? sx : 0,
        Math.abs(sz),
        obstacles,
        feet,
        step,
      );
  }
  return position;
}

/** Eases a body out of the side of what it slid down along. */
export function easeOut(position, obstacles, feet, step, most) {
  for (const o of near(obstacles, position.x, position.z, RADIUS)) {
    if (!inside(position.x, position.z, o, RADIUS) || !stops(o, feet, step))
      continue;
    const dx = position.x - o.x,
      dz = position.z - o.z,
      alongX = o.w / 2 - Math.abs(dx) < o.d / 2 - Math.abs(dz);
    const push = Math.min(most, depthIn(position.x, position.z, o, RADIUS));
    const x = position.x + (alongX ? Math.sign(dx || 1) * push : 0),
      z = position.z + (alongX ? 0 : Math.sign(dz || 1) * push);
    if (free(x, z, position, obstacles, feet, step)) {
      position.x = x;
      position.z = z;
    }
  }
}

/** A narrow top tips a body over the way it was going, else to its near side. */
export function tipOff(position, top, vx, vz, most) {
  if (!top || Math.min(top.w, top.d) >= NARROW) return;
  const alongX = top.w < top.d,
    offset = alongX ? position.x - top.x : position.z - top.z,
    going = alongX ? vx : vz;
  const way = Math.abs(going) > 0.4 ? Math.sign(going) : Math.sign(offset || 1);
  if (alongX) position.x += way * most;
  else position.z += way * most;
}

/**
 * The way over what stands ahead, along a direction of unit length: where the
 * body lands and how high it has to go. Null when there is nothing to climb,
 * or when a wall, a drop or something too deep to stand on is in the way.
 */
export function vaultAhead(position, dir, feet, obstacles, ground = FLAT) {
  const { reach, low, high, depth } = VAULT_MOVE;
  let from = -1,
    far = 0,
    over = 0,
    on = null;
  for (let s = 0; s <= reach + depth + 0.8; s += 0.05) {
    const x = position.x + dir.x * s,
      z = position.z + dir.z * s;
    let top = 0,
      clear = true;
    for (const o of near(obstacles, x, z, RADIUS)) {
      if (o.active === false || o.pit) continue;
      if (o.h > WALL || o.h > feet + high) {
        if (inside(x, z, o, RADIUS - 0.04)) return finish();
        continue;
      }
      if (o.h <= feet + low) continue;
      if (inside(x, z, o, RADIUS)) clear = false;
      if (inside(x, z, o, 0.1)) top = Math.max(top, o.h);
    }
    if (from < 0) {
      if (s > reach) return null;
      if (top) from = s;
    }
    if (from < 0) continue;
    over = Math.max(over, top);
    if (top) far = s;
    // A flat top wide enough to stand on, in case there is no way down.
    if (!on && s - from > 0.4 && top) on = { x, z, y: top };
    if (clear && s > from) {
      if (s - from > depth) return finish();
      if (ground.pitAt(x, z, 0.35)) continue;
      const y = footholdAt(ground, obstacles, x, z, feet + low).height;
      return { x, z, y, over, length: s, onto: false, hand: hand() };
    }
  }
  return finish();

  function finish() {
    if (!on) return null;
    const { height } = footholdAt(ground, obstacles, on.x, on.z, WALL);
    return {
      x: on.x,
      z: on.z,
      y: height,
      over: height,
      length: Math.hypot(on.x - position.x, on.z - position.z),
      onto: true,
      hand: hand(),
    };
  }
  /** Where a hand leans, in metres: on a slab, some way in from its edge. */
  function hand() {
    const across = far - from - 0.2;
    return {
      at: from + 0.1 + clamp(0.45 * across, 0.04, 0.36),
      thin: across < 0.24,
    };
  }
}

/** Seconds a vault takes: the higher and the longer, the slower. */
export const vaultTime = ({ over, length, onto }, feet, running) =>
  (0.36 + 0.2 * (over - feet) + 0.1 * length) *
  (onto ? 1.1 : 1) *
  (running ? 0.84 : 1);

/**
 * Where the body is at `t` (0 to 1) of a vault that left `from`: its feet, and
 * how far it folds over the obstacle. The hand goes down first, the hips
 * follow, the legs swing last.
 */
export function vaultPose({ from, to }, t) {
  const travel = t * 0.7 + 0.3 * t * t * (3 - 2 * t);
  const rise = clamp(t / 0.42, 0, 1),
    up = rise * rise * (3 - 2 * rise);
  const fall = clamp((t - 0.56) / 0.44, 0, 1),
    down = to.onto ? 0 : fall * fall * (1.6 - 0.6 * fall);
  const crest = to.over + (to.onto ? 0 : 0.05);
  const feet =
    down > 0
      ? crest + (to.y - crest) * down
      : from.feet + (crest - from.feet) * up;
  return {
    x: from.x + (to.x - from.x) * travel,
    z: from.z + (to.z - from.z) * travel,
    feet,
    fold: Math.sin(Math.PI * clamp(t * 1.04, 0, 1)) ** 0.8,
  };
}

/** Seconds a jump spends in the air on flat ground. */
export const airtime = (rise, gravity) => (2 * rise) / gravity;

/**
 * The open grave a jump would have to clear, along a direction: how far its
 * other side is, landing room included. Null when none is within a stride.
 */
export function gapAhead(position, dir, ground, within = 1.35) {
  let entered = false;
  for (let s = 0; s < within + 3.4; s += 0.05) {
    const pit = ground.pitAt(
      position.x + dir.x * s,
      position.z + dir.z * s,
      0.05,
    );
    if (pit) entered = true;
    else if (entered) return s + 0.42;
    else if (s > within) return null;
  }
  return null;
}

/**
 * How far from the edge somebody comes to, in metres, and what each distance
 * is worth: their legs reach the edge, without hanging over it.
 */
const LANDINGS = [
  [1.35, 0],
  [1.8, 0.3],
  [0.7, 1],
];
/** Metres kept from the boots of a teammate. */
const ROOM = 1.1;

/**
 * Firm ground around an open grave, on the side of `from` when there is some
 * and out of the way of whoever is there: `taken`. `yaw` looks away from the
 * hole. Null when the grave is walled in.
 */
export function besidePit(pit, from, ground, obstacles, taken = []) {
  const { c, s } = pit;
  let best = null;
  for (let turn = 0; turn < 8; turn++)
    for (const [out, worse] of LANDINGS) {
      const a = Math.round(Math.sin((turn * Math.PI) / 4)) * (pit.w / 2 + out),
        b = Math.round(Math.cos((turn * Math.PI) / 4)) * (pit.d / 2 + out),
        x = pit.x + a * c + b * s,
        z = pit.z - a * s + b * c;
      if (ground.pitAt(x, z, 0.35) || !canStand(x, z, obstacles, RADIUS))
        continue;
      let far = Math.hypot(x - from.x, z - from.z) + worse;
      for (const other of taken)
        if (Math.hypot(x - other.x, z - other.z) < ROOM) far += 5;
      if (!best || far < best.far) best = { x, z, far };
    }
  if (!best) return null;
  const { x, z } = best;
  return { x, z, yaw: Math.atan2(pit.x - x, pit.z - z) };
}
