import { canStand, clearPath } from "../logic.js";

// The way of one body toward its prey: which flow field it follows, how wide
// it makes itself, how it gets down from what it climbed. Whatever the place,
// a body that cannot be seen must never stand still: a wave would not end.

/** Above this radius a body follows the field drawn for the giants. */
const LARGE = 0.4;
/** What a giant makes of itself when it turns a shoulder: the width of a man. */
const LEAN = 0.36;
/** Out of sight and motionless for this long, a body gives its place up. */
const PATIENCE = 9;

export const isLarge = (radius) => radius > LARGE;

/**
 * Where to go next. A giant whose own lanes do not lead to the prey takes the
 * way of a man, until it stands on one of its lanes again with room around it.
 * `field(large)` gives the flow field of the prey.
 */
export function chooseWay(e, field, girth, prey, obstacles) {
  const { x, z } = e.model.position,
    large = isLarge(girth);
  let navigation = field(large),
    goal = navigation.direction(x, z, prey);
  if (!large) return { navigation, goal, radius: girth };
  if (goal.x === x && goal.z === z) e.leaning = true;
  else if (e.leaning && canStand(x, z, obstacles, girth)) e.leaning = false;
  if (e.leaning) {
    navigation = field(false);
    goal = navigation.direction(x, z, prey);
  }
  return { navigation, goal, radius: e.leaning ? LEAN : girth };
}

/**
 * Over something low, or just off it, with a wall between the body and where
 * it was heading. Going straight on would keep it there for good.
 */
export const walledOff = (from, to, walls, radius) =>
  !clearPath(from, to, walls, radius);

/**
 * True once a body has stood still for too long where nobody can see it. Its
 * clock starts again each time it covers some ground or comes into view.
 */
export function stranded(e, now, hidden) {
  const { x, z } = e.model.position,
    mark = (e.mark ||= { x, z, since: now });
  if (!hidden || Math.hypot(x - mark.x, z - mark.z) > 0.6) {
    mark.x = x;
    mark.z = z;
    mark.since = now;
  }
  return now - mark.since > PATIENCE;
}
