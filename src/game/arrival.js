import { ENEMIES } from "../content/enemies.js";
import { EMERGE_DEPTH, hordeRandom } from "../content/horde.js";
import { hordeEvent } from "../horde/voice.js";
import { canStand, clamp, inside } from "../logic.js";

// How the dead come in. Where there is earth they dig themselves out. On a
// paved floor they were lying there all along, and they get up. The open
// graves were theirs: they haul themselves over the edge.

/** Where each clip lays a body down, in its own frame: head, hips, feet. */
export const LYING = {
  getup_back: [
    [-0.2, -1.47],
    [-0.09, -0.83],
    [-0.03, -0.03],
  ],
  getup_prone: [
    [0.01, 1.32],
    [-0.03, 0.67],
    [0.05, 0.07],
  ],
  getup_side: [
    [0.25, -1.25],
    [0.06, -0.63],
    [-0.25, -0.02],
  ],
  getup_curl: [
    [1.02, -0.26],
    [0.44, 0],
    [0.02, 0.37],
  ],
  getup_face: [
    [-0.2, 1.16],
    [-0.12, 0.51],
    [0.04, -0.28],
  ],
  getup_fold: [
    [-0.04, 1.49],
    [-0.02, 0.83],
    [0.11, 0.18],
  ],
};
const POSES = Object.keys(LYING);

/** Flat on the floor until `riseAt`, in seconds of its own age. */
export function lie(e, riseAt) {
  e.model.position.y = 0;
  e.dirtStage = 3;
  e.prone = true;
  e.riseAt = riseAt;
  // Both ends of a co-op session pick the same pose for the same body.
  e.getup = POSES[Math.floor(hordeRandom(e.id, 35) * POSES.length)];
}

/** Seconds to climb out of a grave, and the share spent finding a hold. */
const CLIMB = 2.5,
  HOLD = 0.3;
/** Room a body leaves between itself and the wall of earth, then the edge. */
const WALL = 0.2,
  BRIM = 0.62;

/**
 * The way out of an open grave: over the side that is free of everything, the
 * same one for everybody who sees this body come.
 */
export function climbFrom(pit, e, obstacles = []) {
  const c = Math.cos(pit.yaw),
    s = Math.sin(pit.yaw);
  const place = (u, v) => ({
    x: pit.x + u * c + v * s,
    z: pit.z - u * s + v * c,
  });
  const along = (hordeRandom(e.id, 72) - 0.5) * (pit.d - 1);
  const first = hordeRandom(e.id, 73) < 0.5 ? -1 : 1;
  const ways = [first, -first].map((side) => ({
    from: place(side * (pit.w / 2 - WALL), along),
    to: place(side * (pit.w / 2 + BRIM), along),
  }));
  for (const end of [-1, 1])
    ways.push({
      from: place(0, end * (pit.d / 2 - WALL)),
      to: place(0, end * (pit.d / 2 + BRIM)),
    });
  const way =
    ways.find(({ to }) => canStand(to.x, to.z, obstacles, 0.36)) || ways[0];
  return { ...way, depth: pit.depth, since: e.age };
}

const ease = (t) => t * t * (3 - 2 * t);
/** Where a body is on its way out of a grave; `t` runs from 0 to 1. */
export function climbPose({ from, to, depth }, t) {
  const hold = clamp(t / HOLD, 0, 1),
    haul = clamp((t - HOLD) / (1 - HOLD), 0, 1);
  // The hands take the edge, the chest comes over it, the legs follow.
  const up = 0.36 * ease(hold) + 0.64 * ease(clamp(haul / 0.72, 0, 1)),
    over = ease(clamp((haul - 0.18) / 0.82, 0, 1));
  return {
    x: from.x + (to.x - from.x) * over,
    y: -depth * (1 - up),
    z: from.z + (to.z - from.z) * over,
    vault: 0.06 + 0.9 * haul,
  };
}

/**
 * Hauls a body out of its grave. Returns the phase of the climb for its
 * animation, or null once it stands on the ground. `late`: seconds by which
 * the picture of a guest trails the host.
 */
export function climbOut(e, late = 0) {
  const { climb, model } = e;
  if (!climb) return null;
  const t = Math.max(0, (e.age - climb.since - late) / CLIMB);
  const pose = climbPose(climb, Math.min(1, t));
  model.position.set(pose.x, pose.y, pose.z);
  model.rotation.y = e.targetYaw = Math.atan2(
    climb.to.x - climb.from.x,
    climb.to.z - climb.from.z,
  );
  if (t < 1) return pose.vault;
  e.climb = null;
  return null;
}

/** Puts a new body in the world: under the earth, or flat on the paving. */
export function arrive(e, world) {
  const { position, userData } = e.model;
  const pit = userData.horde && world.ground?.pitAt(position.x, position.z);
  if (pit) {
    e.climb = climbFrom(pit, e, world.obstacles);
    e.dirtStage = 3;
    climbOut(e);
    return;
  }
  if (!userData.horde) position.y = -1.9;
  else if (!world.site || world.site.soil(position.x, position.z))
    position.y = -EMERGE_DEPTH;
  else lie(e, 0.2 + hordeRandom(e.id, 71) * 1.7);
}

/** Turns a lying body until it is clear of the walls and furniture. */
export function settleBody(e, obstacles, random = Math.random) {
  const { position, rotation } = e.model,
    first = random() * Math.PI * 2;
  let least = Infinity;
  for (let i = 0; i < 12 && least > 0; i++) {
    const yaw = first + (i * Math.PI) / 6,
      c = Math.cos(yaw),
      s = Math.sin(yaw);
    let hits = 0;
    for (const [x, z] of LYING[e.getup])
      for (const o of obstacles)
        if (
          inside(
            position.x + x * c + z * s,
            position.z - x * s + z * c,
            o,
            0.24,
          )
        )
          hits++;
    if (hits < least) {
      least = hits;
      rotation.y = e.targetYaw = yaw;
    }
  }
}

/** How far a body has got up: 0 flat, 1 on its feet. */
export const risen = (e) =>
  clamp((e.age - e.riseAt) / (ENEMIES[e.type].speed > 2.6 ? 1.5 : 2.5), 0, 1);

/** Advances a body getting up: 0 flat, 1 on its feet and free to move. */
export function riseProgress(e) {
  if (e.health < e.maxHealth) e.riseAt = Math.min(e.riseAt, e.age);
  const phase = risen(e);
  if (phase > 0 && !e.rising) {
    e.rising = true;
    hordeEvent(e.model, "rise");
  }
  if (phase < 1 && !e.crawler) return phase;
  e.prone = false;
  return 1;
}
