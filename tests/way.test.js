import { test } from "node:test";
import assert from "node:assert/strict";
import { Navigation, moveSlide } from "../src/logic.js";
import { chooseWay, stranded, walledOff } from "../src/game/way.js";

const box = (x, z, w, d, h = 3) => ({ x, z, w, d, h, active: true });
const body = (x, z) => ({ model: { position: { x, z } } });
/** A room cut in two by a wall, with a doorway `width` metres wide. */
function halves(width) {
  const side = 8 - width / 2,
    walls = [-1, 1].map((s) =>
      box(0.5 + s * (width / 2 + side / 2), 0, side, 0.4),
    );
  const fields = [0.36, 0.6].map((clearance) => {
    const nav = new Navigation(walls, 16, 1, clearance);
    nav.update(0.5, 5.5);
    return nav;
  });
  return { walls, field: (large) => fields[+large] };
}
/** Walks a body until it reaches the prey or gives up. */
function follow(e, { walls, field }, girth, prey) {
  const at = e.model.position;
  for (let i = 0; i < 400; i++) {
    if (Math.hypot(prey.x - at.x, prey.z - at.z) < 1) return i;
    const { goal, radius } = chooseWay(e, field, girth, prey, walls),
      d = Math.hypot(goal.x - at.x, goal.z - at.z);
    if (!d) return Infinity;
    const step = Math.min(0.05, d);
    moveSlide(
      at,
      ((goal.x - at.x) / d) * step,
      ((goal.z - at.z) / d) * step,
      walls,
      radius,
    );
  }
  return Infinity;
}
const PREY = { x: 0.5, z: 5.5 };

test("a giant keeps to its own lanes as long as they lead somewhere", () => {
  const e = body(0.5, -5.5);
  assert(follow(e, halves(1.6), 0.6, PREY) < 400);
  assert(!e.leaning);
});

test("a giant turns a shoulder in a doorway made for men, then straightens up", () => {
  const e = body(-3.5, -4.5),
    room = halves(1.05);
  const { goal } = chooseWay(e, room.field, 0.6, PREY, room.walls);
  assert(e.leaning, "its own field has no answer here");
  assert(goal.x !== -3.5 || goal.z !== -4.5);
  assert(follow(e, room, 0.6, PREY) < 400, "it comes through");
  assert(!e.leaning, "there is room on the other side");
});

test("a slender body never leans", () => {
  const e = body(0.5, -5.5);
  assert(follow(e, halves(1.05), 0.36, PREY) < 400);
  assert.equal(e.leaning, undefined);
});

test("astride a crate with a wall ahead, the way down leads to the prey", () => {
  // The prey went round the wall while the body was climbing over the crate.
  const crate = box(0.5, -1.5, 1, 0.6, 0.8),
    wall = box(0.5, 0, 5, 0.4),
    nav = new Navigation([crate, wall], 16, 1, 0.36);
  nav.update(0.5, 3.5);
  const here = { x: 0.5, z: -1.5 },
    prey = { x: 0.5, z: 3.5 };
  assert(walledOff(here, prey, [wall], 0.36));
  assert(!walledOff({ x: 4.5, z: -1.5 }, { x: 4.5, z: 3.5 }, [wall], 0.36));
  const exit = nav.exit(here.x, here.z, [wall], 0.3);
  assert(exit, "a way down");
  const left = nav.distance[nav.index(exit.x, exit.z)];
  for (const i of nav.nearby(here.x, here.z, 1.2))
    if (nav.distance[i] >= 0) assert(left <= nav.distance[i]);
});

test("a survivor wedged in a corner does not call the hunt off", () => {
  const nav = new Navigation([box(6, 0, 4, 16)], 16, 1, 0.36);
  nav.update(0.5, 0.5);
  const before = nav.distance.slice();
  assert(before.some((d) => d > 3));
  // Deep inside the wall: no free cell within reach.
  nav.update(6.8, 0.5);
  assert.deepEqual(nav.distance, before);
});

test("only a body that nobody sees gives its place up", () => {
  const e = body(2, 2);
  assert(!stranded(e, 0, true));
  assert(!stranded(e, 8, true));
  assert(stranded(e, 9.5, true), "motionless and hidden");
  assert(!stranded(e, 9.6, false), "in view");
  assert(!stranded(e, 18, true), "its patience starts again");
  e.model.position.x += 1;
  assert(!stranded(e, 19, true), "it made some way");
  assert(!stranded(e, 27, true));
  assert(stranded(e, 28.5, true));
});
